import Link from "next/link";
import { Card, LinkButton, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SECTIONS, alerts, fmt, monthTitle, prevMonth, type Report } from "@/lib/management";

export const metadata = { title: "Pilotage de la direction" };

function Trend({ cur, prev, bad }: { cur: number | null | undefined; prev: number | null | undefined; bad?: boolean }) {
  if (cur === null || cur === undefined || prev === null || prev === undefined || Number(prev) === Number(cur)) return <span className="text-xs text-muted">=</span>;
  const up = Number(cur) > Number(prev);
  const good = bad ? !up : up;
  const pct = Number(prev) ? ` ${Math.round((100 * (Number(cur) - Number(prev))) / Math.abs(Number(prev)))} %` : "";
  return <span className={`text-xs font-semibold ${good ? "text-ok" : "text-danger"}`}>{up ? "▲" : "▼"}{pct}</span>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois! : new Date().toISOString().slice(0, 7);
  const supabase = await createClient();
  const [{ data: cur }, { data: prev }] = await Promise.all([
    supabase.rpc("management_report", { p_month: `${month}-01` }),
    supabase.rpc("management_report", { p_month: `${prevMonth(month)}-01` }),
  ]);
  const R = cur as Report, P = prev as Report;
  const al = alerts(R);
  return (
    <>
      <PageHeader title="Pilotage de la direction" subtitle={`${monthTitle(month)} — comparé à ${monthTitle(prevMonth(month)).toLowerCase()}`}
        actions={<div className="flex gap-2"><LinkButton href="/tableaux-de-bord/direction-generale">Tableau de bord du DG</LinkButton><LinkButton variant="secondary" href="/pilotage/commande">Centre de commande</LinkButton><LinkButton variant="secondary" href="/pilotage/national">Vue nationale</LinkButton><LinkButton href={`/pilotage/rapport?mois=${month}`}>Rapport mensuel</LinkButton></div>} />
      <form className="mb-6 flex items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={month} className="rounded-lg border border-line px-3 py-2" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
      </form>
      <Card title="Points d'attention" className="mb-6">
        {al.length === 0 ? <p className="text-sm text-ok" data-alerts="0">Aucun point d&apos;attention.</p> : (
          <ul className="space-y-2" data-alerts={al.length}>{al.map((a) => (
            <li key={a.text} className="flex items-center gap-2 text-sm"><span className={`h-2.5 w-2.5 rounded-full ${a.level === "danger" ? "bg-danger" : "bg-warn"}`} />
              <Link className="hover:underline" href={a.href}>{a.text}</Link></li>))}</ul>)}
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.key} title={s.title}>
            <table className="w-full text-sm" data-section={s.key}>
              <tbody>
                {s.rows.map(([k, label, f, bad]) => (
                  <tr key={k} className="border-b border-line/50 last:border-0" data-kpi={k}>
                    <td className="py-1.5">{label}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">{fmt(R[s.key][k] as number | null, f)}</td>
                    <td className="w-16 py-1.5 text-right"><Trend cur={R[s.key][k] as number | null} prev={P[s.key][k] as number | null} bad={bad} /></td>
                  </tr>))}
              </tbody>
            </table>
          </Card>))}
      </div>
    </>
  );
}
