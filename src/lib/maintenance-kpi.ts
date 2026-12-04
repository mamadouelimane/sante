// Indicateurs de maintenance (données de maintenance_kpis) et score de renouvellement des équipements.
export type Kpi = { equipment_id: string; name: string; inventory_number: string | null; category: string; criticality: number; location: string | null; status: string;
  acquired_on: string | null; purchase_price: number | null; lifetime_years: number | null; failures: number; downtime_h: number; mttr_h: number | null; mtbf_h: number | null;
  cost: number; labor_h: number; availability: number; sla_total: number; sla_met: number };

export const n = (v: unknown) => Number(v ?? 0);
export function hours(h: number | null | undefined) {
  if (h === null || h === undefined || !Number.isFinite(Number(h))) return "—";
  const v = Number(h);
  return v >= 48 ? `${Math.round(v / 24)} j` : `${Math.round(v)} h`;
}
export const ageYears = (acquired: string | null) => (acquired ? (Date.now() - Date.parse(acquired)) / (365.25 * 864e5) : null);

/** Score de renouvellement (0 à 100) : âge rapporté à la durée de vie (40), coût de maintenance cumulé rapporté au prix
 *  d'achat (30), pannes des 12 derniers mois (20), criticité vitale (10) ; un équipement hors service est prioritaire. */
export function renewalScore(k: Kpi, cumulativeCost: number, failures12: number) {
  const age = ageYears(k.acquired_on);
  const ageR = age !== null && k.lifetime_years ? age / k.lifetime_years : null;
  const costR = k.purchase_price ? cumulativeCost / k.purchase_price : null;
  let s = 0;
  s += ageR === null ? 0 : 40 * Math.min(ageR, 1.5) / 1.5;
  s += costR === null ? 0 : 30 * Math.min(costR / 0.5, 1);
  s += 20 * Math.min(failures12 / 6, 1);
  s += k.criticality === 1 ? 10 : 0;
  if (k.status === "hors_service") s = Math.max(s, 80);
  return { score: Math.round(s), ageR, costR, age };
}
export const PRIORITY = (score: number) => (score >= 70 ? { label: "À remplacer", tone: "danger" as const } : score >= 50 ? { label: "À planifier", tone: "warn" as const } : { label: "À surveiller", tone: "neutral" as const });
