import { Card, Input, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Indicateurs des urgences" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
type Flow = {
  triage: number; shift_label: string; visits: number; left_before_assessment: number; rechecks_overdue: number;
  tri_count: number; tri_p50: number | null; tri_p90: number | null;
  assessment_count: number; assessment_p50: number | null; assessment_p90: number | null;
  handoff_count: number; handoff_p50: number | null; handoff_p90: number | null;
};
const format = new Intl.NumberFormat("fr", { maximumFractionDigits: 1 });
const delay = (p50: number | null, p90: number | null, count: number) =>
  p50 === null || p90 === null ? "—" : `${format.format(p50)} / ${format.format(p90)} min (n = ${count})`;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const db = await createClient();
  const [{ data }, flow] = await Promise.all([
    db.rpc("er_indicators", { p_from: from, p_to: to }),
    db.rpc("er_flow_metrics", { p_from: from, p_to: to }),
  ]);
  const i = (data ?? {}) as Record<string, number | null>;
  const n = (k: string) => Number(i[k] ?? 0);
  const m = (k: string, u: string) => (i[k] == null ? "—" : `${String(Math.round(Number(i[k]) * 10) / 10).replace(".", ",")} ${u}`);
  return (
    <>
      <PageHeader title="Indicateurs des urgences" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<><LinkButton variant="secondary" href="/urgences/statistiques">Statistiques</LinkButton><LinkButton variant="secondary" href="/urgences">Urgences</LinkButton></>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-er-indicators>
        <Stat label="Passages" value={n("visits")} hint={`${n("admitted")} hospitalisés`} />
        <Stat label="Sortis en moins de 4 h" value={pct(n("within_4h"), n("left"))} hint={`durée médiane ${m("los_median_h", "h")}`} />
        <Stat label="Délai médian jusqu'au médecin" value={m("door_to_doctor_median", "min")} />
        <Stat label="Départs non planifiés · retours < 72 h" value={`${pct(n("lwbs"), n("visits"))} · ${pct(n("revisits"), n("visits"))}`} />
        <Stat label="Attente d'un lit (médiane)" value={m("boarding_median_h", "h")} hint="décision d'hospitaliser → départ" />
        <Stat label="Sepsis : antibiotique en 1 h" value={pct(n("sepsis_abx_1h"), n("sepsis"))} hint={`${n("sepsis")} sepsis`} />
        <Stat label="AVC : imagerie (médiane)" value={m("avc_imaging_median", "min")} hint={`${n("avc")} AVC · ${n("avc_thrombolysis")} thrombolyse(s) · délai médian ${m("avc_dtn_median", "min")}`} />
        <Stat label="Coronarien : ECG en 10 min" value={pct(n("sca_ecg_10"), n("sca"))} hint={`${n("sca")} patient(s)`} />
        <Stat label="Traumatisés graves" value={n("trauma")} hint={`${n("trauma_txa")} acide tranexamique · ${n("etat")} enfant(s) ETAT · ${n("samu_prealert")} pré-alerte(s) SAMU`} />
      </div>
      <Card title="Délais par niveau de tri et heure d’arrivée" className="mt-6">
        <p className="mb-3 text-sm text-muted">Médiane et 90ᵉ percentile, en minutes. L’effectif n couvre les passages dont les deux horodatages sont connus. Les retards de réévaluation sont mesurés au moment de la consultation. Période maximale de 367 jours.</p>
        {flow.error ? <Notice tone="danger">Impossible de charger les délais détaillés.</Notice>
          : <Table head={["Tri", "Arrivée", "Passages", "Arrivée → tri", "Tri → première prise en charge", "Décision → réception en unité", "Départs avant évaluation", "Réévaluations en retard"]} empty="Aucune mesure pour cette période.">
            {((flow.data ?? []) as Flow[]).map((row) => <tr key={`${row.triage}-${row.shift_label}`}>
              <Td>{row.triage}</Td><Td>{row.shift_label}</Td><Td>{row.visits}</Td>
              <Td>{delay(row.tri_p50, row.tri_p90, row.tri_count)}</Td>
              <Td>{delay(row.assessment_p50, row.assessment_p90, row.assessment_count)}</Td>
              <Td>{delay(row.handoff_p50, row.handoff_p90, row.handoff_count)}</Td>
              <Td>{row.left_before_assessment}</Td><Td>{row.rechecks_overdue}</Td>
            </tr>)}
          </Table>}
      </Card>
    </>
  );
}
