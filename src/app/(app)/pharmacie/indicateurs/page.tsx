import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { PROBLEM } from "@/lib/pharma-clinical";

export const metadata = { title: "Indicateurs de pharmacie clinique" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "pharmacie", "medecin", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("pharma_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number | null> & { by_problem?: Record<string, number> };
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Pharmacie clinique" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<><LinkButton variant="secondary" href="/pharmacie/validation">À analyser</LinkButton><LinkButton variant="secondary" href="/pharmacie/antibiotiques">Antibiotiques</LinkButton><LinkButton variant="secondary" href="/pharmacie/stupefiants">Stupéfiants</LinkButton></>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-pharma-indicators>
        <Stat label="Ordonnances analysées" value={pct(n("analysed"), n("rx"))} hint={`${n("rx")} ordonnances · analyses obligatoires faites : ${pct(n("required_analysed"), n("required"))}`} />
        <Stat label="Interventions pharmaceutiques" value={n("interventions")} hint={Object.entries(i.by_problem ?? {}).map(([k, v]) => `${PROBLEM[k] ?? k} ${v}`).join(" · ") || "aucune"} />
        <Stat label="Interventions acceptées" value={pct(n("accepted"), n("answered"))} hint={`${n("answered")} réponse(s)`} />
        <Stat label="Antibiotiques « Accès » (cible OMS ≥ 60 %)" value={pct(n("abx_access"), n("abx_lines"))} hint={`${n("abx_lines")} ligne(s) · ${n("abx_reserve")} « Réserve »`} />
        <Stat label="Antibiotiques réévalués à 72 h" value={pct(n("abx_reassessed_72h"), n("abx_hosp"))} hint="hospitalisation" />
        <Stat label="Conciliation d'entrée en 24 h" value={pct(n("reconciled_24h"), n("admissions"))} hint={`${n("reconciliation_discrepancies")} divergence(s) non intentionnelle(s)`} />
        <Stat label="Inventaires de stupéfiants" value={n("narcotic_counts")} hint={`${n("narcotic_gaps")} avec écart`} />
      </div>
    </>
  );
}
