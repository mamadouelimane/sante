import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName, todayISO } from "@/lib/format";
import { FREQ, GAD7, MH_CONDITION, PHQ9, SEVERITY } from "@/lib/specialties";
import { recordFollowupContact, saveFollowup, screen, screenSuicide } from "./actions";
import { CSSRS } from "@/lib/onco-safety";
import { LinkButton } from "@/components/ui";

export const metadata = { title: "Santé mentale" };
const CONTACT_OUTCOMES = { joint: "Personne jointe", injoignable: "Injoignable", rendez_vous_pris: "Rendez-vous pris", refus: "Refus de contact" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const tool = sp.outil === "gad7" ? "gad7" : "phq9";
  const qs = tool === "phq9" ? PHQ9 : GAD7;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ data: fu }, { data: risks }, { count: n30 }] = await Promise.all([
    supabase.from("mh_followups").select("id, condition, treatment, next_visit, status, clinician_id, patient:patients!inner(id, first_name, last_name, file_number), clin:profiles(full_name)").in("status", ["actif", "perdu_de_vue"]).order("next_visit"),
    supabase.from("mh_assessments").select("id, assessed_at, score, safety_plan, patient:patients(id, first_name, last_name, file_number), by:profiles(full_name)").eq("suicide_risk", true).gte("assessed_at", since).order("assessed_at", { ascending: false }),
    supabase.from("mh_assessments").select("id", { count: "exact", head: true }).gte("assessed_at", since),
  ]);
  const today = todayISO();
  const late = (fu ?? []).filter((x) => x.next_visit && x.next_visit < today);
  const selected = (fu ?? []).find((x) => x.id === sp.relance && (x.clinician_id === staff.id || can(staff, ["admin"])));
  const selectedPatient = selected?.patient as unknown as { first_name: string; last_name: string; file_number: string } | undefined;
  const { data: contacts, error: contactsError } = selected ? await supabase.from("mh_followup_contacts")
    .select("id, channel, recipient, outcome, next_attempt, recorded_at")
    .eq("followup_id", selected.id).order("recorded_at", { ascending: false }).limit(20) : { data: [], error: null };
  return (
    <>
      <PageHeader title="Santé mentale" subtitle="Dépistage (PHQ-9, GAD-7, risque suicidaire C-SSRS) et file active des patients suivis · accès réservé aux soignants, consultations tracées" actions={<><LinkButton variant="secondary" href="/sante-mentale/soins-sans-consentement">Soins sans consentement</LinkButton><LinkButton variant="secondary" href="/sante-mentale/contention">Isolement et contention</LinkButton><LinkButton variant="secondary" href="/sante-mentale/indicateurs">Indicateurs</LinkButton></>} />
      {sp.score && (
        <div data-result={sp.gravite}><Notice tone={sp.risque ? "danger" : Number(sp.score) >= 10 ? "warn" : "ok"}>
          {sp.outil === "gad7" ? "GAD-7" : "PHQ-9"} : score {sp.score}, intensité {SEVERITY[sp.gravite]?.toLowerCase()}.
          {sp.risque ? " Idées suicidaires signalées : évaluation et plan de sécurité enregistrés, avis psychiatrique et suivi rapproché." : Number(sp.score) >= 10 ? " Score significatif : évaluation clinique et prise en charge à proposer (programme mhGAP de l’OMS)." : ""}
        </Notice></div>)}
      {sp.ok && <Notice tone="ok">Suivi enregistré.</Notice>}
      {selected && <Card title="Relance du suivi" className="mb-6"
        actions={<Link href="/sante-mentale" className="text-primary underline">Fermer</Link>}>
        {selectedPatient && <p className="mb-2 font-medium">{fullName(selectedPatient)} · {selectedPatient.file_number}</p>}
        {contactsError && <Notice tone="danger">Historique des relances indisponible.</Notice>}
        <ul className="mb-3 divide-y divide-line text-sm">
          {(contacts ?? []).map((contact) => <li key={contact.id} className="py-2">
            {dateTimeFr(contact.recorded_at)} · {CONTACT_OUTCOMES[contact.outcome as keyof typeof CONTACT_OUTCOMES]}
            {" · "}{contact.channel} · {contact.recipient === "patient" ? "Patient" : "Personne autorisée"}
            {contact.next_attempt && <span> · Nouvel essai le {dateFr(contact.next_attempt)}</span>}
          </li>)}
        </ul>
        <form action={recordFollowupContact.bind(null, selected.id)} className="flex flex-wrap items-end gap-3">
          <Field label="Canal utilisé"><Select name="channel">
            <option value="appel">Appel</option><option value="message">Message</option><option value="entretien">Entretien</option>
          </Select></Field>
          <Field label="Destinataire vérifié"><Select name="recipient">
            <option value="patient">Patient</option><option value="personne_autorisee">Personne autorisée par le patient</option>
          </Select></Field>
          <Field label="Résultat"><Select name="outcome">
            {Object.entries(CONTACT_OUTCOMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <Field label="Nouvel essai le"><Input type="date" name="next_attempt" min={today} /></Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="verified" required /> Destinataire et autorisation vérifiés
          </label>
          <Submit>Consigner le contact</Submit>
        </form>
      </Card>}
      {sp.erreur && <div data-erreur><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.cssrs && <div data-cssrs={sp.cssrs}><Notice tone={sp.cssrs === "eleve" ? "danger" : sp.cssrs === "aucun" ? "ok" : "warn"}>Risque suicidaire : {{ aucun: "pas d'idée suicidaire", faible: "faible", modere: "modéré", eleve: "ÉLEVÉ : surveillance constante et avis psychiatrique immédiat" }[sp.cssrs]}.</Notice></div>}
      <Card title="Dépistage du risque suicidaire (C-SSRS)" className="mb-6">
        <form action={screenSuicide} className="flex flex-col gap-2 text-sm" data-cssrs-form>
          <Field label="N° de dossier"><Input name="file" required className="w-40" /></Field>
          {CSSRS.map((q, i) => <label key={i} className="flex items-center justify-between gap-2 border-b border-line pb-1"><span>{i + 1}. {q}</span><Select name={`c${i + 1}`} defaultValue="non" className="w-24 py-1"><option value="non">Non</option><option value="oui">Oui</option></Select></label>)}
          <Field label="Mesures immédiates et plan de sécurité (obligatoire si risque modéré ou élevé)"><Textarea name="measures" rows={2} /></Field>
          <div><Submit>Évaluer le risque</Submit></div>
        </form>
      </Card>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Patients en file active" value={(fu ?? []).length} />
        <Stat label="Rendez-vous de suivi dépassés" value={late.length} />
        <Stat label="Dépistages sur 30 jours" value={n30 ?? 0} hint={`${(risks ?? []).length} avec idées suicidaires`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {(risks ?? []).length > 0 && (
            <Card title="Idées suicidaires signalées (30 jours)">
              <ul className="flex flex-col gap-2 text-sm" data-risks>{(risks ?? []).map((r) => { const p = r.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string }; return (
                <li key={r.id} className="rounded-lg border-l-4 border-danger p-2"><Link className="font-semibold text-primary" href={`/patients/${p.id}`}>{fullName(p)}</Link> · {dateTimeFr(r.assessed_at)} · PHQ-9 {r.score}<p className="text-xs">Plan : {r.safety_plan}</p></li>); })}</ul>
            </Card>)}
          <Card title="File active">
            <Table head={["Patient", "Trouble", "Traitement", "Prochain rendez-vous", "État", "Relances"]} empty="Aucun patient suivi.">
              {(fu ?? []).map((x) => { const p = x.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string }; return (
                <tr key={x.id} data-fu={p.file_number}>
                  <Td>{fullName(p)}<div className="text-xs text-muted">{p.file_number}</div></Td><Td>{MH_CONDITION[x.condition]}</Td><Td className="text-sm">{x.treatment ?? "—"}</Td>
                  <Td>{x.next_visit ? dateFr(x.next_visit) : "—"}{x.next_visit && x.next_visit < today && <div className="text-xs font-semibold text-danger" data-late>dépassé</div>}</Td>
                  <Td><Badge tone={x.status === "actif" ? "info" : "warn"}>{x.status === "actif" ? "Actif" : "Perdu de vue"}</Badge></Td>
                  <Td>{(x.clinician_id === staff.id || can(staff, ["admin"])) && <Link className="text-primary underline" href={`/sante-mentale?relance=${x.id}`}>Suivre</Link>}</Td>
                </tr>); })}
            </Table>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Dépistage">
            <div className="mb-3 flex gap-2 text-sm"><Link href="/sante-mentale?outil=phq9" className={`rounded-full border px-3 py-1 ${tool === "phq9" ? "border-ink font-semibold" : "border-line"}`}>PHQ-9 (dépression)</Link><Link href="/sante-mentale?outil=gad7" className={`rounded-full border px-3 py-1 ${tool === "gad7" ? "border-ink font-semibold" : "border-line"}`}>GAD-7 (anxiété)</Link></div>
            <form action={screen} className="flex flex-col gap-3" data-screen={tool}>
              <input type="hidden" name="tool" value={tool} />
              <Field label="Numéro de dossier"><Input name="file" required /></Field>
              <p className="text-xs text-muted">Au cours des deux dernières semaines, à quelle fréquence le patient a-t-il été gêné par :</p>
              {qs.map((q, i) => (
                <label key={i} className="flex flex-col gap-1 text-sm"><span>{i + 1}. {q}</span>
                  <select name={`q${i}`} required defaultValue="" className="rounded border border-line px-1 py-0.5" data-q={i}><option value="" disabled>—</option>{FREQ.map((f, k) => <option key={k} value={k}>{k} · {f}</option>)}</select></label>))}
              {tool === "phq9" && <Field label="Si réponse positive à la question 9 : évaluation du risque et plan de sécurité" hint="Obligatoire dans ce cas. Ne pas laisser le patient seul en cas de risque immédiat."><Textarea name="safety" rows={2} /></Field>}
              <Submit data-score>Calculer et enregistrer</Submit>
            </form>
          </Card>
          {can(staff, ["admin", "medecin"]) && (
            <Card title="Inscrire ou mettre à jour un suivi">
              <form action={saveFollowup} className="flex flex-col gap-3" data-followup>
                <Field label="Numéro de dossier"><Input name="file" required /></Field>
                <Field label="Trouble"><Select name="condition">{Object.entries(MH_CONDITION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Traitement en cours"><Input name="treatment" /></Field>
                <Field label="Prochain rendez-vous"><Input name="next" type="date" /></Field>
                <Field label="État"><Select name="status"><option value="actif">Actif</option><option value="stabilise">Stabilisé</option><option value="perdu_de_vue">Perdu de vue</option><option value="clos">Clos</option></Select></Field>
                <Submit variant="secondary">Enregistrer</Submit>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
