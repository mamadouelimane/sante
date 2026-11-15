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

const fr = (n: number | null | undefined) => String(n).replace(".", ",");
export function range(p: LabParam) {
  const hasMin = p.min !== null && p.min !== undefined;
  const hasMax = p.max !== null && p.max !== undefined;
  if (hasMin && hasMax) return `${fr(p.min)} – ${fr(p.max)}`;
  if (hasMin) return `≥ ${fr(p.min)}`;
  if (hasMax) return `≤ ${fr(p.max)}`;
  return "";
}

/** Une ligne par paramètre : « Nom | unité | min | max » */
export function parseParams(text: string): LabParam[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, unit, min, max] = l.split("|").map((x) => x.trim());
    const n = (s?: string) => { const v = parseFloat((s ?? "").replace(",", ".")); return Number.isFinite(v) ? v : null; };
    return { name, unit: unit || undefined, min: n(min), max: n(max) };
  }).filter((p) => p.name);
}

export function paramsToText(p: unknown): string {
  return (Array.isArray(p) ? (p as LabParam[]) : [])
    .map((x) => [x.name, x.unit ?? "", x.min ?? "", x.max ?? ""].map((v) => String(v).replace(".", ",")).join(" | ").replace(/( \| )+$/, ""))
    .join("\n");
}
