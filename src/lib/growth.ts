/**
 * Poids pour l'âge (normes de croissance OMS 2006), de 0 à 60 mois : courbes −3, −2, médiane et +2 écarts-types (kg).
 * Valeurs arrondies à 0,1 kg aux âges clés ; interpolation linéaire entre deux âges.
 */
const AGES = [0, 1, 2, 3, 4, 6, 9, 12, 18, 24, 36, 48, 60];
const REF = {
  M: { m3: [2.1, 2.9, 3.8, 4.4, 4.9, 5.7, 6.4, 6.9, 7.8, 8.6, 10.0, 11.2, 12.4], m2: [2.5, 3.4, 4.3, 5.0, 5.6, 6.4, 7.1, 7.7, 8.8, 9.7, 11.3, 12.7, 14.1],
       med: [3.3, 4.5, 5.6, 6.4, 7.0, 7.9, 8.9, 9.6, 10.9, 12.2, 14.3, 16.3, 18.3], p2: [4.4, 5.8, 7.1, 8.0, 8.7, 9.8, 11.0, 12.0, 13.7, 15.3, 18.3, 21.2, 24.2] },
  F: { m3: [2.0, 2.7, 3.4, 4.0, 4.4, 5.1, 5.7, 6.3, 7.2, 8.1, 9.6, 10.9, 12.1], m2: [2.4, 3.2, 3.9, 4.5, 5.0, 5.7, 6.5, 7.0, 8.1, 9.0, 10.8, 12.3, 13.7],
       med: [3.2, 4.2, 5.1, 5.8, 6.4, 7.3, 8.2, 8.9, 10.2, 11.5, 13.9, 16.1, 18.2], p2: [4.2, 5.5, 6.6, 7.5, 8.2, 9.3, 10.5, 11.5, 13.2, 14.8, 18.1, 21.5, 24.9] },
};
export type Curve = "m3" | "m2" | "med" | "p2";
export function refAt(sex: "M" | "F", months: number, curve: Curve) {
  const t = REF[sex][curve];
  if (months <= 0) return t[0];
  if (months >= 60) return t[t.length - 1];
  const i = AGES.findIndex((a) => a > months);
  const a0 = AGES[i - 1], a1 = AGES[i];
  return t[i - 1] + ((t[i] - t[i - 1]) * (months - a0)) / (a1 - a0);
}
export const refCurve = (sex: "M" | "F", curve: Curve) => Array.from({ length: 61 }, (_, m) => ({ x: m, y: Math.round(refAt(sex, m, curve) * 100) / 100 }));

/** Interprétation d'un poids : insuffisance pondérale sévère (< −3 ET), modérée (< −2 ET), normale, au-dessus de +2 ET. */
export function weightStatus(sex: "M" | "F", months: number, kg: number): { label: string; tone: "danger" | "warn" | "ok" | "info" } {
  if (kg < refAt(sex, months, "m3")) return { label: "Insuffisance pondérale sévère (< −3 ET)", tone: "danger" };
  if (kg < refAt(sex, months, "m2")) return { label: "Insuffisance pondérale modérée (< −2 ET)", tone: "warn" };
  if (kg > refAt(sex, months, "p2")) return { label: "Poids élevé pour l'âge (> +2 ET)", tone: "info" };
  return { label: "Poids normal pour l'âge", tone: "ok" };
}
export const monthsBetween = (birth: string, at: string) => (new Date(at).getTime() - new Date(`${birth}T00:00:00Z`).getTime()) / (30.4375 * 86_400_000);
