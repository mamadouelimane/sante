import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { REACTION_TYPE } from "@/lib/blood-safety";

export const metadata = { title: "Hémovigilance" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo", "medecin", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("blood_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number> & { by_type?: Record<string, number> };
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Hémovigilance et bon usage du sang" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/banque-de-sang">Banque de sang</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-blood-indicators>
        <Stat label="Poches transfusées" value={n("transfused")} hint={`${n("requests")} demande(s) · ${n("vital")} vitale(s)`} />
        <Stat label="Traçabilité complète" value={pct(n("traced"), n("transfused"))} hint="contrôle à deux, constantes à 15 min" />
        <Stat label="Réactions pour 1 000 poches" value={n("transfused") ? Math.round((n("reactions") / n("transfused")) * 1000) : "—"} hint={Object.entries(i.by_type ?? {}).map(([k, v]) => `${REACTION_TYPE[k] ?? k} ${v}`).join(" · ") || "aucune"} />
        <Stat label="CGR programmés avec Hb ≥ 8" value={pct(n("cgr_hb_over8"), n("cgr_programmed"))} hint="stratégie restrictive" />
        <Stat label="Poches perdues (périmées, détruites)" value={pct(n("wasted"), n("wasted") + n("issued"))} hint={`${n("wasted")} poche(s)`} />
        <Stat label="Unités demandées / transfusées" value={n("transfused") ? String(Math.round((n("requested_units") / n("transfused")) * 10) / 10).replace(".", ",") : "—"} hint="cible ≤ 2" />
      </div>
    </>
  );
}
