import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs de réanimation et de nutrition" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: icu }, { data: nut }] = await Promise.all([supabase.rpc("icu_indicators", { p_from: from, p_to: to }), supabase.rpc("nutrition_indicators", { p_from: from, p_to: to })]);
  const i = (icu ?? {}) as Record<string, number>, u = (nut ?? {}) as Record<string, number>;
  const n = (k: string) => Number(i[k] ?? 0), m = (k: string) => Number(u[k] ?? 0);
  return (
    <>
      <PageHeader title="Réanimation et nutrition clinique" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<><LinkButton href="/soins/reanimation/lits">Tableau des lits</LinkButton><LinkButton variant="secondary" href="/pediatrie/malnutrition">Malnutrition de l&apos;enfant</LinkButton><LinkButton variant="secondary" href="/soins/securite">Sécurité des soins</LinkButton></>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-icu-indicators>
        <Stat label="Journées de réanimation" value={n("days")} hint={`${n("patients")} patient(s) · SOFA moyen ${String(i.sofa_mean ?? "—").replace(".", ",")}`} />
        <Stat label="Paquet PAVM complet (6/6)" value={pct(n("vap_full"), n("vent_days"))} hint={`${n("vent_days")} journée(s) de ventilation`} />
        <Stat label="Épreuve de ventilation spontanée faite" value={pct(n("sbt_done"), n("vent_days"))} hint={`${pct(n("sbt_success"), n("sbt_done"))} réussie(s)`} />
        <Stat label="Délirium évalué (CAM-ICU)" value={pct(n("cam_assessed"), n("days"))} hint={`${pct(n("delirium"), n("cam_assessed"))} positif(s)`} />
        <Stat label="Mobilisation (IMS ≥ 2)" value={pct(n("mobilised"), n("days"))} hint={`douleur évaluée ${pct(n("pain"), n("days"))} · famille ${pct(n("family"), n("days"))}`} />
        <Stat label="Dispositifs jugés retirables" value={n("device_removable")} />
        <Stat label="Dépistage nutritionnel en 48 h" value={pct(m("screened_48h"), m("admissions"))} hint={`${m("high_risk")} à risque élevé · ${m("with_plan")} avec plan`} />
      </div>
    </>
  );
}
