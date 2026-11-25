import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs de dialyse" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("dialysis_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number>;
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Indicateurs de dialyse" subtitle={`Du ${dateFr(from)} au ${dateFr(to)} · cibles KDOQI`} actions={<LinkButton variant="secondary" href="/dialyse">Dialyse</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-dialysis-indicators>
        <Stat label="Séances faites" value={`${n("done")} / ${n("planned")}`} hint={`${n("missed")} absence(s)`} />
        <Stat label="Kt/V ≥ 1,2" value={pct(n("ktv_ok"), n("ktv_measured"))} hint={`URR ≥ 65 % : ${pct(n("urr_ok"), n("ktv_measured"))}`} />
        <Stat label="Prise de poids > 4 % du poids sec" value={pct(n("idwg_high"), n("idwg_measured"))} hint={`${n("idh")} hypotension(s) per-dialytique(s)`} />
        <Stat label="Abord par fistule ou prothèse" value={pct(n("fistula"), n("patients"))} hint="cible ≥ 65 %" />
        <Stat label="Sérologies à jour" value={pct(n("serology_ok"), n("patients"))} hint={`${n("hbsag_pos")} patient(s) AgHBs+ en poste isolé`} />
      </div>
    </>
  );
}
