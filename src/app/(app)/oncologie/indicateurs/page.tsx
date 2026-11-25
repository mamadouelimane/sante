import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs de cancérologie" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "pharmacie", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("onco_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number>;
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Indicateurs de cancérologie" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/oncologie">Cancérologie</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-onco-indicators>
        <Stat label="Nouveaux cancers" value={n("cases")} hint={`${pct(n("with_rcp"), n("cases"))} présentés en RCP`} />
        <Stat label="RCP avant le premier traitement" value={pct(n("rcp_before_tx"), n("treated"))} />
        <Stat label="Diagnostic → traitement ≤ 30 jours" value={pct(n("within_30"), n("treated"))} hint={`médiane ${i.dx_to_tx_median ?? "—"} j`} />
        <Stat label="Cycles reportés · réduits" value={`${pct(n("delayed"), n("cycles"))} · ${pct(n("reduced"), n("cycles"))}`} hint={`${n("cycles")} cycle(s)`} />
        <Stat label="Toxicités de grade ≥ 3" value={pct(n("tox3"), n("cycles"))} hint={`${n("fn")} neutropénie(s) fébrile(s) · ${n("tox_deaths")} décès toxique(s)`} />
      </div>
    </>
  );
}
