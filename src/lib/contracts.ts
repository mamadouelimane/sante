export const AXIS: Record<string, string> = { activite: "Activité", qualite: "Qualité et sécurité des soins", finances: "Finances", ressources_humaines: "Ressources humaines", patient: "Expérience du patient" };
export const CSTATUS: Record<string, [string, "neutral" | "info" | "ok"]> = { brouillon: ["En préparation", "neutral"], signe: ["Signé", "info"], evalue: ["Évalué", "ok"] };
export type Obj = { id: string; axis: string; label: string; indicator_key: string | null; unit: string | null; target: number; lower_is_better: boolean; cumulative: boolean; weight: number; q1: number | null; q2: number | null; q3: number | null; q4: number | null; comment: string | null };
const qs = (o: Obj) => [o.q1, o.q2, o.q3, o.q4].map((x) => (x === null || x === undefined ? null : Number(x)));
/** Réalisé : somme des trimestres pour un objectif cumulatif, moyenne des trimestres renseignés sinon. */
export function realised(o: Obj) {
  const v = qs(o).filter((x): x is number => x !== null);
  if (!v.length) return null;
  return o.cumulative ? v.reduce((a, b) => a + b, 0) : v.reduce((a, b) => a + b, 0) / v.length;
}
/** Atteinte en % ; un objectif cumulatif se compare à la cible au prorata des trimestres renseignés. Plafond 120 %. */
export function attainmentOf(o: Obj) {
  const r = realised(o);
  if (r === null || !Number(o.target)) return null;
  const n = qs(o).filter((x) => x !== null).length;
  const target = o.cumulative ? (Number(o.target) * n) / 4 : Number(o.target);
  const a = o.lower_is_better ? (100 * target) / Math.max(r, 0.0001) : (100 * r) / target;
  return Math.min(120, Math.round(a));
}
/** Score du contrat : moyenne des atteintes pondérée par le poids des objectifs mesurés. */
export function contractScore(os: Obj[]) {
  const m = os.map((o) => [attainmentOf(o), o.weight] as const).filter(([a]) => a !== null) as [number, number][];
  const w = m.reduce((s, [, x]) => s + x, 0);
  return w ? Math.round(m.reduce((s, [a, x]) => s + a * x, 0) / w) : null;
}
/** Valeurs trimestrielles d'un indicateur à partir de la série mensuelle du service. */
export function quarterValues(series: Record<string, unknown>[], key: string, year: number, cumulative: boolean) {
  return [1, 2, 3, 4].map((q) => {
    const ms = series.filter((m) => { const d = String(m.mois); return d.startsWith(String(year)) && Math.ceil(Number(d.slice(5, 7)) / 3) === q; });
    const v = ms.map((m) => m[key]).filter((x): x is number => typeof x === "number");
    if (!ms.length || !v.length) return null;
    return cumulative ? v.reduce((a, b) => a + b, 0) : Math.round((10 * v.reduce((a, b) => a + b, 0)) / v.length) / 10;
  });
}
