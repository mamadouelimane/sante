import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fullName, minutesSince, timeFr, todayISO } from "@/lib/format";
import { ER_BOARDING_BLOCK, ER_DEPARTURE, ER_ORIENT, ER_STATUS, TRIAGE } from "@/lib/labels";
import { vitalsLine } from "@/lib/er-scores";
import { ER_ROLES } from "@/lib/types";
import { receiveAmbulancePatient, requestWardTransport, updateBoardingPlan, verifyEmergencyIdentity } from "../actions";
import { PATHWAYS, REEVAL } from "@/lib/er-pathways";
import { activatePathway, closePathway, pathwayStep } from "../pathway-actions";
import { addDischargeFollowup, logDischargeContact, orientAmbulatory, prepareDischarge } from "../suivi/actions";

export const metadata = { title: "Passage aux urgences" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { suivi: "Suivi enregistré.", identite: "Identité vérifiée sur le dossier existant.", filiere: "Filière activée : le chronomètre est lancé.", etape: "Étape tracée.", close: "Filière close." };
const FOLLOWUP_OUTCOMES: Record<string, string> = {
  resultat_attendu: "Résultat encore attendu", injoignable: "Contact injoignable", joint: "Personne jointe", suivi_termine: "Suivi terminé",
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: v } = await supabase.from("er_visits").select("*, patient:patients(id, first_name, last_name, file_number, birth_date, sex, allergies), doctor:profiles!er_visits_doctor_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!v) notFound();
  const { data: paths } = await supabase.from("er_pathways").select("*").eq("er_visit_id", id).order("activated_at");
  const p = v.patient as { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null; allergies: string[] };
  const { data: identity, error: identityError } = can(staff, ER_ROLES)
    ? await supabase.from("er_identity_checks").select("verified_at").eq("patient_id", p.id).maybeSingle()
    : { data: null, error: null };
  const clinical = can(staff, ["admin", "medecin", "infirmier"]);
  const { data: samu } = clinical ? await supabase.from("emergency_calls").select("id,number,arrived_at,notes")
    .eq("er_visit_id", id).eq("status", "arrive").maybeSingle() : { data: null };
  const receipt = samu ? await supabase.from("ambulance_handover_receipts").select("received_at")
    .eq("call_id", samu.id).maybeSingle() : null;
  const history = clinical ? await supabase.from("er_triage_history")
    .select("id, event, previous_triage, triage, suggested_triage, vitals, recorded_at, author:profiles(full_name)")
    .eq("er_visit_id", id).order("recorded_at", { ascending: false }).limit(50) : null;
  const { data: transfer } = clinical ? await supabase.from("external_transfers")
    .select("id, number").eq("er_visit_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const doctor = can(staff, ["admin", "medecin"]);
  const handoffPending = v.ward_handoff_started_at && !v.ward_handoff_received_at;
  const transport = clinical && v.ward_handoff_started_at ? await supabase.from("porter_requests")
    .select("status, to_location, requested_at, arrived_at").eq("er_visit_id", id)
    .neq("status", "annulee").maybeSingle() : null;
  const [followups, assignees] = clinical ? await Promise.all([
    supabase.from("er_discharge_followups")
      .select("id, subject, assigned_to, due_on, closed_at, contacts:er_discharge_contacts(id,outcome,note,noted_at)")
      .eq("visit_id", id).order("due_on"),
    supabase.from("profiles").select("id, full_name").eq("clinic_id", staff.clinic_id)
      .eq("active", true).in("role", ["admin", "medecin", "infirmier"]).order("full_name"),
  ]) : [null, null];
  const assigneeNames = new Map((assignees?.data ?? []).map((person) => [person.id, person.full_name]));
  const today = todayISO();
  const open = v.status !== "sorti";
  const canOrientAmbulatory = can(staff, ["medecin"]) && !!v.seen_at && !v.decision_at && !v.admission_id
    && ["en_soins", "observation"].includes(v.status);
  const ambulatory = clinical ? await supabase.from("er_ambulatory_orientations")
    .select("destination, protocol_reference, eligibility_note, reviewed_at").eq("visit_id", id).maybeSingle() : null;
  const orientation = ambulatory?.data;
  const discharge = clinical ? await supabase.from("er_discharge_preparations")
    .select("documents_ready, instructions, appointment, transport, updated_at").eq("visit_id", id).maybeSingle() : null;
  const preparation = discharge?.data;
  const waitingForWard = clinical && v.decision_at && (open || (v.ward_handoff_started_at && !v.ward_handoff_received_at));
  const boarding = waitingForWard ? await supabase.from("er_boarding_plans")
    .select("assigned_to, block_reason, surveillance, review_at, updated_at").eq("visit_id", id).maybeSingle() : null;
  const boardingPlan = boarding?.data;
  const lastEval = v.reevaluated_at ?? v.arrived_at;
  const reevalLate = open && minutesSince(lastEval) > REEVAL[v.triage];
  const used = new Set((paths ?? []).map((w) => w.kind));
  const t0 = (w: { activated_at: string }) => new Date(w.activated_at).getTime();
  return (
    <>
      <PageHeader title={fullName(p)} subtitle={`${p.file_number}${p.birth_date ? ` · ${age(p.birth_date)} ans` : ""} · arrivé à ${timeFr(v.arrived_at)} · ${v.complaint}`}
        actions={<><LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier</LinkButton><LinkButton variant="secondary" href="/urgences">Urgences</LinkButton>
          {v.admission_id && <LinkButton variant="secondary" href={`/admissions/${v.admission_id}`}>Séjour lié</LinkButton>}
          {can(staff, ["admin", "accueil"]) && <LinkButton variant="secondary" href={`/caisse/encaisser?patient=${p.id}`}>Compte financier</LinkButton>}</>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.ok === "ambulatoire" && <Notice tone="ok">Décision ambulatoire enregistrée.</Notice>}
      {sp.ok === "preparation" && <Notice tone="ok">Préparation de sortie enregistrée.</Notice>}
      {sp.ok === "aval" && <Notice tone="ok">Plan d’attente enregistré.</Notice>}
      {sp.ok === "transport" && <Notice tone="ok">Demande envoyée au brancardage.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 flex flex-wrap gap-2 text-sm" data-er-head>
        <Badge tone={TRIAGE[v.triage].tone}>{TRIAGE[v.triage].label}</Badge>
        <Badge tone={ER_STATUS[v.status]?.tone}>{ER_STATUS[v.status]?.label}</Badge>
        {v.revisit_72h && <span data-revisit><Badge tone="warn">Retour en moins de 72 h</Badge></span>}
        {v.decision_at && open && <Badge tone="warn">En attente d&apos;un lit depuis {minutesSince(v.decision_at)} min</Badge>}
        {reevalLate && <span data-reeval-late><Badge tone="danger">Réévaluation en retard (cible {REEVAL[v.triage]} min)</Badge></span>}
        {(p.allergies ?? []).length > 0 && <Badge tone="danger">Allergie : {p.allergies.join(", ")}</Badge>}
        <span className="text-muted">{vitalsLine(v.vitals)}</span>
      </div>

      <div className="flex flex-col gap-6">
        {samu && <section id="remise-ambulance"><Card title="Remise par l’ambulance">
          <p className="mb-2 text-sm"><Link className="text-primary" href={`/samu/appel/${samu.id}`}>Appel SAMU n° {samu.number}</Link> · Arrivée le {dateTimeFr(samu.arrived_at)}</p>
          {samu.notes && <p className="mb-2 whitespace-pre-wrap break-words text-sm">{samu.notes}</p>}
          {receipt?.error ? <Notice tone="danger">Accusé de remise indisponible.</Notice> : receipt?.data ?
            <p className="text-sm">Remise confirmée le {dateTimeFr(receipt.data.received_at)}.</p> :
            <form action={receiveAmbulancePatient.bind(null, id)}><Submit>Confirmer la remise du patient</Submit></form>}
        </Card></section>}
        {transfer && <Card title="Transfert externe"><LinkButton href={`/lits/transferts-externes/${transfer.id}`}>Suivre le transfert {transfer.number}</LinkButton></Card>}
        {clinical && !open && v.orientation && <Card title="Orientation du passage">
          <p>{ER_ORIENT[v.orientation] ?? v.orientation}</p>
          {v.transfer_destination && <p className="break-words text-sm text-muted">Destination du transfert · {v.transfer_destination}</p>}
        </Card>}
        {(canOrientAmbulatory || orientation) && <section id="ambulatoire"><Card title="Orientation ambulatoire">
          {ambulatory?.error ? <Notice tone="danger">Orientation ambulatoire indisponible.</Notice> : <>
            {orientation && <p className="mb-3 text-sm">
              {orientation.destination} · {orientation.protocol_reference} · {dateTimeFr(orientation.reviewed_at)}
              <span className="block whitespace-pre-wrap">{orientation.eligibility_note}</span>
            </p>}
            {canOrientAmbulatory && <form action={orientAmbulatory.bind(null, id, orientation?.reviewed_at ?? null)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Service ambulatoire"><Input name="destination" required minLength={2} maxLength={150} defaultValue={orientation?.destination} /></Field>
              <Field label="Référence et version de la procédure validée"><Input name="protocol" required minLength={3} maxLength={150} defaultValue={orientation?.protocol_reference} /></Field>
              <Field label="Éléments d’éligibilité vérifiés" className="sm:col-span-2"><Textarea name="eligibility" required minLength={3} maxLength={500} defaultValue={orientation?.eligibility_note} /></Field>
              <div><Submit>Consigner la décision</Submit></div>
            </form>}
          </>}
        </Card></section>}
        {clinical && (open || preparation || discharge?.error) && <section id="sortie"><Card title="Préparation de la sortie">
          {discharge?.error ? <Notice tone="danger">Préparation indisponible.</Notice>
            : open ? <form action={prepareDischarge.bind(null, id, preparation?.updated_at ?? null)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Consignes transmises ou à transmettre" className="sm:col-span-2"><Textarea name="instructions" required minLength={3} maxLength={1500} defaultValue={preparation?.instructions} /></Field>
              <Field label="Rendez-vous de suivi"><Input name="appointment" maxLength={300} defaultValue={preparation?.appointment ?? ""} /></Field>
              <Field label="Organisation du transport"><Input name="transport" maxLength={300} defaultValue={preparation?.transport ?? ""} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="documents" defaultChecked={preparation?.documents_ready} /> Documents préparés</label>
              <div><Submit>Enregistrer la préparation</Submit></div>
            </form> : preparation && <dl className="space-y-1 text-sm">
              <dt className="font-semibold">Consignes</dt><dd className="whitespace-pre-wrap">{preparation.instructions}</dd>
              <dt className="font-semibold">Rendez-vous</dt><dd>{preparation.appointment ?? "—"}</dd>
              <dt className="font-semibold">Transport</dt><dd>{preparation.transport ?? "—"}</dd>
              <dt className="font-semibold">Documents</dt><dd>{preparation.documents_ready ? "Préparés" : "À préparer"}</dd>
            </dl>}
        </Card></section>}
        {waitingForWard && <section id="attente-lit"><Card title="Coordination de l’attente du lit">
          {boarding?.error ? <Notice tone="danger">Plan d’attente indisponible.</Notice> : <>
            {boardingPlan && <p className="mb-3 text-sm">
              {ER_BOARDING_BLOCK[boardingPlan.block_reason]} · Réévaluation prévue le {dateTimeFr(boardingPlan.review_at)}
            </p>}
            <form action={updateBoardingPlan.bind(null, id, boardingPlan?.updated_at ?? null)} className="flex flex-wrap items-end gap-3">
              <Field label="Responsable"><Select name="assigned" required defaultValue={boardingPlan?.assigned_to ?? staff.id}>
                {(assignees?.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
              </Select></Field>
              <Field label="Motif du blocage"><Select name="block" required defaultValue={boardingPlan?.block_reason ?? ""}>
                <option value="" disabled>Choisir</option>
                {Object.entries(ER_BOARDING_BLOCK).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select></Field>
              <Field label="Surveillance attendue"><Input name="surveillance" minLength={3} maxLength={500} required defaultValue={boardingPlan?.surveillance} /></Field>
              <Field label="Prochaine réévaluation dans (minutes)"><Input name="minutes" type="number" min={1} max={1440} required /></Field>
              <Submit>Enregistrer le plan</Submit>
            </form>
          </>}
        </Card></section>}
        {transport && <section id="transport"><Card title="Transport vers l’unité"
          actions={<Link className="text-primary underline" href="/brancardage">Brancardage</Link>}>
          {transport.error ? <Notice tone="danger">Suivi du transport indisponible.</Notice> : transport.data ? (
            <p className="text-sm">{transport.data.to_location} · {
              ({ demande: "Demandé", prise_en_charge: "Pris en charge", arrivee: "Arrivée signalée" } as Record<string, string>)[transport.data.status]
            } · {dateTimeFr(transport.data.arrived_at ?? transport.data.requested_at)}</p>
          ) : handoffPending && <form action={requestWardTransport.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <Field label="Mode"><Select name="mode" defaultValue="" required>
              <option value="" disabled>Choisir</option><option value="brancard">Brancard</option>
              <option value="lit">Lit</option><option value="fauteuil">Fauteuil</option><option value="a_pied">À pied</option>
            </Select></Field>
            <Field label="Priorité"><Select name="priority"><option value="normale">Normale</option><option value="urgente">Urgente</option></Select></Field>
            <label className="text-sm"><input type="checkbox" name="isolation" /> Isolement</label>
            <label className="text-sm"><input type="checkbox" name="oxygen" /> Oxygène</label>
            <Submit>Demander le brancardage</Submit>
          </form>}
        </Card></section>}
        {clinical && v.departure_kind && <Card title={ER_DEPARTURE[v.departure_kind]}>
          <p className="whitespace-pre-wrap text-sm">{v.departure_note}</p>
        </Card>}
        {clinical && <section id="suivi"><Card title="Suivi des résultats et actions après passage"
          actions={<Link className="text-primary underline" href="/urgences/suivi">Mes suivis</Link>}>
          {(followups?.error || assignees?.error) && <Notice tone="danger">Une partie du suivi est indisponible.</Notice>}
          <ul className="divide-y divide-line">{(followups?.data ?? []).map((task) => <li key={task.id} className="space-y-2 py-3 text-sm">
            <p><strong>{task.subject}</strong> · {assigneeNames.get(task.assigned_to) ?? "Responsable indisponible"} · {dateFr(task.due_on)}
              {" "}<Badge tone={task.closed_at ? "ok" : task.due_on < today ? "danger" : "neutral"}>{task.closed_at ? "Terminé" : task.due_on < today ? "En retard" : "Ouvert"}</Badge></p>
            <ol className="space-y-1">{[...task.contacts].sort((a, b) => b.noted_at.localeCompare(a.noted_at)).map((contact) =>
              <li key={contact.id}>{dateTimeFr(contact.noted_at)} · {FOLLOWUP_OUTCOMES[contact.outcome]} · {contact.note}</li>)}</ol>
            {!task.closed_at && (task.assigned_to === staff.id || can(staff, ["admin"])) &&
              <form action={logDischargeContact.bind(null, id, task.id)} className="flex flex-wrap items-end gap-2">
                <Field label="Suite donnée"><Select name="outcome">{Object.entries(FOLLOWUP_OUTCOMES).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}</Select></Field>
                <Field label="Compte rendu"><Input name="note" required minLength={3} maxLength={500} /></Field>
                <Submit variant="secondary">Consigner</Submit>
              </form>}
          </li>)}</ul>
          {!assignees?.error && <form action={addDischargeFollowup.bind(null, id)} className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Résultat ou action attendue"><Input name="subject" required minLength={3} maxLength={250} /></Field>
            <Field label="Responsable"><Select name="assigned" required defaultValue="">
              <option value="" disabled>Choisir</option>
              {(assignees?.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
            </Select></Field>
            <Field label="Échéance"><Input type="date" name="due" required min={today} /></Field>
            <Submit>Attribuer le suivi</Submit>
          </form>}
        </Card></section>}
        {identityError && <Notice tone="danger">Vérification de l’identité indisponible.</Notice>}
        {identity && !identity.verified_at && <Card title="Identité provisoire">
          <form action={verifyEmergencyIdentity.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <Field label="Prénom vérifié"><Input name="first" required maxLength={100} /></Field>
            <Field label="Nom vérifié"><Input name="last" required maxLength={100} /></Field>
            <Field label="Date de naissance"><Input name="birth" type="date" /></Field>
            <Field label="Identifiant national"><Input name="nin" maxLength={80} /></Field>
            <Field label="Référence de la preuve"><Input name="proof" required minLength={3} maxLength={200} /></Field>
            <Submit>Valider l’identité</Submit>
          </form>
        </Card>}
        {history && <Card title="Historique du tri et des réévaluations">
          {history.error ? <Notice tone="danger">Historique indisponible.</Notice>
            : !history.data?.length ? <p className="text-sm text-muted">Aucun événement enregistré depuis l’activation de l’historique.</p>
            : <ol className="divide-y divide-line">
              {history.data.map((item) => { const author = item.author as unknown as { full_name: string } | null; return (
                <li key={item.id} className="py-2 text-sm">
                  <p>
                    <strong>{item.event === "initial" ? "Tri initial" : item.event === "triage" ? "Changement de tri" : "Réévaluation"}</strong>
                    {" · "}{dateTimeFr(item.recorded_at)}
                    {author?.full_name && ` · ${author.full_name}`}
                  </p>
                  <p className="text-muted">
                    {item.previous_triage != null && item.previous_triage !== item.triage && `Niveau ${item.previous_triage} → `}
                    {TRIAGE[item.triage]?.label}
                    {item.suggested_triage != null && ` · Niveau suggéré ${item.suggested_triage}`}
                    {" · "}{vitalsLine(item.vitals)}
                  </p>
                </li>
              ); })}
            </ol>}
        </Card>}
        {(paths ?? []).map((w) => {
          const def = PATHWAYS[w.kind];
          const steps = w.steps as Record<string, { at: string; value: string | null; note: string | null }>;
          const elapsed = Math.round((Date.now() - t0(w)) / 60000);
          return (
            <Card key={w.id} title={`Filière ${def.label}`} actions={<span className="flex items-center gap-2 text-sm">{w.source === "samu" && <Badge>Pré-alerte SAMU</Badge>}<Badge tone={w.status === "actif" ? "danger" : "neutral"}>{w.status === "actif" ? `${elapsed} min` : "Close"}</Badge></span>}>
              <div className="flex flex-col gap-2 text-sm" data-pathway={w.kind}>
                <p className="text-xs text-muted">{def.ref}{w.onset_at ? ` · début des symptômes à ${timeFr(w.onset_at)} (${minutesSince(w.onset_at)} min)` : ""}</p>
                {def.steps.map((s) => {
                  const done = steps[s.key];
                  const mins = done ? Math.round((new Date(done.at).getTime() - t0(w)) / 60000) : null;
                  const late = s.target !== undefined && (done ? mins! > s.target : elapsed > s.target);
                  return (
                    <div key={s.key} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${late ? "border-danger" : "border-line"}`} data-step={s.key} data-done={done ? "1" : "0"}>
                      <span><b>{s.label}</b>{s.target !== undefined && <span className="text-xs text-muted"> · cible ≤ {s.target} min</span>}</span>
                      {done ? (
                        <span className={late ? "text-danger" : "text-ok"}>{timeFr(done.at)} (+{mins} min){done.value ? ` · ${done.value}` : ""}{done.note ? ` · ${done.note}` : ""}</span>
                      ) : clinical && w.status === "actif" ? (
                        <form action={pathwayStep.bind(null, id, w.id, s.key)} className="flex flex-wrap items-center gap-1">
                          {s.value && <Input name="value" placeholder={s.value} className="h-8 w-40 text-xs" />}
                          {(s.note || s.danger) && <Input name="note" placeholder={s.note ?? "Note"} className="h-8 w-56 text-xs" />}
                          <Submit variant={s.danger ? "primary" : "secondary"} className="px-3 py-1 text-xs" pendingText="…">Fait</Submit>
                        </form>
                      ) : <span className="text-muted">—</span>}
                    </div>
                  );
                })}
                {w.status === "clos" && <p>Devenir : {w.outcome}</p>}
                {w.status === "actif" && doctor && (
                  <form action={closePathway.bind(null, id, w.id)} className="mt-2 flex flex-wrap items-end gap-2">
                    <Field label="Devenir"><Input name="outcome" placeholder="Hospitalisé en réanimation" className="w-72" /></Field>
                    <Submit variant="ghost">Clore la filière</Submit>
                  </form>
                )}
              </div>
            </Card>
          );
        })}

        {open && clinical && Object.keys(PATHWAYS).some((k) => !used.has(k)) && (
          <Card title="Activer une filière temps-dépendante">
            <form action={activatePathway.bind(null, id)} className="flex flex-wrap items-end gap-3" data-activate>
              <Field label="Filière"><Select name="kind">{Object.entries(PATHWAYS).filter(([k]) => !used.has(k)).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</Select></Field>
              <Field label="Début des symptômes / accident" hint="Obligatoire pour AVC, coronarien et traumatisme."><Input type="datetime-local" name="onset_at" /></Field>
              <Submit>Activer et lancer le chronomètre</Submit>
            </form>
          </Card>
        )}
        <p className="text-sm text-muted">Médecin : {(v.doctor as { full_name: string } | null)?.full_name ?? "—"} · <Link className="text-primary" href="/urgences/indicateurs">Indicateurs des urgences</Link></p>
      </div>
    </>
  );
}
