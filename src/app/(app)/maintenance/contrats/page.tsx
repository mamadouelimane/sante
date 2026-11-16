import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { CONTRACT_KIND } from "@/lib/labels";
import { MaintenanceNav } from "../nav";
import { saveContract } from "../actions";

export const metadata = { title: "Contrats de maintenance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("maintenance_contracts").select("*, equipment(id)").order("ends_on");
  const today = todayISO(), soon = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const total = (data ?? []).filter((c) => c.ends_on >= today).reduce((s, c) => s + c.annual_cost, 0);
  return (
    <>
      <PageHeader title="Contrats de maintenance" subtitle={`Coût annuel des contrats en cours : ${fcfa(total)}`} />
      <MaintenanceNav current="/maintenance/contrats" />
      {sp.ok && <Notice tone="ok">Contrat enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Prestataire", "Type", "Période", "Équipements", "Délai d'intervention", "Coût annuel", "État"]} empty="Aucun contrat.">
        {(data ?? []).map((c) => (
          <tr key={c.id} data-contract>
            <Td><b>{c.provider}</b>{c.reference && <div className="text-xs text-muted">{c.reference}</div>}{c.contact && <div className="text-xs text-muted">{c.contact}</div>}</Td>
            <Td>{CONTRACT_KIND[c.kind]}</Td>
            <Td>{dateFr(c.starts_on)} → {dateFr(c.ends_on)}</Td>
            <Td>{(c.equipment as unknown[] | null)?.length ?? 0}</Td>
            <Td>{c.response_hours ? `${c.response_hours} h` : "—"}</Td>
            <Td className="tabular-nums">{fcfa(c.annual_cost)}</Td>
            <Td><Badge tone={c.ends_on < today ? "neutral" : c.ends_on <= soon ? "warn" : "ok"}>{c.ends_on < today ? "Échu" : c.ends_on <= soon ? "À renouveler" : "En cours"}</Badge></Td>
          </tr>
        ))}
      </Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Nouveau contrat" className="mt-8 max-w-3xl">
          <form action={saveContract} className="grid gap-3 sm:grid-cols-2">
            <Field label="Prestataire *"><Input name="provider" required /></Field>
            <Field label="Type"><Select name="kind">{Object.entries(CONTRACT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Début *"><Input name="starts_on" type="date" required /></Field>
            <Field label="Fin *"><Input name="ends_on" type="date" required /></Field>
            <Field label="Coût annuel (FCFA)"><Input name="annual_cost" type="number" min={0} defaultValue={0} /></Field>
            <Field label="Délai d'intervention garanti (heures)"><Input name="response_hours" type="number" min={1} /></Field>
            <Field label="Référence"><Input name="reference" /></Field>
            <Field label="Contact"><Input name="contact" placeholder="Nom, téléphone" /></Field>
            <div><Submit>Enregistrer le contrat</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
