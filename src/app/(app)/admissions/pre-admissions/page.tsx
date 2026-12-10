import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { PRE_KIND, PRE_STATUS } from "@/lib/preadmission";
import { createPreAdmission } from "./actions";

export const metadata = { title: "Pré-admissions" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "caisse", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const write = can(staff, ["admin", "medecin", "infirmier", "accueil"]);
  const q = (sp.q ?? "").trim();
  const [{ data: list }, { data: wards }, { data: doctors }, patient] = await Promise.all([
    supabase.from("pre_admissions").select("id, planned_on, kind, reason, status, expected_days, patient:patients(id, first_name, last_name, file_number), ward:wards(name), doctor:profiles!pre_admissions_doctor_id_fkey(full_name)")
      .in("status", sp.vue === "toutes" ? ["prevue", "prete", "admise", "annulee"] : ["prevue", "prete"]).order("planned_on").limit(200),
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  const matches = !patient && q ? (await supabase.from("patients").select("id, first_name, last_name, file_number").or(`last_name.ilike.%${q.replace(/[%,()]/g, " ")}%,file_number.ilike.%${q.replace(/[%,()]/g, " ")}%,phone.ilike.%${q.replace(/[%,()]/g, " ")}%`).limit(8)).data ?? [] : [];
  type Row = { id: string; planned_on: string; kind: string; reason: string; status: string; expected_days: number | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; ward: { name: string } | null; doctor: { full_name: string } | null };
  const rows = (list ?? []) as unknown as Row[];
  const today = new Date().toISOString().slice(0, 10);
  const in7 = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  return (
    <>
      <PageHeader title="Pré-admissions" subtitle="Hospitalisations et interventions programmées : dossier prêt avant la venue du patient"
        actions={<>{can(staff, ["admin", "accueil"]) && <Link className="text-sm text-primary" href="/secretariat/premieres-visites">Demandes de rappel</Link>}<Link className="text-sm text-primary" href={sp.vue === "toutes" ? "/admissions/pre-admissions" : "/admissions/pre-admissions?vue=toutes"}>{sp.vue === "toutes" ? "À venir seulement" : "Tout l'historique"}</Link><Link className="text-sm text-primary" href="/admissions">Admissions</Link></>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Date prévue", "Patient", "Type", "Unité", "Médecin", "Statut"]} empty="Aucune pré-admission à venir.">
        {rows.map((r) => (
          <tr key={r.id} data-pre={r.patient?.file_number}>
            <Td><Link className="font-semibold text-primary" href={`/admissions/pre-admissions/${r.id}`}>{dateFr(r.planned_on)}</Link>{r.planned_on === today ? <> <Badge tone="warn">aujourd&apos;hui</Badge></> : r.planned_on <= in7 && r.status === "prevue" ? <> <Badge tone="info">dans 7 jours</Badge></> : null}</Td>
            <Td>{r.patient ? `${fullName(r.patient)} · ${r.patient.file_number}` : "—"}</Td>
            <Td>{PRE_KIND[r.kind]}<span className="block text-xs text-muted">{r.reason}{r.expected_days ? ` · ${r.expected_days} j` : ""}</span></Td>
            <Td>{r.ward?.name ?? "—"}</Td><Td>{r.doctor?.full_name ?? "—"}</Td>
            <Td><Badge tone={PRE_STATUS[r.status]?.tone}>{PRE_STATUS[r.status]?.label}</Badge></Td>
          </tr>
        ))}
      </Table>

      {write && (
        <Card title="Programmer une venue" className="mt-6">
          {!patient ? (
            <>
              <form className="flex gap-2"><Input name="q" defaultValue={q} placeholder="Nom, téléphone ou n° de dossier" /><Submit variant="secondary">Chercher</Submit></form>
              {matches.length > 0 && <ul className="mt-3 text-sm">{matches.map((m) => <li key={m.id}><Link className="text-primary" href={`/admissions/pre-admissions?patient=${m.id}`}>{fullName(m)} · {m.file_number}</Link></li>)}</ul>}
            </>
          ) : (
            <form action={createPreAdmission} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="patient_id" value={patient.id} />
              <p className="text-sm sm:col-span-3">Patient : <b>{fullName(patient)}</b> · {patient.file_number} <Link className="ml-2 text-primary" href="/admissions/pre-admissions">changer</Link></p>
              <Field label="Date prévue"><Input type="date" name="planned_on" min={today} required /></Field>
              <Field label="Type"><Select name="kind" defaultValue="chirurgie">{Object.entries(PRE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Durée prévue (jours)"><Input type="number" name="expected_days" min={0} max={120} /></Field>
              <Field label="Motif / intervention" className="sm:col-span-2"><Input name="reason" required placeholder="Cure de hernie inguinale droite" /></Field>
              <Field label="Unité"><Select name="ward_id" defaultValue=""><option value="">—</option>{(wards ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
              <Field label="Médecin responsable"><Select name="doctor_id" defaultValue={staff.role === "medecin" ? staff.id : ""}><option value="">—</option>{(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
              <Field label="Remarques" className="sm:col-span-2"><Textarea name="notes" rows={2} /></Field>
              <div><Submit>Programmer</Submit></div>
            </form>
          )}
        </Card>
      )}
    </>
  );
}
