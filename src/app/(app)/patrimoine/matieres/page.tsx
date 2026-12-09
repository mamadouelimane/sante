import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { EstateNav } from "../nav";
import { recordCount } from "./actions";

const labels: Record<string, string> = { entree: "Entrée au parc", mutation: "Mutation", reforme: "Réforme", inventaire: "Inventaire physique" };

export default async function Page({ searchParams }: { searchParams: Promise<{ equipement?: string; q?: string; erreur?: string; ok?: string }> }) {
  const staff = await requireRole(["admin", "direction", "technique", "comptable"]);
  const sp = await searchParams;
  const db = await createClient();
  const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.equipement ?? "") ? sp.equipement! : "";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const assets = db.from("equipment").select("id, name, inventory_number, location, status").order("inventory_number").limit(100);
  const [list, item, movements, capital, plans] = await Promise.all([
    q ? assets.eq("inventory_number", q) : assets,
    id ? db.from("equipment").select("id, name, inventory_number, location").eq("id", id).maybeSingle() : { data: null, error: null },
    id ? db.from("equipment_material_register").select("id, kind, previous, details, recorded_at").eq("equipment_id", id).order("id", { ascending: false }).limit(100) : { data: [], error: null },
    id && can(staff, ["admin", "comptable", "direction"])
      ? db.from("fixed_assets").select("id, number, status").eq("equipment_id", id).maybeSingle() : { data: null, error: null },
    id ? db.from("maintenance_plans").select("id, label, next_due_on").eq("equipment_id", id).eq("active", true).order("next_due_on") : { data: [], error: null },
  ]);
  return <>
    <PageHeader title="Registre matière des équipements" subtitle="Inventaire physique, mouvements et liens avec la maintenance et les immobilisations" />
    <EstateNav current="/patrimoine/matieres" />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Constat d’inventaire enregistré.</Notice>}
    {[list,item,movements,capital,plans].some((result) => result.error) && <Notice tone="danger">Certaines données du registre sont indisponibles.</Notice>}
    <Card title="Rechercher un équipement" className="mb-5">
      <form className="mb-3 flex items-end gap-3">
        <Field label="Numéro exact d’inventaire"><Input name="q" defaultValue={q} maxLength={80} /></Field><Submit variant="secondary">Rechercher</Submit>
      </form>
      <Table head={["Équipement", "Emplacement", "État"]} empty="Aucun équipement trouvé.">
        {(list.data ?? []).map((row) => <tr key={row.id}>
          <Td><Link className="text-primary underline" href={`/patrimoine/matieres?equipement=${row.id}`}>{row.inventory_number} · {row.name}</Link></Td>
          <Td>{row.location ?? "—"}</Td><Td>{row.status}</Td>
        </tr>)}
      </Table>
    </Card>
    {item.data && <Card title={`${item.data.inventory_number} · ${item.data.name}`}>
      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        {can(staff, ["admin", "technique", "direction"]) && <Link className="text-primary" href={`/maintenance/equipements/${id}`}>Fiche maintenance</Link>}
        {capital.data && <Link className="text-primary" href={`/comptabilite/immobilisations/${capital.data.id}`}>Immobilisation {capital.data.number}</Link>}
      </div>
      {(plans.data ?? []).length > 0 && <ul className="mb-3 text-sm">{(plans.data ?? []).map((plan) =>
        <li key={plan.id}>{plan.label} · échéance {plan.next_due_on ?? "à préciser"}</li>)}</ul>}
      <Table head={["Date", "Mouvement", "Lieu précédent", "Constat ou destination", "Observation"]} empty="Aucun mouvement enregistré depuis l’activation du registre.">
        {(movements.data ?? []).map((row) => <tr key={row.id}>
          <Td>{dateTimeFr(row.recorded_at)}</Td><Td>{labels[row.kind]}</Td><Td>{row.previous?.location ?? "—"}</Td>
          <Td>{row.details.found === false ? "Non retrouvé" : row.details.location ?? "—"}</Td><Td>{row.details.reason ?? "—"}</Td>
        </tr>)}
      </Table>
      {can(staff, ["admin", "technique", "comptable"]) && <form action={recordCount.bind(null, id)} className="mt-4 flex flex-wrap items-end gap-3">
        <Field label="Présence"><Select name="found"><option value="oui">Retrouvé</option><option value="non">Non retrouvé</option></Select></Field>
        <Field label="Lieu constaté"><Input name="location" maxLength={200} defaultValue={item.data.location ?? ""} /></Field>
        <Field label="Observation"><Input name="note" maxLength={1000} /></Field>
        <Submit>Consigner l’inventaire</Submit>
      </form>}
    </Card>}
  </>;
}
