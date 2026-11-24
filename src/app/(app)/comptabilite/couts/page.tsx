import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { AccountingNav } from "../nav";
import { saveCosts } from "./actions";

export const metadata = { title: "Coût par séjour" };
type R = { admission_id: string; ward: string | null; los: number; icd: string | null; bed_cost: number; drug_cost: number; lab_cost: number; act_cost: number; surgery_cost: number; revenue: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "comptable", "direction"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10);
  const from = sp.du ?? new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data }, { data: set }, { data: icd }] = await Promise.all([
    supabase.rpc("stay_costs", { p_from: from, p_to: to }),
    supabase.from("cost_settings").select("*").maybeSingle(),
    supabase.from("icd10").select("code, label").not("code", "like", "%.%"),
  ]);
  const rows = ((data ?? []) as R[]).map((r) => ({ ...r, cost: r.bed_cost + r.drug_cost + r.lab_cost + r.act_cost + r.surgery_cost }));
  const sum = (k: "cost" | "revenue") => rows.reduce((s, r) => s + r[k], 0);
  const label = (c: string) => icd?.find((x) => x.code === c)?.label ?? "";
  const groups = new Map<string, typeof rows>();
  for (const r of rows) { const k = (r.icd ?? "—").slice(0, 3); groups.set(k, [...(groups.get(k) ?? []), r]); }
  const g = [...groups.entries()].map(([k, rs]) => ({ k, n: rs.length, los: rs.reduce((s, r) => s + r.los, 0) / rs.length, cost: rs.reduce((s, r) => s + r.cost, 0) / rs.length, rev: rs.reduce((s, r) => s + r.revenue, 0) / rs.length }))
    .sort((a, b) => b.n * b.cost - a.n * a.cost);
  const parts = [["Journées d’hospitalisation", "bed_cost"], ["Médicaments délivrés", "drug_cost"], ["Examens de laboratoire", "lab_cost"], ["Actes", "act_cost"], ["Bloc opératoire", "surgery_cost"]] as const;
  const s = { bed_day_cost: 25000, icu_day_cost: 90000, theatre_minute_cost: 1500, lab_cost_pct: 45, act_cost_pct: 55, ...(set ?? {}) };
  const margin = sum("revenue") - sum("cost");
  return (
    <>
      <PageHeader title="Coût réel par séjour" subtitle="Comptabilité analytique : ce que coûte chaque hospitalisation, par diagnostic, comparé à ce qu’elle rapporte" />
      <AccountingNav current="/comptabilite/couts" />
      {sp.ok && <Notice tone="ok">Paramètres de coût enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form className="mb-4 flex items-end gap-3 text-sm"><Field label="Séjours terminés du"><Input name="du" type="date" defaultValue={from} /></Field><Field label="au"><Input name="au" type="date" defaultValue={to} /></Field><button className="rounded-lg border border-line px-3 py-2">Afficher</button></form>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Séjours analysés" value={rows.length} />
        <Stat label="Coût moyen d’un séjour" value={rows.length ? fcfa(Math.round(sum("cost") / rows.length)) : "—"} />
        <Stat label="Recette moyenne" value={rows.length ? fcfa(Math.round(sum("revenue") / rows.length)) : "—"} />
        <Stat label="Résultat sur la période" value={fcfa(margin)} hint={sum("cost") ? `couverture des coûts ${Math.round((100 * sum("revenue")) / sum("cost"))} %` : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Par diagnostic principal (catégorie CIM-10)">
            <Table head={["Diagnostic", "Séjours", "Durée moyenne", "Coût moyen", "Recette moyenne", "Écart"]} empty="Aucun séjour terminé sur la période.">
              {g.map((x) => (
                <tr key={x.k} data-group={x.k}>
                  <Td><span className="font-mono">{x.k}</span> <span className="text-sm">{label(x.k)}</span></Td><Td className="tabular-nums">{x.n}</Td><Td className="tabular-nums">{x.los.toFixed(1)} j</Td>
                  <Td className="tabular-nums" data-avg-cost>{fcfa(Math.round(x.cost))}</Td><Td className="tabular-nums">{fcfa(Math.round(x.rev))}</Td>
                  <Td className={`tabular-nums font-semibold ${x.rev - x.cost < 0 ? "text-danger" : "text-ok"}`}>{fcfa(Math.round(x.rev - x.cost))}</Td>
                </tr>))}
            </Table>
          </Card>
          <Card title="Répartition des coûts">
            <ul className="flex flex-col gap-2 text-sm">{parts.map(([l, k]) => { const v = rows.reduce((t, r) => t + r[k], 0); const pct = sum("cost") ? Math.round((100 * v) / sum("cost")) : 0; return (
              <li key={k} data-part={k}><div className="flex justify-between"><span>{l}</span><span className="tabular-nums">{fcfa(v)} · {pct} %</span></div><div className="h-2 rounded bg-line"><div className="h-2 rounded bg-primary" style={{ width: `${pct}%` }} /></div></li>); })}</ul>
          </Card>
          <Card title="Séjours les plus coûteux">
            <Table head={["Séjour", "Service", "Durée", "Coût", "Recette"]}>{[...rows].sort((a, b) => b.cost - a.cost).slice(0, 10).map((r) => (
              <tr key={r.admission_id}><Td><Link className="text-primary" href={`/admissions/${r.admission_id}`}>{r.icd ?? "sans diagnostic"}</Link></Td><Td>{r.ward}</Td><Td>{r.los} j</Td><Td className="tabular-nums">{fcfa(r.cost)}</Td><Td className="tabular-nums">{fcfa(r.revenue)}</Td></tr>))}</Table>
          </Card>
        </div>
        <Card title="Paramètres de coût">
          <p className="mb-3 text-xs text-muted">Coûts complets estimés à partir du compte de résultat (personnel, hôtellerie, entretien, amortissements), à actualiser chaque année. Les médicaments sont valorisés au coût d’achat réel des lots délivrés.</p>
          <form action={saveCosts} className="flex flex-col gap-3">
            <Field label="Journée d’hospitalisation (FCFA)"><Input name="bed" type="number" min={0} defaultValue={s.bed_day_cost} /></Field>
            <Field label="Journée de réanimation (FCFA)"><Input name="icu" type="number" min={0} defaultValue={s.icu_day_cost} /></Field>
            <Field label="Minute de bloc opératoire (FCFA)"><Input name="theatre" type="number" min={0} defaultValue={s.theatre_minute_cost} /></Field>
            <Field label="Coût des examens (% du tarif)"><Input name="lab" type="number" min={0} max={200} defaultValue={s.lab_cost_pct} /></Field>
            <Field label="Coût des actes (% du tarif)"><Input name="act" type="number" min={0} max={200} defaultValue={s.act_cost_pct} /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
