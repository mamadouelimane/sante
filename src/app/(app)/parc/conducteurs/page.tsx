import { Badge, Button, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { FleetNav } from "../nav";
import { addDriver } from "../actions";

export const metadata = { title: "Conducteurs" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "achats", "comptable", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("vehicle_drivers").select("*").eq("active", true).order("full_name");
  const today = todayISO(), soon = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Conducteurs et ambulanciers" subtitle="Permis, catégories et validité ; un permis expiré bloque l'ordre de mission" />
      <FleetNav current="/parc/conducteurs" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Table head={["Nom", "Téléphone", "Permis", "Catégories", "Valide jusqu'au"]}>
        {(data ?? []).map((d) => <tr key={d.id} data-conducteur={d.full_name}><Td>{d.full_name}</Td><Td className="text-sm">{d.phone}</Td><Td className="font-mono text-sm">{d.license_number}</Td><Td className="text-sm">{d.license_categories}</Td>
          <Td>{d.license_until ? <Badge tone={d.license_until < today ? "danger" : d.license_until <= soon ? "warn" : "ok"}>{d.license_until < today ? "Expiré le " : ""}{dateFr(d.license_until)}</Badge> : "—"}</Td></tr>)}
      </Table>
      {can(staff, ["admin", "direction", "technique"]) && (
        <Card title="Ajouter un conducteur" className="mt-6">
          <form action={addDriver} className="grid gap-2 sm:grid-cols-5" data-form-conducteur>
            <Field label="Nom"><Input name="full_name" required /></Field><Field label="Téléphone"><Input name="phone" /></Field><Field label="N° de permis"><Input name="license_number" /></Field>
            <Field label="Catégories"><Input name="license_categories" placeholder="B, D" /></Field><Field label="Valide jusqu'au"><Input name="license_until" type="date" /></Field><div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
