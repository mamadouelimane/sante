import { Input, LinkButton, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs d'imagerie" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "imagerie", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { data } = await (await createClient()).rpc("imaging_indicators", { p_from: from, p_to: to });
  const i = (data ?? {}) as Record<string, number | null>;
  const n = (k: string) => Number(i[k] ?? 0);
  const num = (k: string, unit: string) => (i[k] == null ? "—" : `${String(Math.round(Number(i[k]) * 10) / 10).replace(".", ",")} ${unit}`);
  return (
    <>
      <PageHeader title="Indicateurs d'imagerie" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`}
        actions={<><LinkButton variant="secondary" href="/imagerie/doses">Registre des doses</LinkButton><LinkButton variant="secondary" href="/imagerie/suivis">Suivis</LinkButton><LinkButton variant="secondary" href="/imagerie">Imagerie</LinkButton></>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-imaging-indicators>
        <Stat label="Demandes" value={n("orders")} hint={`${n("validated")} comptes rendus validés`} />
        <Stat label="Délai médian demande → examen" value={num("wait_median_days", "j")} />
        <Stat label="Délai médian examen → compte rendu" value={num("report_median_h", "h")} />
        <Stat label="IRM avec questionnaire de sécurité" value={pct(n("mri_screened"), n("mri"))} hint={`${n("mri")} IRM réalisée(s)`} />
        <Stat label="Injections avec DFG connu" value={pct(n("contrast_egfr"), n("contrast"))} hint={`${n("contrast")} injection(s) · ${n("reactions")} réaction(s)`} />
        <Stat label="Doses structurées enregistrées" value={pct(n("dose_recorded"), n("ionizing"))} hint={`${n("above_drl")} examen(s) au-dessus du NRD`} />
        <Stat label="Résultats critiques transmis < 60 min" value={pct(n("critical_on_time"), n("critical"))} hint={`${n("critical")} résultat(s) critique(s)`} />
        <Stat label="Recommandations suivies" value={pct(n("followups_done"), n("followups"))} hint={`${n("followups_due")} suivi(s) échu(s) non programmé(s)`} />
        <Stat label="Concordance en double lecture" value={pct(n("peer_agree"), n("peer"))} hint={`${n("peer")} relecture(s) · ${n("peer_major")} écart(s) significatif(s)`} />
      </div>
    </>
  );
}
