import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CANCEL_CATEGORY } from "@/lib/theatre";

export const metadata = { title: "Indicateurs du bloc" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("theatre_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number | null> & { cancel_by?: Record<string, number> };
  const n = (k: string) => Number(i[k] ?? 0);
  return (
    <>
      <PageHeader title="Indicateurs du bloc opératoire" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<><LinkButton variant="secondary" href="/bloc/infections">Infections</LinkButton><LinkButton variant="secondary" href="/bloc/rmm">Morbidité-mortalité</LinkButton><LinkButton variant="secondary" href="/bloc">Programme</LinkButton></>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-theatre-indicators>
        <Stat label="Interventions réalisées" value={n("done")} hint={`${n("scheduled")} programmées`} />
        <Stat label="Occupation des vacations" value={pct(n("used_min"), n("block_min"))} hint={`${Math.round(n("used_min") / 60)} h utilisées sur ${Math.round(n("block_min") / 60)} h · ${n("released")} vacation(s) libérée(s)`} />
        <Stat label="Premier patient à l'heure (± 15 min)" value={pct(n("first_on_time"), n("first_cases"))} />
        <Stat label="Temps médian entre deux patients" value={i.turnover_median !== null && i.turnover_median !== undefined ? `${Math.round(Number(i.turnover_median))} min` : "—"} hint={`${n("overruns")} dépassement(s) de plus de 30 min`} />
        <Stat label="Annulations le jour même" value={n("cancel_same_day")} hint={Object.entries(i.cancel_by ?? {}).map(([k, v]) => `${CANCEL_CATEGORY[k] ?? k} ${v}`).join(" · ") || "aucune"} />
        <Stat label="Check-list complète · consentement" value={`${pct(n("checklist_full"), n("done"))} · ${pct(n("consent"), n("done"))}`} />
        <Stat label="Observance ERAS" value={pct(n("eras_done"), n("eras_items"))} hint={`${n("apgar_low")} patient(s) avec Apgar chirurgical ≤ 4`} />
        <Stat label="Infections du site opératoire" value={pct(n("ssi_infected"), n("ssi_followed"))} hint={`${n("ssi_followed")} suivis faits · ${n("ssi_due")} en retard · ${n("mm_open")} dossier(s) RMM à revoir`} />
      </div>
    </>
  );
}
