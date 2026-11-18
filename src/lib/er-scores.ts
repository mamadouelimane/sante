import { news2 } from "./news2";

/** Score de Glasgow : yeux (1-4), verbal (1-5), moteur (1-6). */
export const GCS_EYES: [number, string][] = [[4, "Spontanée"], [3, "À la demande"], [2, "À la douleur"], [1, "Aucune"]];
export const GCS_VERBAL: [number, string][] = [[5, "Orientée"], [4, "Confuse"], [3, "Inappropriée"], [2, "Incompréhensible"], [1, "Aucune"]];
export const GCS_MOTOR: [number, string][] = [[6, "Obéit"], [5, "Localise"], [4, "Évitement"], [3, "Flexion anormale"], [2, "Extension"], [1, "Aucune"]];

export type ErVitals = { sys?: number | null; dia?: number | null; hr?: number | null; rr?: number | null; spo2?: number | null; temp?: number | null; o2?: boolean; avpu?: string | null; gcs?: number | null; pain?: number | null };

const num = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Lit les constantes d'un formulaire (champs sys, dia, hr, rr, spo2, temp, o2, avpu, gcs_e/v/m, pain). */
export function readVitals(f: FormData): ErVitals {
  const e = num(f.get("gcs_e")), v = num(f.get("gcs_v")), m = num(f.get("gcs_m"));
  const gcs = e && v && m ? e + v + m : null;
  const avpu = String(f.get("avpu") ?? "") || (gcs !== null && gcs < 15 ? (gcs <= 8 ? "U" : "V") : "A");
  return { sys: num(f.get("sys")), dia: num(f.get("dia")), hr: num(f.get("hr")), rr: num(f.get("rr")), spo2: num(f.get("spo2")), temp: num(f.get("temp")),
    o2: f.get("o2") === "1", avpu, gcs, pain: num(f.get("pain")) };
}

/** NEWS2 et niveau de tri suggéré par les constantes (aide à la décision : l'infirmier garde la main). */
/** NEWS2 n'est validé que chez l'adulte (16 ans et plus) : chez l'enfant, seuls Glasgow, SpO2 et la douleur guident la suggestion. */
export const isChild = (birth: string | null | undefined) => !!birth && Date.now() - new Date(birth).getTime() < 16 * 31_557_600_000;

export function erScores(v: ErVitals, opts: { child?: boolean } = {}) {
  const n = news2({ rr: v.rr, spo2: v.spo2, o2: v.o2, sys: v.sys, hr: v.hr, consciousness: v.avpu === "A" ? "A" : v.avpu ?? "A", temp: v.temp });
  const anyVital = !opts.child && [v.rr, v.spo2, v.sys, v.hr, v.temp].some((x) => x !== null && x !== undefined);
  let suggested: number | null = null;
  const reasons: string[] = [];
  if ((v.gcs ?? 15) <= 8) reasons.push("Glasgow ≤ 8");
  if (anyVital && n.score >= 7) reasons.push(`NEWS2 ${n.score}`);
  if ((v.spo2 ?? 100) < 90) reasons.push("SpO2 < 90 %");
  if (!opts.child && (v.sys ?? 120) < 80) reasons.push("TA systolique < 80");
  if (reasons.length) suggested = 1;
  else {
    if ((v.gcs ?? 15) <= 12) reasons.push("Glasgow ≤ 12");
    if (anyVital && n.score >= 5) reasons.push(`NEWS2 ${n.score}`);
    if (anyVital && n.risk === "moyen" && n.score < 5) reasons.push("Un paramètre très anormal");
    if ((v.pain ?? 0) >= 8) reasons.push("Douleur ≥ 8/10");
    if (reasons.length) suggested = 2;
    else if (anyVital && n.score >= 1) suggested = 3;
  }
  return { news2: anyVital ? n.score : null, risk: n.risk, partial: n.partial, gcs: v.gcs ?? null, suggested, reasons };
}

/** Format court d'affichage des constantes. */
export function vitalsLine(v: Record<string, unknown> | null | undefined) {
  if (!v) return "";
  const parts: string[] = [];
  if (v.sys) parts.push(`TA ${v.sys}/${v.dia ?? "?"}`);
  else if (v.ta) parts.push(`TA ${v.ta}`);
  const map: [string, string, string][] = [["hr", "FC", ""], ["fc", "FC", ""], ["rr", "FR", ""], ["fr", "FR", ""], ["spo2", "SpO₂", " %"], ["temp", "T°", ""], ["gcs", "GCS", ""], ["glasgow", "GCS", ""], ["pain", "EVA", ""], ["eva", "EVA", ""]];
  const seen = new Set<string>();
  for (const [k, l, u] of map) if (v[k] !== undefined && v[k] !== null && !seen.has(l)) { parts.push(`${l} ${v[k]}${u}`); seen.add(l); }
  if (v.o2) parts.push("O₂");
  return parts.join(" · ");
}
