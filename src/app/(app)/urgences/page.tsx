import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { SamuLiveTracking } from "@/components/samu-live-tracking";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName, minutesSince, timeFr } from "@/lib/format";
import { ER_BOARDING_BLOCK, ER_DEPARTURE, ER_ORIENT, ER_STATUS, TRIAGE } from "@/lib/labels";
import { CLINICAL, ER_ROLES } from "@/lib/types";
import { confirmPrealert, orientPatient, reevaluate, registerArrival, takeCharge, updateEr } from "./actions";
import { VitalsFields } from "./vitals-fields";
import { isChild, vitalsLine } from "@/lib/er-scores";
import { NEWS_LABEL } from "@/lib/news2";
import { PATHWAYS, REEVAL, SATURATION } from "@/lib/er-pathways";

export const metadata = { title: "Urgences" };
const OK: Record<string, string> = { prealerte: "Réception SAMU confirmée.", arrivee: "Arrivée enregistrée et triée.", sorti: "Sortie des urgences enregistrée.", maj: "Passage mis à jour.", reevalue: "Réévaluation enregistrée." };
const newsTone = (n: number | null) => (n === null ? "neutral" : n >= 7 ? "danger" : n >= 5 ? "warn" : "ok") as "neutral" | "danger" | "warn" | "ok";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...ER_ROLES, "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: transferPartners } = can(staff, CLINICAL) ? await supabase.from("partner_facilities")
    .select("id,name").eq("active", true).not("linked_clinic_id", "is", null).order("name") : { data: null };
  const q = (sp.q ?? "").trim();
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();

  await supabase.rpc("er_escalate");
  const [{ data: active }, { data: done }, chosen, { data: sat }, { data: paths }] = await Promise.all([
    supabase.from("er_visits").select("id, arrived_at, seen_at, triage, complaint, vitals, box, status, notes, news2, gcs, suggested_triage, reevaluated_at, revisit_72h, decision_at, patient:patients(id, first_name, last_name, file_number, birth_date, allergies), doctor:profiles!er_visits_doctor_id_fkey(full_name)")
      .neq("status", "sorti").order("triage").order("arrived_at"),
    supabase.from("er_visits").select("id, arrived_at, seen_at, left_at, triage, orientation").eq("status", "sorti").gte("arrived_at", since),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, allergies").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
    supabase.rpc("er_saturation"),
    supabase.from("er_pathways").select("er_visit_id, kind").eq("status", "actif"),
  ]);
  const s = (sat ?? {}) as { level?: string; index?: number; boarding?: number; present?: number; beds?: number };
  let matches: { id: string; first_name: string; last_name: string; file_number: string; phone: string | null }[] = [];
  if (q && !chosen.data) {
    const safe = q.replace(/[%,()]/g, " ");
    const { data } = await supabase.from("patients").select("id, first_name, last_name, file_number, phone")
      .or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%,nin.ilike.%${safe}%`).limit(8);
    matches = data ?? [];
  }
  type E = { id: string; arrived_at: string; seen_at: string | null; triage: number; complaint: string; vitals: Record<string, string | number>; box: string | null; status: string; notes: string | null;
    news2: number | null; gcs: number | null; suggested_triage: number | null; reevaluated_at: string | null; revisit_72h: boolean; decision_at: string | null;
    patient: { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null; allergies: string[] } | null; doctor: { full_name: string } | null };
  const rows = (active ?? []) as unknown as E[];
  const waiting = rows.filter((r) => r.status === "attente");
  const late = waiting.filter((r) => minutesSince(r.arrived_at) > TRIAGE[r.triage].delay);
  const seen = (done ?? []).filter((d) => d.seen_at);
  const avgWait = seen.length ? Math.round(seen.reduce((s, d) => s + minutesSince(d.arrived_at, d.seen_at), 0) / seen.length) : null;
  const psp = (done ?? []).filter((d) => d.orientation === "parti_sans_soins").length;
  const clinical = can(staff, CLINICAL);
  const overdueReviews = clinical ? rows.flatMap((row) => {
    const delay = minutesSince(row.reevaluated_at ?? row.arrived_at) - REEVAL[row.triage];
    return delay > 0 ? [{ row, delay }] : [];
  }).sort((a, b) => a.row.triage - b.row.triage || b.delay - a.delay) : [];
  const writable = can(staff, ER_ROLES);
  const patient = chosen.data;

  const { data: handoffs, error: handoffError } = clinical
    ? await supabase.from("er_visits").select("id, admission_id, decision_at, ward_handoff_started_at, patient:patients(first_name, last_name), admission:admissions!inner(status)")
        .not("ward_handoff_started_at", "is", null).is("ward_handoff_received_at", null)
        .eq("admission.status", "en_cours").order("ward_handoff_started_at").limit(100)
    : { data: [], error: null };
  const pending = (handoffs ?? []) as unknown as {
    id: string; admission_id: string; decision_at: string | null; ward_handoff_started_at: string;
    patient: { first_name: string; last_name: string } | null;
  }[];
  const prealerts = clinical ? await supabase.rpc("list_er_prealert_transmissions") : null;
  const boardingIds = [...rows.filter((row) => row.decision_at).map((row) => row.id), ...pending.map((row) => row.id)];
  const boarding = clinical && boardingIds.length ? await supabase.from("er_boarding_plans")
    .select("visit_id, block_reason, surveillance, review_at, owner:profiles!er_boarding_plans_assigned_to_fkey(full_name)")
    .in("visit_id", boardingIds) : null;
  const boardingByVisit = new Map((boarding?.data ?? []).map((plan) => [plan.visit_id, plan]));
  const boardingSummary = (id: string) => {
    const plan = boardingByVisit.get(id);
    const owner = plan?.owner as unknown as { full_name: string } | null;
    return <div className="space-y-1 text-xs">
      {plan ? <>
        <p>{owner?.full_name ?? "Responsable indisponible"} · {ER_BOARDING_BLOCK[plan.block_reason]}</p>
        <p>{plan.surveillance}</p>
        <p className={Date.parse(plan.review_at) <= Date.now() ? "text-danger" : undefined}>Réévaluation le {dateTimeFr(plan.review_at)}</p>
      </> : <p>Plan d’attente à renseigner</p>}
      <Link className="text-primary underline" href={`/urgences/${id}#attente-lit`}>Plan d’attente</Link>
    </div>;
  };
  return (
    <>
      <PageHeader title="Urgences" subtitle="Tri à l'arrivée, prise en charge et orientation"
        actions={<><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/box">Plan des box</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/uhcd">UHCD</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/tableau">Tableau mural</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/statistiques">Statistiques</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/indicateurs">Indicateurs</Link>
          {clinical && <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences/suivi">Mes suivis</Link>}
          <Link className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-semibold text-danger" href="/urgences/plan-blanc">Plan blanc</Link></>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.soustri && <Notice tone="danger"><span data-soustri={sp.soustri}>Les constantes suggèrent un tri <b>{TRIAGE[Number(sp.soustri)]?.label}</b> ({sp.motifs}) : vérifiez le niveau de tri.</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {handoffError && <Notice tone="danger">Suivi des arrivées en unité indisponible.</Notice>}
      {boarding?.error && <Notice tone="danger">Plans d’attente indisponibles.</Notice>}
      {pending.length > 0 && <Card title={`Admissions en attente de confirmation (${pending.length})`} className="mb-4">
        <ul className="divide-y divide-line">
          {pending.map((entry) => <li key={entry.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
            <Link href={`/admissions/${entry.admission_id}`} className="text-primary underline">{entry.patient ? fullName(entry.patient) : "Ouvrir le séjour"}</Link>
            <span>{minutesSince(entry.decision_at ?? entry.ward_handoff_started_at)} min depuis {entry.decision_at ? "la décision" : "la création du séjour"}</span>
            {entry.decision_at && !boarding?.error && boardingSummary(entry.id)}
            <Link href={`/urgences/${entry.id}#transport`} className="text-primary underline">Transport vers l’unité</Link>
          </li>)}
        </ul>
      </Card>}
      {prealerts?.error && <Notice tone="danger">Préalertes SAMU indisponibles.</Notice>}
      {(clinical || can(staff, ["direction"])) && <Card title="Ambulances en route vers les urgences" className="mb-4"
        actions={<Link className="text-sm font-semibold text-primary" href="/samu/escalades?equipe=urgences">Historique des escalades</Link>}>
        <SamuLiveTracking transportOnly />
      </Card>}
      {prealerts?.data?.length ? <Card title="Préalertes SAMU en cours" className="mb-4">
        <ul className="divide-y divide-line">
          {(prealerts.data as { id: string; prealert: string; onset_at: string | null; received_at: string | null; destination: string | null; eta: string | null; needs: string | null; revision: string }[]).map((alert) =>
            <li key={alert.id} className="flex flex-wrap items-end gap-3 py-2 text-sm">
              <Badge tone="danger">{PATHWAYS[alert.prealert]?.label ?? alert.prealert}</Badge>
              {alert.onset_at && <span>Début des symptômes à {timeFr(alert.onset_at)}</span>}
              {alert.eta && <span>Arrivée estimée à {timeFr(alert.eta)}</span>}
              {alert.needs && <span>Besoins signalés · {alert.needs}</span>}
              {alert.received_at ? <span>Confirmée à {timeFr(alert.received_at)} · {alert.destination}</span>
                : <form action={confirmPrealert.bind(null, alert.id, alert.revision)} className="flex flex-wrap items-end gap-2">
                  <Field label="Zone d’accueil"><Input name="destination" required minLength={2} maxLength={100} /></Field>
                  <Submit>Confirmer la réception</Submit>
                </form>}
            </li>
          )}
        </ul>
      </Card> : null}
      {overdueReviews.length > 0 && <Card title={`Réévaluations en retard (${overdueReviews.length})`} className="mb-4">
        <ul className="divide-y divide-line">
          {overdueReviews.map(({ row, delay }) => <li key={row.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            <Link href={`#passage-${row.id}`} className="font-semibold text-primary underline">{fullName(row.patient)}</Link>
            <Badge tone={TRIAGE[row.triage].tone}>{TRIAGE[row.triage].label}</Badge>
            <span>{delay} min de retard · {row.box ?? "Sans box"} · {row.doctor?.full_name ?? "Médecin non attribué"}</span>
          </li>)}
        </ul>
      </Card>}
      {s.level && <div className={`mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${s.level === "saturation" ? "border-danger bg-danger-soft" : s.level === "tension" ? "border-warn bg-warn-soft" : "border-line"}`} data-saturation={s.level}>
        <Badge tone={SATURATION[s.level].tone}>{SATURATION[s.level].label}</Badge> Indice {s.index} · {s.present} présent(s) pour {s.beds} place(s) · {s.boarding} en attente d&apos;un lit
        {s.level === "saturation" && <Link className="ml-auto font-semibold text-danger underline" href="/urgences/plan-blanc">Envisager le plan blanc</Link>}
      </div>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Présents" value={rows.length} hint={`${waiting.length} en attente`} />
        <Stat label="Délai de tri dépassé" value={late.length} hint="selon le niveau N1 à N5" />
        <Stat label="Attente moyenne (24 h)" value={avgWait === null ? "—" : `${avgWait} min`} hint="arrivée → prise en charge" />
        <Stat label="Sorties (24 h)" value={(done ?? []).length} hint={psp ? `dont ${psp} parti(s) sans soins` : undefined} />
      </div>

      {writable && (
        <Card title="Nouvelle arrivée" className="mb-6">
          {!patient && (
            <form className="mb-4 flex gap-2">
              <Input name="q" defaultValue={q} placeholder="Patient connu ? Nom, téléphone, dossier, NIN" />
              <Button variant="secondary" type="submit">Chercher</Button>
            </form>
          )}
          {q && !patient && (
            <ul className="mb-4 divide-y divide-line rounded-lg border border-line">
              {matches.length === 0 && <li className="px-3 py-2 text-sm text-muted">Aucun patient trouvé — saisissez l&apos;identité ci-dessous.</li>}
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span><b>{fullName(m)}</b> <span className="text-muted">· {m.file_number}{m.phone ? ` · ${m.phone}` : ""}</span></span>
                  <Link className="font-semibold text-primary" href={`/urgences?patient=${m.id}`}>Choisir</Link>
                </li>
              ))}
            </ul>
          )}
          <form action={registerArrival} className="grid gap-3 sm:grid-cols-4">
            {patient ? (
              <div className="flex items-center gap-2 text-sm sm:col-span-4">
                <input type="hidden" name="patient_id" value={patient.id} />
                <b>{fullName(patient)}</b> <span className="text-muted">{patient.file_number}</span>
                {(patient.allergies ?? []).length > 0 && <Badge tone="danger">Allergie : {patient.allergies.join(", ")}</Badge>}
                <Link className="ml-auto text-primary" href="/urgences">Autre patient</Link>
              </div>
            ) : (
              <>
                <Field label="Nom" hint="Vide = patient non identifié"><Input name="last_name" /></Field>
                <Field label="Prénom"><Input name="first_name" /></Field>
                <Field label="Sexe"><Select name="sex" defaultValue=""><option value="">—</option><option value="F">Femme</option><option value="M">Homme</option></Select></Field>
                <Field label="Téléphone"><Input name="phone" type="tel" /></Field>
              </>
            )}
            <Field label="Niveau de tri *">
              <Select name="triage" defaultValue="3" aria-label="Niveau de tri">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{TRIAGE[n].label}</option>)}</Select>
            </Field>
            <Field label="Motif de recours *" className="sm:col-span-2"><Input name="complaint" required placeholder="Douleur thoracique, traumatisme…" /></Field>
            <Field label="Box"><Input name="box" placeholder="Box 2" /></Field>
            <div className="sm:col-span-4"><VitalsFields /></div>
            <div className="sm:col-span-4"><Submit>Enregistrer l&apos;arrivée</Submit></div>
          </form>
        </Card>
      )}

      <Table head={["Tri", "Patient", "Arrivée", "Attente", "Motif / constantes", "Statut", ""]} empty="Personne aux urgences.">
        {rows.map((r) => {
          const wait = minutesSince(r.arrived_at, r.seen_at);
          const over = r.status === "attente" && wait > TRIAGE[r.triage].delay;
          return (
            <tr key={r.id} id={`passage-${r.id}`} className={over ? "bg-danger-soft/50" : ""}>
              <Td><Badge tone={TRIAGE[r.triage].tone}>{TRIAGE[r.triage].label}</Badge></Td>
              <Td>
                {r.patient ? <Link className="font-semibold text-primary" href={`/urgences/${r.id}`} data-er-link>{fullName(r.patient)}</Link> : "—"}
                <div className="flex flex-wrap gap-1">
                  {(paths ?? []).filter((w) => w.er_visit_id === r.id).map((w) => <Badge key={w.kind} tone="danger">{PATHWAYS[w.kind].label}</Badge>)}
                  {r.revisit_72h && <Badge tone="warn">Retour &lt; 72 h</Badge>}
                  {r.decision_at && <Badge tone="warn">Attend un lit</Badge>}
                  {r.decision_at && clinical && !boarding?.error && boardingSummary(r.id)}
                  {r.status !== "attente" && minutesSince(r.reevaluated_at ?? r.arrived_at) > REEVAL[r.triage] && <Badge tone="danger">Réévaluer</Badge>}
                </div>
                <div className="text-xs text-muted">{r.patient?.file_number}{r.box ? ` · ${r.box}` : ""}</div>
                {(r.patient?.allergies ?? []).length > 0 && <div className="text-xs font-semibold text-danger">Allergie : {r.patient!.allergies.join(", ")}</div>}
              </Td>
              <Td className="tabular-nums">{timeFr(r.arrived_at)}</Td>
              <Td className={`tabular-nums ${over ? "font-bold text-danger" : ""}`}>{wait} min{over ? " ⚠" : ""}</Td>
              <Td>
                {r.complaint}
                <div className="text-xs text-muted">{vitalsLine(r.vitals)}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.news2 !== null && <Badge tone={newsTone(r.news2)}>NEWS2 {r.news2}</Badge>}
                  {r.news2 === null && r.vitals && isChild(r.patient?.birth_date) && Object.keys(r.vitals).length > 0 && <Badge>NEWS2 non applicable (enfant)</Badge>}
                  {r.gcs !== null && r.gcs < 15 && <Badge tone={r.gcs <= 8 ? "danger" : r.gcs <= 12 ? "warn" : "neutral"}>Glasgow {r.gcs}</Badge>}
                  {r.suggested_triage && r.suggested_triage < r.triage && <span data-retri={r.suggested_triage}><Badge tone="danger">Tri suggéré {TRIAGE[r.suggested_triage].label}</Badge></span>}
                </div>
                {r.news2 !== null && r.news2 >= 5 && <div className="text-xs font-semibold text-danger">{NEWS_LABEL[r.news2 >= 7 ? "eleve" : "moyen"].action}</div>}
                {r.notes && <div className="text-xs">{r.notes}</div>}
              </Td>
              <Td><Badge tone={ER_STATUS[r.status]?.tone}>{ER_STATUS[r.status]?.label}</Badge>{r.doctor && <div className="text-xs text-muted">{r.doctor.full_name}</div>}</Td>
              <Td className="min-w-0 sm:min-w-72">
                <div className="flex flex-col items-end gap-2">
                  {clinical && r.status === "attente" && <form action={takeCharge.bind(null, r.id)}><Submit className="px-3 py-1" pendingText="…">Prendre en charge</Submit></form>}
                  {clinical && r.status !== "attente" && (
                    <details className="w-full text-right">
                      <summary className="cursor-pointer text-sm font-semibold text-primary">Notes / re-tri</summary>
                      <form action={updateEr.bind(null, r.id)} className="mt-2 flex flex-col gap-2 text-left">
                        <Select name="triage" defaultValue={String(r.triage)} aria-label="Niveau de tri">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{TRIAGE[n].label}</option>)}</Select>
                        <Input name="box" defaultValue={r.box ?? ""} placeholder="Box" />
                        <Input name="notes" defaultValue={r.notes ?? ""} placeholder="Notes" />
                        <label className="text-xs"><input type="checkbox" name="observation" value="1" defaultChecked={r.status === "observation"} /> Mettre en observation</label>
                        <Submit variant="secondary" className="px-3 py-1">Enregistrer</Submit>
                      </form>
                    </details>
                  )}
                  {clinical && (
                    <details className="w-full text-right">
                      <summary className="cursor-pointer text-sm font-semibold text-primary">Réévaluer</summary>
                      <form action={reevaluate.bind(null, r.id)} className="mt-2 flex flex-col gap-2 text-left">
                        <VitalsFields compact />
                        <Submit variant="secondary" className="px-3 py-1">Enregistrer les constantes</Submit>
                      </form>
                    </details>
                  )}
                  {writable && r.patient && <Link className="text-sm font-semibold text-primary" href={`/lits/demande?patient=${r.patient.id}&origine=urgences&motif=${encodeURIComponent(r.complaint)}`}>Demander un lit</Link>}
                  {clinical && r.seen_at && (
                    <form action={orientPatient.bind(null, r.id)} className="grid w-full min-w-0 gap-2" data-er-orientation>
                      <Select name="orientation" defaultValue="" required className="py-1 text-xs" aria-label="Orientation">
                        <option value="" disabled>Orientation…</option>
                        {Object.entries(ER_ORIENT).filter(([k]) => k !== "parti_sans_soins").map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </Select>
                      <Input name="destination" aria-label="Destination du transfert" placeholder="Destination si transfert" maxLength={200} />
                      {!!transferPartners?.length && <Select name="facility_id" aria-label="Établissement receveur connecté" defaultValue="">
                        <option value="">Receveur connecté (facultatif)</option>
                        {transferPartners.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                      </Select>}
                      <Submit variant="secondary" className="px-2 py-1 text-xs" pendingText="…">Valider l’orientation</Submit>
                    </form>
                  )}
                  {clinical && <details className="text-xs">
                    <summary className="cursor-pointer text-primary">Départ non planifié</summary>
                    <form action={orientPatient.bind(null, r.id)} className="mt-2 grid gap-2">
                      <Field label="Type de départ"><Select name="orientation" required defaultValue="">
                        <option value="" disabled>Choisir</option>
                        <option value={r.seen_at ? "apres_evaluation" : "avant_evaluation"}>{ER_DEPARTURE[r.seen_at ? "apres_evaluation" : "avant_evaluation"]}</option>
                        <option value="refus">{ER_DEPARTURE.refus}</option>
                      </Select></Field>
                      <Field label="Circonstances"><Input name="notes" required minLength={3} maxLength={500} /></Field>
                      <Submit variant="secondary">Enregistrer le départ</Submit>
                    </form>
                  </details>}
                </div>
              </Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
