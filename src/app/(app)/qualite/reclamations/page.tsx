import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, COMPLAINT_SEVERITY, COMPLAINT_STATUS, COMPLAINT_WRITE, RELATION } from "@/lib/complaints";
import { QualityNav } from "../nav";
import { createComplaint, saveComplaintSettings } from "./actions";

export const metadata = { title: "Réclamations" };
type C = { id: string; number: number; complainant: string; category: string; severity: string; status: string; received_at: string; due_at: string; escalated_at: string | null; responded_at: string | null; patient: { first_name: string; last_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(COMPLAINT_WRITE);
  const sp = await searchParams;
  const full = can(staff, ["admin", "qualite", "direction"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const [{ data: rows }, { data: deps }, { data: settings }, { data: pat }] = await Promise.all([
    supabase.from("complaints").select("id, number, complainant, category, severity, status, received_at, due_at, escalated_at, responded_at, patient:patients(first_name, last_name)").gte("received_at", since).order("received_at", { ascending: false }).limit(500),
    supabase.from("departments").select("id, name").order("name"),
    supabase.from("complaint_settings").select("response_days, ack_message").maybeSingle(),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, phone").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const list = (rows ?? []) as unknown as C[];
  const now = Date.now();
  const open = list.filter((c) => ["recue", "en_cours"].includes(c.status));
  const late = open.filter((c) => new Date(c.due_at).getTime() < now);
  const answered = list.filter((c) => c.responded_at);
  const inTime = answered.filter((c) => new Date(c.responded_at!).getTime() <= new Date(c.due_at).getTime());
  const delays = answered.map((c) => (new Date(c.responded_at!).getTime() - new Date(c.received_at).getTime()) / 864e5);
  const byCat = Object.entries(list.reduce<Record<string, number>>((a, c) => ({ ...a, [c.category]: (a[c.category] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const shown = sp.vue === "toutes" ? list : open;
  return (
    <>
      <PageHeader title="Réclamations des usagers" subtitle={`Accusé de réception par message, réponse sous ${settings?.response_days ?? 15} jours, escalade à la direction en cas de dépassement`} />
      <QualityNav current="/qualite/reclamations" full={full} />
      {sp.ok && <Notice tone="ok">{sp.ok === "reglages" ? "Réglages enregistrés." : "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="En cours" value={open.length} />
        <Stat label="Hors délai" value={<span className={late.length ? "text-danger" : ""} data-late={late.length}>{late.length}</span>} />
        <Stat label="Répondues dans le délai" value={answered.length ? `${Math.round((100 * inTime.length) / answered.length)} %` : "—"} hint={`${answered.length} réponses sur 12 mois`} />
        <Stat label="Délai moyen de réponse" value={delays.length ? `${(delays.reduce((a, b) => a + b, 0) / delays.length).toFixed(1).replace(".", ",")} j` : "—"} hint={byCat[0] ? `1er motif : ${COMPLAINT_CATEGORY[byCat[0][0]]} (${byCat[0][1]})` : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-2 flex gap-3 text-sm"><Link href="?" className={sp.vue !== "toutes" ? "font-bold text-primary" : "text-muted"}>En cours</Link><Link href="?vue=toutes" className={sp.vue === "toutes" ? "font-bold text-primary" : "text-muted"}>Toutes (12 mois)</Link></div>
          <Table head={["N°", "Reçue le", "Réclamant", "Motif", "Gravité", "Échéance", "État"]} empty="Aucune réclamation en cours.">
            {shown.map((c) => {
              const isLate = ["recue", "en_cours"].includes(c.status) && new Date(c.due_at).getTime() < now;
              return (
                <tr key={c.id} data-complaint={c.number}>
                  <Td><Link className="font-semibold text-primary" href={`/qualite/reclamations/${c.id}`}>{c.number}</Link></Td>
                  <Td>{dateFr(c.received_at)}</Td>
                  <Td>{c.complainant}{c.patient && <div className="text-xs text-muted">{fullName(c.patient)}</div>}</Td>
                  <Td>{COMPLAINT_CATEGORY[c.category]}</Td>
                  <Td><Badge tone={COMPLAINT_SEVERITY[c.severity].tone}>{COMPLAINT_SEVERITY[c.severity].label}</Badge></Td>
                  <Td className={isLate ? "font-semibold text-danger" : ""}>{dateFr(c.due_at)}{c.escalated_at && <div className="text-xs">escaladée</div>}</Td>
                  <Td><Badge tone={COMPLAINT_STATUS[c.status].tone}>{COMPLAINT_STATUS[c.status].label}</Badge></Td>
                </tr>);
            })}
          </Table>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Enregistrer une réclamation">
            <form action={createComplaint} className="flex flex-col gap-3" data-new-complaint>
              {pat ? <><input type="hidden" name="patient_id" value={pat.id} /><p className="text-sm">Patient : <b>{fullName(pat)}</b> ({pat.file_number})</p></>
                : <Field label="N° de dossier du patient" hint="facultatif"><Input name="file_number" /></Field>}
              <Field label="Nom du réclamant"><Input name="complainant" required defaultValue={pat ? fullName(pat) : ""} /></Field>
              <Field label="Qualité"><Select name="relation">{Object.entries(RELATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Téléphone (accusé de réception)" hint={pat ? "vide : numéro du dossier" : undefined}><Input name="phone" inputMode="tel" placeholder="77 123 45 67" /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Canal"><Select name="channel">{Object.entries(COMPLAINT_CHANNEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Gravité"><Select name="severity">{Object.entries(COMPLAINT_SEVERITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              </div>
              <Field label="Motif"><Select name="category">{Object.entries(COMPLAINT_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Service concerné"><Select name="department_id" defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Field label="Objet de la réclamation"><Textarea name="description" rows={4} required /></Field>
              <Button>Enregistrer et accuser réception</Button>
            </form>
          </Card>
          {can(staff, ["admin", "qualite"]) && (
            <Card title="Réglages">
              <form action={saveComplaintSettings} className="flex flex-col gap-3">
                <Field label="Délai de réponse (jours)"><Input name="response_days" type="number" min={1} max={90} defaultValue={settings?.response_days ?? 15} /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ack_message" defaultChecked={settings?.ack_message ?? true} /> Envoyer l’accusé de réception et l’avis de réponse</label>
                <Button variant="secondary">Enregistrer</Button>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
