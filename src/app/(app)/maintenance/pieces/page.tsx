import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { MaintenanceNav } from "../nav";
import { receiveParts, savePart } from "../actions";

export const metadata = { title: "Pièces détachées" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("spare_parts").select("*").order("name");
  const tech = can(staff, ["admin", "technique"]);
  const value = (data ?? []).reduce((s, p) => s + p.quantity * p.unit_cost, 0);
  return (
    <>
      <PageHeader title="Pièces détachées" subtitle={`Valeur du stock : ${fcfa(value)}`} />
      <MaintenanceNav current="/maintenance/pieces" />
      {sp.ok && <Notice tone="ok">{sp.ok === "entree" ? "Entrée en stock enregistrée." : "Pièce enregistrée."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Pièce", "Emplacement", "Stock", "Seuil", "Coût unitaire", ""]} empty="Aucune pièce.">
        {(data ?? []).map((p) => (
          <tr key={p.id} data-part={p.name}>
            <Td><b>{p.name}</b>{p.reference && <div className="text-xs text-muted">{p.reference}</div>}</Td>
            <Td>{p.location ?? "—"}</Td>
            <Td className="tabular-nums">{p.quantity} {p.quantity <= p.min_quantity && <Badge tone="danger">À commander</Badge>}</Td>
            <Td className="tabular-nums">{p.min_quantity}</Td>
            <Td className="tabular-nums">{fcfa(p.unit_cost)}</Td>
            <Td>{tech && (
              <form action={receiveParts.bind(null, p.id)} className="flex items-center gap-1">
                <Input name="quantity" type="number" min={1} placeholder="Qté" className="w-20" />
                <Submit variant="ghost">Entrée</Submit>
              </form>
            )}</Td>
          </tr>
        ))}
      </Table>
      {tech && (
        <Card title="Nouvelle pièce" className="mt-8 max-w-3xl">
          <form action={savePart} className="grid gap-3 sm:grid-cols-3">
            <Field label="Nom *"><Input name="name" required /></Field>
            <Field label="Référence"><Input name="reference" /></Field>
            <Field label="Emplacement"><Input name="location" /></Field>
            <Field label="Stock initial"><Input name="quantity" type="number" min={0} defaultValue={0} /></Field>
            <Field label="Seuil d'alerte"><Input name="min_quantity" type="number" min={0} defaultValue={1} /></Field>
            <Field label="Coût unitaire (FCFA)"><Input name="unit_cost" type="number" min={0} defaultValue={0} /></Field>
            <div><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
