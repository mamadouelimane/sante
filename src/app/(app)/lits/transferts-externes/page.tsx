import Link from "next/link";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { TRANSFER_STATUS } from "@/lib/tension";
import { requestTransfer } from "./actions";

export const metadata = { title: "Transferts vers un autre hôpital" };
type T = { id: string; number: string; status: string; urgency: string; reason: string; created_at: string; facility_name: string | null; facility: { name: string } | null; patient: { first_name: string; last_name: string; file_number: string } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: adms }, { data: fac }] = await Promise.all([
    supabase.from("external_transfers").select("id, number, status, urgency, reason, created_at, facility_name, facility:partner_facilities(name), patient:patients(first_name, last_name, file_number)").order("created_at", { ascending: false }).limit(100),
    supabase.from("admissions").select("id, patient:patients(first_name, last_name, file_number), ward:wards(name)").eq("status", "en_cours").order("admitted_at", { ascending: false }).limit(300),
    supabase.from("partner_facilities").select("id, name, level").eq("active", true).order("name"),
  ]);
  const ts = (data ?? []) as unknown as T[];
  return (
    <>
      <PageHeader title="Transferts vers un autre hôpital" subtitle="Recherche de place, accord, transport et réception" actions={<>
        {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton href="/lits/transferts-externes/entrants">Transferts entrants</LinkButton>}
        <Link className="text-sm text-primary" href="/lits">← Tableau des lits</Link>
      </>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Table head={["N°", "Patient", "Vers", "Motif", "Urgence", "Demandé le", "État"]} empty="Aucun transfert.">
        {ts.map((t) => <tr key={t.id} data-transfert-ext={t.number}><Td><Link className="font-semibold text-primary" href={`/lits/transferts-externes/${t.id}`}>{t.number}</Link></Td><Td>{fullName(t.patient)} <span className="text-xs text-muted">{t.patient.file_number}</span></Td>
          <Td className="text-sm">{t.facility?.name ?? t.facility_name}</Td><Td className="text-sm">{t.reason}</Td><Td>{t.urgency === "urgente" ? <Badge tone="danger">Urgente</Badge> : ""}</Td><Td className="text-sm">{dateTimeFr(t.created_at)}</Td>
          <Td><Badge tone={TRANSFER_STATUS[t.status][1]}>{TRANSFER_STATUS[t.status][0]}</Badge></Td></tr>)}
      </Table>
      {can(staff, ["admin", "medecin", "infirmier"]) && (
        <Card title="Demander un transfert" className="mt-6">
          <form action={requestTransfer} className="grid gap-2 sm:grid-cols-3" data-form-transfert-ext>
            <Field label="Patient hospitalisé"><Select name="admission_id" defaultValue={sp.admission ?? ""} required><option value="">—</option>{((adms ?? []) as unknown as { id: string; patient: { first_name: string; last_name: string; file_number: string }; ward: { name: string } | null }[]).map((a) => <option key={a.id} value={a.id}>{fullName(a.patient)} · {a.patient.file_number} · {a.ward?.name}</option>)}</Select></Field>
            <Field label="Établissement d'accueil"><Select name="facility_id" defaultValue=""><option value="">— autre (saisir) —</option>{(fac ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
            <Field label="ou autre établissement"><Input name="facility_name" /></Field>
            <Field label="Motif"><Input name="reason" required /></Field><Field label="Spécialité demandée"><Input name="specialty" /></Field>
            <Field label="Urgence"><Select name="urgency" defaultValue="normale"><option value="normale">Normale</option><option value="urgente">Urgente</option></Select></Field>
            <div><Button>Lancer la recherche de place</Button></div>
          </form>
        </Card>)}
    </>
  );
}
