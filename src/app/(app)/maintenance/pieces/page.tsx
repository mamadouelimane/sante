import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { MaintenanceNav } from "../nav";
import { addPartCompatibility, receiveParts, savePart } from "../actions";

export const metadata = { title: "Pièces détachées" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("spare_parts").select("*").order("name");
  const tech = can(staff, ["admin", "technique"]);
  const value = (data ?? []).reduce((s, p) => s + p.quantity * p.unit_cost, 0);
  const compatibility = await supabase.from("maintenance_part_compatibility")
    .select("id, part_id, brand, model, evidence").order("brand").order("model").limit(250);
  const lot = (sp.lot ?? "").trim().slice(0, 120);
  const search = lot ? await supabase.from("work_order_parts")
    .select("id, quantity, work_order_id, part:spare_parts(name), receipt:goods_receipt_items!inner(lot_number), job:work_orders(number,equipment(id,name,inventory_number))")
    .eq("receipt.lot_number", lot).order("created_at", { ascending: false }).limit(100) : { data: [], error: null };
  type Use = { id: string; quantity: number; work_order_id: string; part: { name: string } | null;
    job: { number: string; equipment: { id: string; name: string; inventory_number: string } | null } | null };
  return (
    <>
      <PageHeader title="Pièces détachées" subtitle={`Valeur du stock : ${fcfa(value)}`} />
      <MaintenanceNav current="/maintenance/pieces" />
      {sp.ok && <Notice tone="ok">{sp.ok === "entree" ? "Entrée en stock enregistrée." : sp.ok === "compatibilite" ? "Compatibilité enregistrée." : "Pièce enregistrée."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Rechercher les interventions par lot" className="mb-5">
        <form className="flex flex-wrap items-end gap-2">
          <Field label="Numéro exact du lot"><Input name="lot" defaultValue={lot} required maxLength={120} /></Field>
          <Submit variant="secondary">Rechercher</Submit>
        </form>
        {search.error && <Notice tone="danger">Recherche indisponible.</Notice>}
        {lot && !search.error && <Table head={["Pièce", "Quantité", "Équipement", "Ordre de travail"]} empty="Aucune sortie de stock rattachée à ce lot.">
          {((search.data ?? []) as unknown as Use[]).map((row) => <tr key={row.id}>
            <Td>{row.part?.name ?? "—"}</Td><Td>{row.quantity}</Td>
            <Td>{row.job?.equipment ? <Link className="text-primary" href={`/maintenance/equipements/${row.job.equipment.id}`}>{row.job.equipment.inventory_number} · {row.job.equipment.name}</Link> : "—"}</Td>
            <Td><Link className="text-primary" href={`/maintenance/ot/${row.work_order_id}`}>{row.job?.number ?? row.work_order_id}</Link></Td>
          </tr>)}
        </Table>}
      </Card>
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
      <Card title="Compatibilités documentées" className="mt-6">
        {compatibility.error ? <Notice tone="danger">Référentiel indisponible.</Notice> :
          <Table head={["Pièce", "Marque", "Modèle", "Justificatif"]} empty="Aucune compatibilité saisie.">
            {(compatibility.data ?? []).map((row) => <tr key={row.id}>
              <Td>{data?.find((part) => part.id === row.part_id)?.name ?? row.part_id}</Td>
              <Td>{row.brand}</Td><Td>{row.model}</Td><Td>{row.evidence}</Td>
            </tr>)}
          </Table>}
        {tech && <form action={addPartCompatibility} className="mt-3 flex flex-wrap items-end gap-3">
          <Field label="Pièce"><select name="part_id" required className="rounded border border-line bg-surface p-2">
            <option value="">Choisir</option>{(data ?? []).map((part) => <option key={part.id} value={part.id}>{part.name}</option>)}
          </select></Field>
          <Field label="Marque"><Input name="brand" required maxLength={120} /></Field>
          <Field label="Modèle"><Input name="model" required maxLength={120} /></Field>
          <Field label="Référence documentaire"><Input name="evidence" required minLength={3} maxLength={500} /></Field>
          <Submit>Enregistrer la compatibilité</Submit>
        </form>}
      </Card>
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
