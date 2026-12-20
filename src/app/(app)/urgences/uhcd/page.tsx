import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { CLINICAL, ER_ROLES } from "@/lib/types";
import { orientPatient } from "../actions";
import { acknowledgeExamAlert, linkDiagnosticExam, manageExamEscalation, manageExpectedExam, recordObservationReview, saveObservationPlan, saveUhcd } from "./actions";

export const dynamic = "force-dynamic";
type Ob = { id: string; er_visit_id: string; started_at: string; ended_at: string | null; outcome: string | null;
  visit: { id: string; triage: number | null; complaint: string; box: string | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null } | null };
type DiagnosticOrder = { observation_id: string; channel: "labo" | "imagerie"; order_id: string; label: string; status: string };
type ExamAlert = { id: string; kind: string; acknowledged_at: string | null; reminded_at: string | null;
  escalated_at: string | null; resolved_at: string | null; handled_at: string | null; closed_at: string | null;
  closure_reason: string | null; handler: { full_name: string } | null; closer: { full_name: string } | null };
const dur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const OUT: Record<string, string> = { domicile: "retour à domicile", hospitalisation: "hospitalisation", transfert: "transfert", decede: "décès", parti_sans_soins: "parti sans avis" };

/**
 * Unité d'hospitalisation de courte durée : patients en observation, durée écoulée et restante face à la durée maximale fixée par
 * l'établissement, alerte avant l'échéance, décision (retour à domicile, hospitalisation, transfert), durées des 30 derniers jours.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ER_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const linkedObservation = can(staff, CLINICAL) && sp.examen ? (await supabase.from("uhcd_expected_exams")
    .select("observation_id").eq("id", sp.examen).maybeSingle()).data?.observation_id : null;
  const [{ data: ob }, { data: set }] = await Promise.all([
    supabase.from("er_observations").select("id, er_visit_id, started_at, ended_at, outcome, visit:er_visits(id, triage, complaint, box, patient:patients(id, first_name, last_name, file_number))")
      .or(`ended_at.is.null,started_at.gte.${since}${linkedObservation ? `,id.eq.${linkedObservation}` : ""}`).order("started_at"),
    supabase.from("er_settings").select("uhcd_max_hours, uhcd_alert_hours").maybeSingle(),
  ]);
  const O = (ob ?? []) as unknown as Ob[], now = Date.now();
  const max = set?.uhcd_max_hours ?? null, alert = set?.uhcd_alert_hours ?? null;
  const open = O.filter((o) => !o.ended_at).map((o) => { const el = now - +new Date(o.started_at), left = max ? max * 3600_000 - el : null;
    return { o, el, left, level: left === null ? "none" : left <= 0 ? "over" : alert && left <= alert * 3600_000 ? "soon" : "ok" }; }).sort((a, b) => (a.left ?? 1e15) - (b.left ?? 1e15));
  const closed = O.filter(o => o.ended_at && Date.parse(o.started_at) >= Date.parse(since));
  const hrs = closed.map((o) => (+new Date(o.ended_at!) - +new Date(o.started_at)) / 3600_000).sort((a, b) => a - b);
  const doc = can(staff, ["admin", "medecin"]);
  const clinical = can(staff, CLINICAL);
  const plans = clinical && open.length ? await supabase.from("er_observation_plans")
    .select("observation_id, objective, expected_exams, review_due_at, updated_at").in("observation_id", open.map(({ o }) => o.id)) : null;
  const planByObservation = new Map((plans?.data ?? []).map((plan) => [plan.observation_id, plan]));
  const recentClosed = closed.slice(-20).reverse();
  const linkedClosed = O.find(o => o.id === linkedObservation && o.ended_at);
  if (linkedClosed && !recentClosed.some(o => o.id === linkedClosed.id)) recentClosed.unshift(linkedClosed);
  const visibleIds = [...open.map(({ o }) => o.id), ...recentClosed.map(o => o.id)];
  const alertRefresh = clinical ? await supabase.rpc("refresh_uhcd_exam_alerts") : null;
  const reviews = clinical && visibleIds.length ? await supabase.from("er_observation_reviews")
    .select("id,observation_id,reviewed_at,planned_at,summary").in("observation_id", visibleIds).order("reviewed_at", { ascending: false }) : null;
  const [exams, overdueReviews, diagnosticOrders, management] = await Promise.all([
    clinical && visibleIds.length ? supabase.from("uhcd_expected_exams").select("id,observation_id,label,status,note,completed_at,due_at,lab_order_id,imaging_order_id,alerts:uhcd_exam_alerts(id,kind,acknowledged_at,reminded_at,escalated_at,resolved_at,handled_at,closed_at,closure_reason,handler:profiles!handled_by(full_name),closer:profiles!closed_by(full_name))")
      .in("observation_id", visibleIds).order("created_at") : null,
    clinical && open.length ? supabase.rpc("uhcd_overdue_reviews") : null,
    clinical && open.length ? supabase.rpc("list_uhcd_diagnostic_orders", { p_observations: open.map(({ o }) => o.id) }) : null,
    clinical ? supabase.rpc("may_manage_uhcd_exam_escalation") : null,
  ]);
  const overdueIds = new Set<string>((overdueReviews?.data ?? []) as string[]);
  function examList(id: string, editable: boolean, patientId?: string) {
    const items = exams?.data?.filter(exam => exam.observation_id === id) ?? [];
    const choices = ((diagnosticOrders?.data ?? []) as DiagnosticOrder[]).filter(order => order.observation_id === id);
    if (!editable && !items.length) return null;
    const pending = items.flatMap(item => item.alerts ?? []).filter(a => !a.acknowledged_at && !a.resolved_at && !a.closed_at).length;
    return <details className="mt-2" open={items.some(item => item.id === sp.examen) || undefined}>
      <summary className="cursor-pointer text-primary">Suivi des examens · {items.filter(item => item.status === "attendu").length} attendu(s)
        {pending > 0 && <span className="ml-2 font-semibold text-danger">{pending} alerte(s) à confirmer</span>}
      </summary>
      {editable && patientId && <Link className="mt-2 inline-block font-semibold text-primary" href={`/examens/nouvelle?patient=${patientId}`}>Prescrire un examen</Link>}
      <ul className="mt-2 space-y-2">{items.map(exam => <li key={exam.id} className="break-words rounded-lg border border-line p-2" data-uhcd-exam={exam.id}>
        <div className="flex flex-wrap items-center gap-2"><strong>{exam.label}</strong>
          <Badge tone={exam.status === "attendu" ? "warn" : exam.status === "annule" ? "neutral" : "ok"}>
            {exam.status === "attendu" ? "Attendu" : exam.status === "annule" ? "Annulé" : "Résultat reçu"}
          </Badge></div>
        {exam.completed_at && <p className="text-xs text-muted">{dateTimeFr(exam.completed_at)}{exam.note ? ` · ${exam.note}` : ""}</p>}
        {exam.due_at && <p className="text-xs text-muted">Échéance · {dateTimeFr(exam.due_at)}</p>}
        {((exam.alerts ?? []) as unknown as ExamAlert[]).map(alert => <div key={alert.id} className="mt-2 space-y-1 border-t border-line pt-2" data-uhcd-exam-alert={alert.kind}>
          <p className="font-semibold text-danger">{alert.kind === "critique" ? "Résultat critique validé" : "Examen attendu en retard"}</p>
          {alert.reminded_at && <p className="text-xs">Relance envoyée le {dateTimeFr(alert.reminded_at)}</p>}
          {alert.escalated_at && <p className="text-xs font-semibold text-danger">Escalade envoyée le {dateTimeFr(alert.escalated_at)}</p>}
          {alert.acknowledged_at ? <p className="text-xs">Réception confirmée le {dateTimeFr(alert.acknowledged_at)}</p> : alert.resolved_at ?
            <p className="text-xs">Alerte résolue le {dateTimeFr(alert.resolved_at)}</p> :
            !alert.closed_at && <form action={acknowledgeExamAlert.bind(null,id,exam.id,alert.id)}><Submit variant="secondary">Accuser réception de l’alerte</Submit></form>}
          {alert.handled_at && <p className="text-xs">Prise en charge par {alert.handler?.full_name ?? "le responsable"} le {dateTimeFr(alert.handled_at)}</p>}
          {alert.closed_at && <><p className="text-xs">Escalade clôturée par {alert.closer?.full_name ?? "le responsable"} le {dateTimeFr(alert.closed_at)}</p>
            <p className="whitespace-pre-wrap">{alert.closure_reason}</p></>}
          {management?.data === true && alert.escalated_at && !alert.closed_at && (alert.handled_at ?
            <form action={manageExamEscalation.bind(null,id,exam.id,alert.id,"cloture")} className="grid gap-2">
              <Field label="Motif de clôture"><Textarea name="closure_reason" required minLength={3} maxLength={500} rows={3} /></Field>
              <div><Submit variant="secondary">Clôturer l’escalade</Submit></div>
            </form> : <form action={manageExamEscalation.bind(null,id,exam.id,alert.id,"prise_en_charge")}>
              <Submit variant="secondary">Prendre en charge l’escalade</Submit>
            </form>)}
        </div>)}
        {(exam.lab_order_id || exam.imaging_order_id) && <p><Link className="font-semibold text-primary"
          href={exam.lab_order_id ? `/labo/${exam.lab_order_id}` : `/imagerie/${exam.imaging_order_id}`}>
          {exam.lab_order_id ? "Prescription de laboratoire liée" : "Prescription d’imagerie liée"}
        </Link></p>}
        {editable && exam.status === "attendu" && !exam.lab_order_id && !exam.imaging_order_id && <>
          {!!choices.length && <form action={linkDiagnosticExam.bind(null,id,exam.id)} className="mt-2 grid gap-2">
            <Field label="Prescription du patient"><Select name="diagnostic_order" required defaultValue="">
              <option value="">Choisir une prescription</option>
              {choices.map(order => <option key={order.order_id} value={`${order.channel}:${order.order_id}`}>
                {order.channel === "labo" ? "Laboratoire" : "Imagerie"} · {order.label}{order.status === "validee" ? " · validée" : ""}
              </option>)}
            </Select></Field>
            <div><Submit variant="secondary">Relier la prescription</Submit></div>
          </form>}
          <form action={manageExpectedExam.bind(null,id,exam.id)} className="mt-2 grid gap-2">
          <Field label="État de l’examen"><Select name="exam_status" required defaultValue="">
            <option value="">Choisir</option><option value="resultat_recu">Résultat reçu</option><option value="annule">Annuler l’examen</option>
          </Select></Field>
          <Field label="Note ou motif d’annulation"><Input name="exam_note" maxLength={500} /></Field>
          <div><Submit variant="secondary">Enregistrer l’état de l’examen</Submit></div>
        </form></>}
      </li>)}</ul>
      {editable && !exams?.error && <form action={manageExpectedExam.bind(null,id,null)} className="mt-2 grid gap-2">
        <Field label="Examen attendu"><Input name="exam_label" required minLength={3} maxLength={200} /></Field>
        <Field label="Résultat attendu dans (minutes)" hint="Facultatif. Une alerte est émise si le résultat reste attendu après ce délai.">
          <Input type="number" name="exam_due_minutes" min={1} max={10080} />
        </Field>
        <div><Submit variant="secondary">Ajouter un examen attendu</Submit></div>
      </form>}
    </details>;
  }
  function reviewHistory(id: string) {
    const history = reviews?.data?.filter(review => review.observation_id === id) ?? [];
    return history.length > 0 && <details className="mt-2">
      <summary className="cursor-pointer text-primary">Historique des réexamens</summary>
      <ul className="mt-2 space-y-2">{history.map(review => <li key={review.id}>
        <time>{dateTimeFr(review.reviewed_at)}</time><p className="whitespace-pre-wrap break-words">{review.summary}</p>
      </li>)}</ul>
    </details>;
  }
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Unité d'hospitalisation de courte durée" subtitle={`${open.length} patient(s) en observation`} actions={<>
        {clinical && <Link className="text-sm font-semibold text-primary" href="/urgences/uhcd/alertes">Tableau des alertes</Link>}
        <Link className="text-sm text-primary" href="/urgences">Urgences</Link>
      </>} />
      {sp.ok === "reglage" && <Notice tone="ok">Durées enregistrées.</Notice>}
      {sp.ok === "plan" && <Notice tone="ok">Plan d’observation enregistré.</Notice>}
      {sp.ok === "reexamen" && <Notice tone="ok">Réexamen enregistré.</Notice>}
      {(sp.ok === "examen" || sp.ok === "ajout-examen") && <Notice tone="ok">Suivi des examens enregistré.</Notice>}
      {sp.ok === "liaison" && <Notice tone="ok">Prescription reliée à l’examen attendu.</Notice>}
      {sp.ok === "alerte-examen" && <Notice tone="ok">Réception de l’alerte confirmée.</Notice>}
      {sp.ok === "prise_en_charge" && <Notice tone="ok">Prise en charge enregistrée.</Notice>}
      {sp.ok === "cloture" && <Notice tone="ok">Escalade clôturée.</Notice>}
      {plans?.error && <Notice tone="danger">Les plans d’observation sont indisponibles.</Notice>}
      {reviews?.error && <Notice tone="danger">Les réexamens sont indisponibles.</Notice>}
      {exams?.error && <Notice tone="danger">Le suivi des examens est indisponible.</Notice>}
      {alertRefresh?.error && <Notice tone="danger">L’actualisation des alertes d’examen est indisponible.</Notice>}
      {diagnosticOrders?.error && <Notice tone="danger">Les prescriptions à relier sont indisponibles.</Notice>}
      {overdueReviews?.error && <Notice tone="danger">Les alertes de réexamen sont indisponibles.</Notice>}
      {overdueIds.size > 0 && <Notice tone="danger">{overdueIds.size} réexamen(s) en retard.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {max === null && <Notice tone="info">Aucune durée maximale d&apos;observation n&apos;est fixée : renseignez celle de l&apos;établissement pour être alerté avant l&apos;échéance.</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="En observation" value={open.length} />
        <Stat label="Au-delà de la durée maximale" value={max === null ? "—" : open.filter((x) => x.level === "over").length} />
        <Stat label="Observations terminées (30 j)" value={closed.length} />
        <Stat label="Durée médiane (30 j)" value={hrs.length ? `${String(Math.round(hrs[Math.floor(hrs.length / 2)] * 10) / 10).replace(".", ",")} h` : "—"} />
      </div>
      {!open.length ? <Notice tone="info">Aucun patient en observation. Un patient passe en observation depuis sa fiche aux urgences.</Notice> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-uhcd>{open.map(({ o, el, left, level }) => {
          const plan = planByObservation.get(o.id);
          const completedReview = reviews?.data?.some(r => r.observation_id === o.id && r.planned_at === plan?.review_due_at);
          const overdue = overdueIds.has(o.id);
          return (
          <article key={o.id} id={`observation-${o.id}`} className={`rounded-[var(--radius-card)] border-2 bg-surface p-4 text-sm ${level === "over" ? "border-danger" : level === "soon" ? "border-warn" : "border-line"}`} data-observation={o.er_visit_id}>
            <header className="flex items-start justify-between gap-2">
              <Link className="font-semibold" href={`/urgences/${o.er_visit_id}`}>{o.visit?.patient ? fullName(o.visit.patient) : "Patient"}</Link>
              {o.visit?.triage && <Badge tone={o.visit.triage <= 2 ? "danger" : o.visit.triage === 3 ? "warn" : "info"}>Tri {o.visit.triage}</Badge>}
            </header>
            <p className="text-xs text-muted">{o.visit?.complaint}{o.visit?.box ? ` · ${o.visit.box}` : ""}</p>
            <p className="mt-1" data-duree>En observation depuis {dur(el)}{left !== null ? (left > 0 ? ` · reste ${dur(left)}` : ` · dépassement de ${dur(-left)}`) : ""}</p>
            {level === "over" && <p className="font-semibold text-danger" data-alerte>Durée maximale dépassée : décision à prendre</p>}
            {level === "soon" && <p className="font-semibold text-warn" data-alerte>Échéance proche : préparer la décision</p>}
            {plan && <dl className="mt-2 space-y-1">
              <dt className="font-semibold">Objectif</dt><dd>{plan.objective}</dd>
              <dt className="font-semibold">Examens attendus</dt><dd>{plan.expected_exams ?? "—"}</dd>
              <dt className="font-semibold">Réexamen prévu</dt><dd>{dateTimeFr(plan.review_due_at)}{overdue && <span className="ml-2 text-danger">En retard</span>}
                {completedReview && <span className="ml-2">Réalisé</span>}</dd>
            </dl>}
            {plan && !completedReview && !reviews?.error && <details className="mt-2">
              <summary className="cursor-pointer text-primary">Consigner le réexamen</summary>
              <form action={recordObservationReview.bind(null, o.id, plan.updated_at)} className="mt-2 grid gap-2">
                <Field label="Bilan du réexamen"><Textarea name="review_summary" required minLength={3} maxLength={1500} /></Field>
                <div><Submit variant="secondary">Enregistrer le réexamen</Submit></div>
              </form>
            </details>}
            {reviewHistory(o.id)}
            {examList(o.id, !!plan, o.visit?.patient?.id)}
            {clinical && !plans?.error && <details className="mt-2">
              <summary className="cursor-pointer text-primary">{plan ? "Mettre à jour le plan" : "Préparer le plan d’observation"}</summary>
              <form action={saveObservationPlan.bind(null, o.id, plan?.updated_at ?? null)} className="mt-2 grid gap-2">
                <Field label="Objectif"><Input name="objective" required minLength={3} maxLength={500} defaultValue={plan?.objective} /></Field>
                <Field label="Examens attendus"><Input name="exams" maxLength={1000} defaultValue={plan?.expected_exams ?? ""} /></Field>
                <Field label="Réexaminer dans (minutes)"><Input type="number" name="minutes" required min={1} max={10080} /></Field>
                <Submit variant="secondary">Enregistrer le plan</Submit>
              </form>
            </details>}
            {doc && (
              <form action={orientPatient.bind(null, o.er_visit_id)} className="mt-2 flex flex-wrap gap-2" data-decision>
                <Select name="orientation" defaultValue="domicile" className="w-44"><option value="domicile">Retour à domicile</option><option value="hospitalisation">Hospitaliser</option><option value="transfert">Transfert</option></Select>
                <Input name="destination" aria-label="Destination du transfert" placeholder="Destination si transfert" maxLength={200} />
                <Submit variant="secondary" className="px-2 py-1" pendingText="…">Décider</Submit>
              </form>)}
          </article>); })}</div>)}
      {recentClosed.length > 0 && (
        <Card title="Observations terminées (30 jours)" className="mt-4">
          <ul className="space-y-2 text-sm" data-terminees>{recentClosed.map((o) => <li key={o.id} id={`observation-${o.id}`}>{o.visit?.patient ? fullName(o.visit.patient) : ""} · {dateTimeFr(o.started_at)} · {dur(+new Date(o.ended_at!) - +new Date(o.started_at))} · {OUT[o.outcome ?? ""] ?? o.outcome}{reviewHistory(o.id)}{examList(o.id, false)}</li>)}</ul>
        </Card>)}
      {can(staff, ["admin", "medecin", "direction"]) && (
        <Card title="Durées fixées par l'établissement" className="mt-4 max-w-xl">
          <form action={saveUhcd} className="grid grid-cols-2 gap-2" data-form-uhcd>
            <Field label="Durée maximale d'observation (h)"><Input name="max_hours" type="number" defaultValue={max ?? ""} /></Field>
            <Field label="Alerter avant l'échéance (h)"><Input name="alert_hours" type="number" defaultValue={alert ?? ""} /></Field>
            <div className="col-span-2"><Submit variant="secondary">Enregistrer</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
