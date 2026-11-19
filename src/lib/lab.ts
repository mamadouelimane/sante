import type { LabParam } from "./types";

export function paramsOf(p: unknown): LabParam[] {
  const list = Array.isArray(p) ? (p as LabParam[]) : [];
  return list.length ? list : [{ name: "Résultat" }];
}

export function num(v: unknown) {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** "bas" | "haut" | null */
export function flag(value: unknown, p: LabParam): "bas" | "haut" | null {
  const n = num(value);
  if (n === null) return null;
  if (p.min !== null && p.min !== undefined && n < p.min) return "bas";
  if (p.max !== null && p.max !== undefined && n > p.max) return "haut";
  return null;
}

/** Valeur critique (seuil d'alerte immédiate au prescripteur) */
export function critical(value: unknown, p: LabParam): boolean {
  const n = num(value);
  if (n === null) return false;
  return (p.crit_min !== null && p.crit_min !== undefined && n < p.crit_min) || (p.crit_max !== null && p.crit_max !== undefined && n > p.crit_max);
}

const fr = (n: number | null | undefined) => String(n).replace(".", ",");
export function range(p: LabParam) {
  const hasMin = p.min !== null && p.min !== undefined;
  const hasMax = p.max !== null && p.max !== undefined;
  if (hasMin && hasMax) return `${fr(p.min)} – ${fr(p.max)}`;
  if (hasMin) return `≥ ${fr(p.min)}`;
  if (hasMax) return `≤ ${fr(p.max)}`;
  return "";
}

/** Une ligne par paramètre : « Nom | unité | min | max | critique bas | critique haut » */
export function parseParams(text: string): LabParam[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, unit, min, max, cmin, cmax, loinc] = l.split("|").map((x) => x.trim());
    const n = (s?: string) => { const v = parseFloat((s ?? "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
    return { name, unit: unit || undefined, min: n(min), max: n(max), crit_min: n(cmin), crit_max: n(cmax), ...(loinc ? { loinc } : {}) };
  }).filter((p) => p.name);
}

export function paramsToText(p: unknown): string {
  return (Array.isArray(p) ? (p as LabParam[]) : [])
    .map((x) => [x.name, x.unit ?? "", x.min ?? "", x.max ?? "", x.crit_min ?? "", x.crit_max ?? ""].map((v) => String(v).replace(".", ","))
      .concat(x.loinc ? [x.loinc] : []).join(" | ").replace(/( \| )+$/, ""))
    .join("\n");
}
