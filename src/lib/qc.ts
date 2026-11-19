// Contrôle qualité interne du laboratoire : libellés des règles de Westgard et graphique de Levey-Jennings.

export const QC_LEVEL: Record<string, string> = { bas: "Bas", normal: "Normal", haut: "Haut" };
export const QC_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  accepte: { label: "Accepté", tone: "ok" },
  alerte: { label: "Alerte (1-2s)", tone: "warn" },
  rejete: { label: "Rejeté", tone: "danger" },
};
export const QC_TODAY: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  ok: { label: "CQ du jour conforme", tone: "ok" },
  alerte: { label: "CQ du jour en alerte", tone: "warn" },
  rejete: { label: "CQ du jour rejeté", tone: "danger" },
  aucun: { label: "CQ du jour non passé", tone: "warn" },
  sans_cq: { label: "Pas de contrôle qualité défini", tone: "neutral" },
};
export const WESTGARD: Record<string, string> = {
  "1-2s": "un contrôle au-delà de 2 écarts types (avertissement)",
  "1-3s": "un contrôle au-delà de 3 écarts types (erreur aléatoire)",
  "2-2s": "deux contrôles consécutifs, ou deux niveaux de la même série, au-delà de 2 écarts types du même côté (erreur systématique)",
  "R-4s": "écart de plus de 4 écarts types entre deux niveaux de la même série (erreur aléatoire)",
  "4-1s": "quatre contrôles consécutifs au-delà d'1 écart type du même côté (dérive)",
  "10x": "dix contrôles consécutifs du même côté de la moyenne (biais)",
  perime: "lot de contrôle périmé",
};

export type QcPoint = { value: number; z: number; status: string; run_at: string };

/** Graphique de Levey-Jennings (SVG) : moyenne, ±1, ±2, ±3 écarts types, points colorés selon le statut. */
export function leveyJenningsSvg(points: QcPoint[], mean: number, sd: number, unit = "") {
  const W = 760, H = 300, L = 70, R = 16, T = 16, B = 36;
  const zmax = Math.max(3.5, ...points.map((p) => Math.min(6, Math.abs(p.z)) + 0.3));
  const y = (z: number) => T + ((zmax - z) / (2 * zmax)) * (H - T - B);
  const n = points.length;
  const x = (i: number) => L + (n <= 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R));
  const fmt = (v: number) => (Math.round(v * 100) / 100).toString().replace(".", ",");
  const lines = [3, 2, 1, 0, -1, -2, -3].map((k) => {
    const col = k === 0 ? "#0b6b55" : Math.abs(k) === 3 ? "#b42318" : Math.abs(k) === 2 ? "#9a6200" : "#9aa5a0";
    return `<line x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}" stroke="${col}" stroke-width="${k === 0 ? 1.5 : 1}" ${k === 0 ? "" : 'stroke-dasharray="4 4"'}/>`
      + `<text x="${L - 6}" y="${y(k) + 4}" text-anchor="end" font-size="11" fill="#5b6862">${k === 0 ? "x̄" : `${k > 0 ? "+" : ""}${k}s`} ${fmt(mean + k * sd)}</text>`;
  }).join("");
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(Math.max(-zmax, Math.min(zmax, p.z))).toFixed(1)}`).join(" ");
  const dots = points.map((p, i) => {
    const col = p.status === "rejete" ? "#b42318" : p.status === "alerte" ? "#c9822b" : "#0b6b55";
    const d = new Date(p.run_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
    return `<circle cx="${x(i).toFixed(1)}" cy="${y(Math.max(-zmax, Math.min(zmax, p.z))).toFixed(1)}" r="4.5" fill="${col}"><title>${d} : ${fmt(p.value)} ${unit} (z = ${fmt(p.z)})</title></circle>`;
  }).join("");
  const ticks = points.map((p, i) => (n <= 12 || i % Math.ceil(n / 12) === 0)
    ? `<text x="${x(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="#5b6862">${new Date(p.run_at).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}</text>` : "").join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Graphique de Levey-Jennings" style="width:100%;height:auto">${lines}${n ? `<path d="${path}" fill="none" stroke="#17201c" stroke-width="1"/>` : ""}${dots}${ticks}</svg>`;
}
