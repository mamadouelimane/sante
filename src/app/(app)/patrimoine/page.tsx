import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { CONDITION, m2 } from "@/lib/patrimoine";
import { EstateNav } from "./nav";
import { addBuilding, setBuildingCondition } from "./actions";

export const metadata = { title: "Patrimoine immobilier" };
type B = { id: string; code: string; name: string; site: string | null; built_year: number | null; levels: number | null; ownership: string; condition: string; re_premises: { area_m2: number; status: string }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "comptable", "achats", "qualite"]);
  const sp = await searchParams;
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const supabase = await createClient();
  const [{ data }, { data: works }] = await Promise.all([
    supabase.from("re_buildings").select("id, code, name, site, built_year, levels, ownership, condition, re_premises(area_m2, status)").order("code"),
    supabase.from("re_works").select("budget, spent, status").in("status", ["projet", "en_cours", "suspendu"]),
  ]);
  const bs = (data ?? []) as unknown as B[];
  const area = (b: B) => b.re_premises.reduce((s, p) => s + Number(p.area_m2), 0);
  const total = bs.reduce((s, b) => s + area(b), 0);
  const ws = works ?? [];
  return (
    <>
      <PageHeader title="Patrimoine immobilier" subtitle="Bâtiments, locaux et surfaces, affectations aux services, état et travaux" />
      <EstateNav current="/patrimoine" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-patrimoine-stats>
        <Stat label="Bâtiments" value={String(bs.length)} hint={`${bs.filter((b) => ["degrade", "vetuste"].includes(b.condition)).length} dégradé(s) ou vétuste(s)`} />
        <Stat label="Surface des locaux" value={m2(total)} />
        <Stat label="Chantiers ouverts" value={String(ws.length)} hint={`${ws.filter((w) => w.status === "en_cours").length} en cours`} />
        <Stat label="Budget des chantiers ouverts" value={fcfa(ws.reduce((s, w) => s + w.budget, 0))} hint={`dépensé ${fcfa(ws.reduce((s, w) => s + w.spent, 0))}`} />
      </div>
      <Table head={["Code", "Bâtiment", "Site", "Construit", "Niveaux", "Surface", "Locaux en travaux", "État"]}>
        {bs.map((b) => (
          <tr key={b.id} data-batiment={b.code}><Td className="font-semibold">{b.code}</Td><Td>{b.name}{b.ownership !== "propriete" ? <span className="ml-1 text-xs text-muted">({b.ownership === "location" ? "location" : "mis à disposition"})</span> : null}</Td><Td className="text-sm">{b.site}</Td><Td className="tabular-nums">{b.built_year ?? ""}</Td><Td className="tabular-nums">{b.levels ?? ""}</Td>
            <Td className="tabular-nums">{m2(area(b))}</Td><Td className="tabular-nums">{b.re_premises.filter((p) => p.status === "en_travaux").length || ""}</Td>
            <Td>{mgr ? <form action={setBuildingCondition.bind(null, b.id)} className="flex gap-1"><select name="condition" defaultValue={b.condition} className="rounded border border-line px-1 text-sm" aria-label="État">{Object.entries(CONDITION).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select><button className="text-xs text-primary underline">OK</button></form> : <Badge tone={CONDITION[b.condition][1]}>{CONDITION[b.condition][0]}</Badge>}</Td></tr>))}
      </Table>
      {mgr && (
        <Card title="Ajouter un bâtiment" className="mt-6">
          <form action={addBuilding} className="grid gap-2 sm:grid-cols-4" data-form-batiment>
            <Field label="Code"><Input name="code" required /></Field><Field label="Nom"><Input name="name" required /></Field><Field label="Site"><Input name="site" /></Field>
            <Field label="Année de construction"><Input name="built_year" type="number" /></Field><Field label="Niveaux"><Input name="levels" type="number" min={1} /></Field>
            <Field label="Statut"><Select name="ownership"><option value="propriete">Propriété</option><option value="location">Location</option><option value="mise_a_disposition">Mise à disposition</option></Select></Field>
            <Field label="État"><Select name="condition">{Object.entries(CONDITION).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field><div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
