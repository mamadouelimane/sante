import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { WORK_KIND, WORK_STATUS } from "@/lib/patrimoine";
import { EstateNav } from "../nav";
import { addWork } from "../actions";

export const metadata = { title: "Travaux" };
type W = { id: string; number: string; title: string; kind: string; contractor: string | null; budget: number; spent: number; planned_end: string | null; progress: number; status: string; building: { code: string } | null; premise: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "comptable", "achats", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: bs }, { data: ps }] = await Promise.all([
    supabase.from("re_works").select("id, number, title, kind, contractor, budget, spent, planned_end, progress, status, building:re_buildings(code), premise:re_premises(name)").order("created_at", { ascending: false }),
    supabase.from("re_buildings").select("id, code, name").order("code"),
    supabase.from("re_premises").select("id, code, name, building:re_buildings(code)").order("code"),
  ]);
  const ws = (data ?? []) as unknown as W[];
  const today = todayISO();
  return (
    <>
      <PageHeader title="Travaux" subtitle="Chantiers : budget et dépenses, avancement, échéance, entreprise ; un local en chantier passe « en travaux »" />
      <EstateNav current="/patrimoine/travaux" />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Table head={["N°", "Chantier", "Lieu", "Nature", "Budget", "Dépensé", "Avancement", "Échéance", "État"]}>
        {ws.map((w) => { const late = w.planned_end && w.planned_end < today && ["en_cours", "suspendu"].includes(w.status); const over = w.spent > w.budget; return (
          <tr key={w.id} data-chantier={w.number}><Td><Link className="font-mono font-semibold text-primary" href={`/patrimoine/travaux/${w.id}`}>{w.number}</Link></Td><Td>{w.title}<div className="text-xs text-muted">{w.contractor}</div></Td><Td className="text-sm">{w.building?.code ?? ""}{w.premise ? ` · ${w.premise.name}` : ""}</Td><Td className="text-sm">{WORK_KIND[w.kind]}</Td>
            <Td className="tabular-nums">{fcfa(w.budget)}</Td><Td className={`tabular-nums ${over ? "font-semibold text-danger" : ""}`}>{fcfa(w.spent)}</Td>
            <Td><div className="h-2 w-24 rounded bg-line"><div className="h-2 rounded bg-primary" style={{ width: `${w.progress}%` }} /></div><span className="text-xs">{w.progress} %</span></Td>
            <Td className={`text-sm ${late ? "font-semibold text-danger" : ""}`}>{w.planned_end ? dateFr(w.planned_end) : ""}{late ? " (retard)" : ""}</Td><Td><Badge tone={WORK_STATUS[w.status][1]}>{WORK_STATUS[w.status][0]}</Badge></Td></tr>); })}
      </Table>
      {can(staff, ["admin", "direction", "technique"]) && (
        <Card title="Nouveau chantier" className="mt-6">
          <form action={addWork} className="grid gap-2 sm:grid-cols-4" data-form-chantier>
            <Field label="Intitulé"><Input name="title" required /></Field><Field label="Nature"><Select name="kind">{Object.entries(WORK_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Bâtiment"><Select name="building_id" defaultValue=""><option value="">—</option>{(bs ?? []).map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}</Select></Field>
            <Field label="Local concerné"><Select name="premise_id" defaultValue=""><option value="">—</option>{((ps ?? []) as unknown as { id: string; code: string; name: string; building: { code: string } }[]).map((p) => <option key={p.id} value={p.id}>{p.building.code} · {p.name}</option>)}</Select></Field>
            <Field label="Entreprise"><Input name="contractor" /></Field><Field label="Budget (FCFA)"><Input name="budget" type="number" min={0} /></Field><Field label="Financement"><Input name="funding" /></Field>
            <Field label="Début prévu"><Input name="planned_start" type="date" /></Field><Field label="Fin prévue"><Input name="planned_end" type="date" /></Field><div><Button>Créer le chantier</Button></div>
          </form>
        </Card>)}
    </>
  );
}
