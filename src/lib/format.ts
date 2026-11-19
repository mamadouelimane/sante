export const TZ = "Africa/Dakar";

export function fcfa(n: number | null | undefined) {
  return new Intl.NumberFormat("fr-FR").format(n ?? 0).replace(/ | /g, " ") + " FCFA";
}
export function dateFr(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(d));
}
export function dateTimeFr(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}
export function timeFr(d: string | Date | null | undefined) {
  if (!d) return "—";
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d));
}
/** Date du jour à Dakar (UTC+0), au format AAAA-MM-JJ */
export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
export function age(birth: string | null | undefined) {
  if (!birth) return null;
  const b = new Date(birth);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
}
export function fullName(p: { first_name?: string | null; last_name?: string | null } | null | undefined) {
  if (!p) return "—";
  return `${p.first_name ?? ""} ${(p.last_name ?? "").toUpperCase()}`.trim();
}
export function toInt(v: FormDataEntryValue | null, fallback = 0) {
  const n = parseInt(String(v ?? "").replace(/\s/g, ""), 10);
  return Number.isFinite(n) ? n : fallback;
}
export function str(v: FormDataEntryValue | null) {
  const s = String(v ?? "").trim();
  return s.length ? s : null;
}

/** Nombre de journées d'un séjour (toute journée entamée compte). */
export function days(from: string, to?: string | null) {
  const d = (new Date(to ?? Date.now()).getTime() - new Date(from).getTime()) / 86_400_000;
  return Math.max(1, Math.ceil(d));
}
/** Minutes écoulées depuis une date. */
export function minutesSince(from: string, to?: string | null) {
  return Math.max(0, Math.round((new Date(to ?? Date.now()).getTime() - new Date(from).getTime()) / 60_000));
}

/** Pluriel d'une unité de dispensation : 14 gélules, 1 comprimé, 6 sachets (unités déjà invariables laissées telles quelles). */
export function unitFr(unit: string, n: number) {
  if (n <= 1 || /[sxz]$/.test(unit) || /\b(ml|mg|g|UI|%)\b/.test(unit) || unit.includes(" ")) return unit;
  return `${unit}s`;
}
