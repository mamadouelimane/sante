import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs de santé mentale et de rééducation" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("mh_rehab_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number>;
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Santé mentale et rééducation" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/sante-mentale">Santé mentale</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-mh-indicators>
        <Stat label="Dépistages du risque suicidaire" value={n("cssrs")} hint={`${n("cssrs_high")} à risque élevé`} />
        <Stat label="Mesures d'isolement ou de contention" value={n("restraints")} hint={`${String(i.restraint_hours ?? 0).replace(".", ",")} h au total`} />
        <Stat label="Objectifs de rééducation atteints" value={pct(n("goals_met"), n("goals_reviewed"))} hint={`${n("goals_reviewed")} bilan(s)`} />
        <Stat label="Patients à risque de chute (rééducation)" value={n("fall_risk")} />
      </div>
    </>
  );
}
