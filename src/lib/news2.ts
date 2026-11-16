/** Score NEWS2 (Royal College of Physicians, 2017) : détection précoce de la dégradation clinique.
 *  Échelle SpO2 n°1 ; les paramètres absents ne comptent pas (score partiel signalé). */
export type Vitals = { rr?: number | null; spo2?: number | null; o2?: boolean; sys?: number | null; hr?: number | null; consciousness?: string | null; temp?: number | null };

export function news2(v: Vitals) {
  const parts: number[] = [];
  let missing = 0;
  const add = (x: number | null) => (x === null ? missing++ : parts.push(x));
  const rr = v.rr ?? null, sp = v.spo2 ?? null, sys = v.sys ?? null, hr = v.hr ?? null, t = v.temp === undefined || v.temp === null ? null : Number(v.temp);
  add(rr === null ? null : rr <= 8 ? 3 : rr <= 11 ? 1 : rr <= 20 ? 0 : rr <= 24 ? 2 : 3);
  add(sp === null ? null : sp <= 91 ? 3 : sp <= 93 ? 2 : sp <= 95 ? 1 : 0);
  parts.push(v.o2 ? 2 : 0);
  add(sys === null ? null : sys <= 90 ? 3 : sys <= 100 ? 2 : sys <= 110 ? 1 : sys <= 219 ? 0 : 3);
  add(hr === null ? null : hr <= 40 ? 3 : hr <= 50 ? 1 : hr <= 90 ? 0 : hr <= 110 ? 1 : hr <= 130 ? 2 : 3);
  parts.push(!v.consciousness || v.consciousness === "A" ? 0 : 3);
  add(t === null ? null : t <= 35 ? 3 : t <= 36 ? 1 : t <= 38 ? 0 : t <= 39 ? 1 : 2);
  const score = parts.reduce((s, x) => s + x, 0);
  const red = parts.some((x) => x === 3);
  const risk = score >= 7 ? "eleve" : score >= 5 || red ? "moyen" : score >= 1 ? "faible" : "nul";
  return { score, risk, partial: missing > 0 } as const;
}

export const NEWS_LABEL: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral"; action: string }> = {
  nul: { label: "Risque nul", tone: "ok", action: "Surveillance toutes les 12 h" },
  faible: { label: "Risque faible", tone: "ok", action: "Surveillance toutes les 4 à 6 h" },
  moyen: { label: "Risque moyen", tone: "warn", action: "Appeler le médecin, surveillance horaire" },
  eleve: { label: "Risque élevé", tone: "danger", action: "Appel médical urgent, surveillance continue" },
};
