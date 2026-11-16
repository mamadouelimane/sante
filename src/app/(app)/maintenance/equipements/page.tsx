import Link from "next/link";
import { Badge, Card, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CRITICALITY, EQ_CATEGORY, EQ_STATUS } from "@/lib/labels";
import { MaintenanceNav } from "../nav";
import { saveEquipment } from "../actions";
import { EquipmentFields } from "./equipment-form";

export const metadata = { title: "Équipements" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("equipment").select("id, inventory_number, name, category, criticality, brand, model, location, status, warranty_until, plans:maintenance_plans(next_due_on, active)").order("criticality").order("name");
  if (sp.statut) q = q.eq("status", sp.statut); else q = q.neq("status", "reforme");
  if (sp.categorie) q = q.eq("category", sp.categorie);
  if (sp.q) q = q.or(`name.ilike.%${sp.q.replace(/[%,()]/g, "")}%,inventory_number.ilike.%${sp.q.replace(/[%,()]/g, "")}%,serial_number.ilike.%${sp.q.replace(/[%,()]/g, "")}%`);
  const [{ data }, { data: wards }, { data: departments }, { data: contracts }] = await Promise.all([
    q, supabase.from("wards").select("id, name").order("name"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"), supabase.from("maintenance_contracts").select("id, provider, ends_on").order("ends_on", { ascending: false }),
  ]);
  type E = { id: string; inventory_number: string; name: string; category: string; criticality: number; brand: string | null; model: string | null; location: string | null; status: string; warranty_until: string | null; plans: { next_due_on: string; active: boolean }[] };
  return (
    <>
      <PageHeader title="Équipements" subtitle="Inventaire du parc biomédical et technique" />
      <MaintenanceNav current="/maintenance/equipements" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" defaultValue={sp.q ?? ""} placeholder="Nom, n° d'inventaire ou de série" className="max-w-xs" />
        <Select name="categorie" defaultValue={sp.categorie ?? ""} className="w-auto"><option value="">Toutes catégories</option>{Object.entries(EQ_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select name="statut" defaultValue={sp.statut ?? ""} className="w-auto"><option value="">En activité</option>{Object.entries(EQ_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Filtrer</button>
      </form>
      <Table head={["N°", "Équipement", "Catégorie", "Emplacement", "Prochain préventif", "État"]} empty="Aucun équipement.">
        {((data ?? []) as unknown as E[]).map((e) => {
          const next = e.plans.filter((p) => p.active).map((p) => p.next_due_on).sort()[0];
          return (
            <tr key={e.id} data-eq={e.inventory_number}>
              <Td className="font-mono text-xs">{e.inventory_number}</Td>
              <Td><Link className="font-semibold text-primary" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link>{e.criticality === 1 && <> <Badge tone="danger">{CRITICALITY[1]}</Badge></>}<div className="text-xs text-muted">{[e.brand, e.model].filter(Boolean).join(" ")}</div></Td>
              <Td>{EQ_CATEGORY[e.category]}</Td>
              <Td>{e.location ?? "—"}</Td>
              <Td className={next && next < new Date().toISOString().slice(0, 10) ? "font-semibold text-danger" : ""}>{next ? dateFr(next) : "—"}</Td>
              <Td><Badge tone={EQ_STATUS[e.status]?.tone}>{EQ_STATUS[e.status]?.label}</Badge></Td>
            </tr>
          );
        })}
      </Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Ajouter un équipement" className="mt-8">
          <form action={saveEquipment} className="flex flex-col gap-4">
            <EquipmentFields wards={wards ?? []} contracts={contracts ?? []} departments={departments ?? []} />
            <div><Submit>Enregistrer l&apos;équipement</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
