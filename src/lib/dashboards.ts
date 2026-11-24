/** Tableaux de bord de la direction générale, de la direction financière et des chefs de service. */
export type Kpi = {
  mois: string; consultations: number; admissions: number; sorties: number; deces: number; journees: number; dms: number | null; lits: number;
  taux_occupation: number | null; mortalite: number | null; urgences: number | null; attente_urgences_min: number | null;
  facture: number; encaisse: number; regle_organismes: number; taux_recouvrement: number | null; depenses: number; masse_salariale: number | null;
  evenements: number; graves: number; ias: number;
};
export type Fmt = "n" | "fcfa" | "pct" | "j" | "min";

/** Indicateurs que la direction peut piloter avec un objectif annuel (valeur mensuelle visée, ou plafond). */
export const INDICATORS: { key: keyof Kpi & string; label: string; fmt: Fmt; lowerIsBetter?: boolean; hint: string }[] = [
  { key: "consultations", label: "Consultations", fmt: "n", hint: "consultations terminées par mois" },
  { key: "admissions", label: "Admissions", fmt: "n", hint: "entrées en hospitalisation par mois" },
  { key: "taux_occupation", label: "Taux d'occupation des lits", fmt: "pct", hint: "en %, objectif minimal" },
  { key: "dms", label: "Durée moyenne de séjour", fmt: "j", lowerIsBetter: true, hint: "en jours, à ne pas dépasser" },
  { key: "facture", label: "Chiffre d'affaires facturé", fmt: "fcfa", hint: "FCFA par mois" },
  { key: "taux_recouvrement", label: "Taux de recouvrement", fmt: "pct", hint: "encaissé ÷ facturé, en %" },
  { key: "attente_urgences_min", label: "Attente aux urgences", fmt: "min", lowerIsBetter: true, hint: "minutes avant le premier examen médical, à ne pas dépasser" },
  { key: "mortalite", label: "Mortalité hospitalière", fmt: "pct", lowerIsBetter: true, hint: "en % des sorties, à ne pas dépasser" },
];

export function fmtv(v: number | null | undefined, f: Fmt) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  if (f === "fcfa") return short(n);
  const s = n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/[  ]/g, " ");
  return f === "pct" ? `${s} %` : f === "j" ? `${s} j` : f === "min" ? `${s} min` : s;
}
/** Montants lisibles d'un coup d'œil : 34,6 M FCFA. */
export function short(n: number) {
  const a = Math.abs(n);
  const s = a >= 1e9 ? `${(n / 1e9).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} Md` : a >= 1e6 ? `${(n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`
    : a >= 1e4 ? `${Math.round(n / 1e3).toLocaleString("fr-FR")} k` : n.toLocaleString("fr-FR");
  return `${s.replace(/[  ]/g, " ")} FCFA`;
}

/** Atteinte d'un objectif : pour un plafond, 100 % = au plafond ou en dessous. */
export function attainment(v: number | null | undefined, target: number | null | undefined, lowerIsBetter?: boolean) {
  if (v === null || v === undefined || !target) return null;
  return lowerIsBetter ? Math.round((100 * target) / Math.max(Number(v), 0.0001)) : Math.round((100 * Number(v)) / target);
}
export function tone(pct: number | null) {
  return pct === null ? "neutral" : pct >= 100 ? "ok" : pct >= 85 ? "warn" : "danger";
}

const VOLUMES: (keyof Kpi)[] = ["consultations", "admissions", "sorties", "deces", "journees", "urgences", "facture", "encaisse", "regle_organismes", "depenses", "evenements", "graves", "ias"];
/** Le mois en cours n'est pas terminé : on projette les volumes à fin de mois pour les comparer à l'objectif. */
export function projected(k: Kpi, key: keyof Kpi) {
  const v = Number(k[key] ?? 0);
  if (!VOLUMES.includes(key)) return v;
  const d = new Date(), m = new Date(`${k.mois}T00:00:00Z`);
  if (d.getUTCFullYear() !== m.getUTCFullYear() || d.getUTCMonth() !== m.getUTCMonth()) return v;
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.round((v * days) / Math.max(1, d.getUTCDate()));
}

export function monthShort(m: string) {
  return new Date(`${m.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }).replace(".", "");
}
export function monthLong(m: string) {
  const s = new Date(`${m.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const METHOD_LABEL: Record<string, string> = {
  especes: "Espèces", wave: "Wave", orange_money: "Orange Money", carte: "Carte bancaire", assurance: "Prise en charge", autre: "Autre", caution: "Caution", avoir: "Avoir",
};
export const EQ_LABEL: Record<string, string> = { en_panne: "En panne", hors_service: "Hors service", en_maintenance: "En maintenance" };

/** Évolution par rapport au mois précédent, en projetant le mois en cours pour les volumes. */
export function trend(cur: Kpi | undefined | null, prev: Kpi | undefined | null, key: keyof Kpi) {
  if (!cur || !prev) return null;
  const a = projected(cur, key), b = Number(prev[key] ?? 0);
  if (cur[key] === null || prev[key] === null || !b) return null;
  return Math.round((100 * (a - b)) / Math.abs(b));
}
