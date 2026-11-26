import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs des consultations" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("opd_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number | null>;
  const n = (k: string) => Number(i[k] ?? 0);
  const m = (k: string, u: string) => (i[k] == null ? "—" : `${Math.round(Number(i[k]))} ${u}`);
  return (
    <>
      <PageHeader title="Consultations externes" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/opd">Consultations</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-opd-indicators>
        <Stat label="Consultations" value={n("visits")} />
        <Stat label="Attente médiane avant le médecin" value={m("wait_median", "min")} hint={`${pct(n("wait_over_60"), n("seen"))} attendent plus d'une heure`} />
        <Stat label="Durée médiane de consultation" value={m("duration_median", "min")} />
        <Stat label="Absences aux rendez-vous" value={pct(n("no_show"), n("appointments"))} hint={`${n("appointments")} rendez-vous · délai médian ${m("lead_median_days", "j")}`} />
      </div>
    </>
  );
}
