import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PREMISE_KIND, PREMISE_STATUS, m2 } from "@/lib/patrimoine";
import { EstateNav } from "../nav";
import { addPremise, assignPremise } from "../actions";

export const metadata = { title: "Locaux et surfaces" };
type P = { id: string; code: string; name: string; level: string | null; kind: string; area_m2: number; status: string; department_id: string | null; building: { code: string }; department: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "comptable", "achats", "qualite"]);
  const sp = await searchParams;
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const supabase = await createClient();
  const [{ data }, { data: bs }, { data: deps }] = await Promise.all([
    supabase.from("re_premises").select("id, code, name, level, kind, area_m2, status, department_id, building:re_buildings(code), department:departments(name)").order("code"),
    supabase.from("re_buildings").select("id, code, name").order("code"),
    supabase.from("departments").select("id, name").eq("active", true).order("sort").order("name"),
  ]);
  const ps = ((data ?? []) as unknown as P[]).sort((a, b) => (a.building.code + a.code).localeCompare(b.building.code + b.code));
  const byDep = new Map<string, number>();
  for (const p of ps) { const k = p.department?.name ?? "Non affecté"; byDep.set(k, (byDep.get(k) ?? 0) + Number(p.area_m2)); }
  const byKind = new Map<string, number>();
  for (const p of ps) byKind.set(p.kind, (byKind.get(p.kind) ?? 0) + Number(p.area_m2));
  return (
    <>
      <PageHeader title="Locaux et surfaces" subtitle="Chaque local, sa surface, son affectation et son état ; surfaces par service et par usage" actions={<PrintButton />} />
      <EstateNav current="/patrimoine/locaux" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Surfaces par service"><ul className="text-sm" data-surfaces-service>{[...byDep.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{m2(v)}</span></li>)}</ul></Card>
        <Card title="Surfaces par usage"><ul className="text-sm" data-surfaces-usage>{[...byKind.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span>{PREMISE_KIND[k]}</span><span className="tabular-nums">{m2(v)}</span></li>)}</ul></Card>
      </div>
      <Table head={["Bâtiment", "Code", "Local", "Niveau", "Usage", "Surface", "Affectation et état"]}>
        {ps.map((p) => (
          <tr key={p.id} data-local={p.code}><Td className="font-semibold">{p.building.code}</Td><Td className="font-mono text-sm">{p.code}</Td><Td>{p.name}</Td><Td className="text-sm">{p.level}</Td><Td className="text-sm">{PREMISE_KIND[p.kind]}</Td><Td className="tabular-nums">{m2(Number(p.area_m2))}</Td>
            <Td>{mgr ? <form action={assignPremise.bind(null, p.id)} className="flex flex-wrap gap-1 print:hidden"><select name="department_id" defaultValue={p.department_id ?? ""} className="max-w-48 rounded border border-line px-1 text-sm" aria-label="Service"><option value="">Non affecté</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <select name="status" defaultValue={p.status} className="rounded border border-line px-1 text-sm" aria-label="État">{Object.entries(PREMISE_STATUS).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select><button className="text-xs text-primary underline">OK</button></form>
              : <span className="text-sm">{p.department?.name ?? "—"} <Badge tone={PREMISE_STATUS[p.status][1]}>{PREMISE_STATUS[p.status][0]}</Badge></span>}</Td></tr>))}
      </Table>
      {mgr && (
        <Card title="Ajouter un local" className="mt-6 print:hidden">
          <form action={addPremise} className="grid gap-2 sm:grid-cols-4" data-form-local>
            <Field label="Bâtiment"><Select name="building_id">{(bs ?? []).map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}</Select></Field>
            <Field label="Code"><Input name="code" required /></Field><Field label="Nom"><Input name="name" required /></Field><Field label="Niveau"><Input name="level" /></Field>
            <Field label="Usage"><Select name="kind">{Object.entries(PREMISE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Surface (m²)"><Input name="area_m2" required /></Field>
            <Field label="Service"><Select name="department_id" defaultValue=""><option value="">Non affecté</option>{(deps ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field><div><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
