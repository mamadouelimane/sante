// Vue nationale : indicateurs agrégés par établissement, carte schématique du Sénégal (SVG, sans
// service cartographique externe : aucune donnée ne sort et la page fonctionne hors connexion).

export const REGIONS = ["Dakar", "Diourbel", "Fatick", "Kaffrine", "Kaolack", "Kédougou", "Kolda", "Louga", "Matam", "Saint-Louis", "Sédhiou", "Tambacounda", "Thiès", "Ziguinchor"] as const;

/** Chef-lieu de chaque région [latitude, longitude] : position par défaut d'un établissement sans coordonnées. */
export const REGION_CENTER: Record<string, [number, number]> = {
  Dakar: [14.69, -17.45], Thiès: [14.79, -16.93], Diourbel: [14.65, -16.23], Fatick: [14.34, -16.41], Kaolack: [14.15, -16.07],
  Kaffrine: [14.11, -15.55], Louga: [15.62, -16.22], "Saint-Louis": [16.03, -16.49], Matam: [15.66, -13.26], Tambacounda: [13.77, -13.67],
  Kédougou: [12.56, -12.18], Kolda: [12.89, -14.94], Sédhiou: [12.71, -15.56], Ziguinchor: [12.58, -16.27],
};

export const FACILITY_LEVEL: Record<string, string> = {
  poste: "Poste de santé", centre: "Centre de santé", hopital_district: "Hôpital de district", hopital_regional: "Hôpital régional",
  hopital_national: "Hôpital national", clinique_privee: "Clinique privée", autorite: "Autorité sanitaire",
};

export type Facility = {
  id: string; nom: string; niveau: string | null; region: string | null; district: string | null; lat: number | null; lng: number | null;
  consultations: number; nouveaux_patients: number; urgences: number; admissions: number; deces: number; accouchements: number;
  lits: number; lits_occupes: number; paludisme: number; mdo: number; ruptures: number; derniere_activite: string | null;
};
export type Overview = { mois: string; perimetre: { scope: string; region: string | null; district: string | null; label: string }; etablissements: Facility[] };

export const INDICATORS = [
  ["consultations", "Consultations"], ["nouveaux_patients", "Nouveaux patients"], ["urgences", "Passages aux urgences"],
  ["admissions", "Hospitalisations"], ["deces", "Décès hospitaliers"], ["accouchements", "Accouchements"],
  ["paludisme", "Cas de paludisme"], ["mdo", "Maladies à déclaration obligatoire"], ["ruptures", "Médicaments en rupture"],
] as const;
export type IndicatorKey = (typeof INDICATORS)[number][0];

/** Établissement silencieux : aucune activité saisie depuis plus de 7 jours. */
export const SILENT_DAYS = 7;
export function silentDays(f: Facility, now = Date.now()) {
  if (!f.derniere_activite) return null;
  return Math.floor((now - new Date(f.derniere_activite).getTime()) / 86400000);
}
export function alertsOf(f: Facility, now = Date.now()) {
  const a: string[] = [];
  const s = silentDays(f, now);
  if (s === null || s > SILENT_DAYS) a.push(s === null ? "aucune activité saisie" : `aucune saisie depuis ${s} jours`);
  if (f.ruptures > 0) a.push(`${f.ruptures} rupture(s) de médicaments`);
  if (f.lits > 0 && f.lits_occupes / f.lits >= 0.95) a.push("lits saturés");
  if (f.mdo > 0) a.push(`${f.mdo} cas de maladie à déclaration obligatoire`);
  return a;
}

export function byRegion(list: Facility[]) {
  const m = new Map<string, Facility[]>();
  for (const f of list) { const k = f.region ?? "Région non renseignée"; m.set(k, [...(m.get(k) ?? []), f]); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([region, fs]) => ({
    region, n: fs.length,
    sum: Object.fromEntries(INDICATORS.map(([k]) => [k, fs.reduce((s, f) => s + Number(f[k] ?? 0), 0)])) as Record<IndicatorKey, number>,
    lits: fs.reduce((s, f) => s + f.lits, 0), lits_occupes: fs.reduce((s, f) => s + f.lits_occupes, 0),
  }));
}

/** Regroupement par district sanitaire (dans sa région), pour les équipes cadres de district et les régions médicales. */
export function byDistrict(list: Facility[]) {
  const m = new Map<string, Facility[]>();
  for (const f of list) { const k = `${f.region ?? "Région ?"}|${f.district ?? "District non renseigné"}`; m.set(k, [...(m.get(k) ?? []), f]); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([k, fs]) => ({
    region: k.split("|")[0], district: k.split("|")[1], n: fs.length,
    sum: Object.fromEntries(INDICATORS.map(([key]) => [key, fs.reduce((s, f) => s + Number(f[key] ?? 0), 0)])) as Record<IndicatorKey, number>,
    lits: fs.reduce((s, f) => s + f.lits, 0), lits_occupes: fs.reduce((s, f) => s + f.lits_occupes, 0),
  }));
}

// ---- carte : projection équirectangulaire du cadre 12,2°N–16,8°N / 17,6°O–11,2°O
export const MAP = { w: 640, h: 460, lat0: 12.2, lat1: 16.8, lng0: -17.6, lng1: -11.2 };
export function project(lat: number, lng: number): [number, number] {
  const kx = MAP.w / (MAP.lng1 - MAP.lng0), ky = MAP.h / (MAP.lat1 - MAP.lat0);
  const k = Math.min(kx, ky * 1.0);
  return [Math.round((lng - MAP.lng0) * k * 10) / 10, Math.round((MAP.lat1 - lat) * ky * 10) / 10];
}
/** Contour simplifié du Sénégal (avec l'enclave de la Gambie), [latitude, longitude]. Tracé schématique. */
export const SENEGAL: [number, number][] = [
  [16.05, -16.52], [16.50, -16.30], [16.48, -15.70], [16.66, -14.97], [16.62, -14.35], [16.20, -13.90], [15.66, -13.25],
  [15.30, -12.90], [14.90, -12.45], [14.40, -12.10], [13.95, -11.95], [13.40, -11.70], [12.90, -11.45], [12.42, -11.37],
  [12.40, -12.10], [12.50, -12.90], [12.64, -13.70], [12.66, -14.40], [12.68, -15.20], [12.45, -16.10], [12.35, -16.72],
  [12.60, -16.76], [13.06, -16.79], [13.15, -16.20], [13.25, -15.50], [13.35, -14.70], [13.42, -13.80], [13.60, -13.80],
  [13.55, -14.70], [13.50, -15.40], [13.58, -16.56], [13.90, -16.75], [14.15, -16.85], [14.42, -16.97], [14.70, -17.27],
  [14.74, -17.53], [14.90, -17.15], [15.40, -16.80], [16.05, -16.52],
];
export const GAMBIA_LABEL: [number, number] = [13.42, -15.6];
export function outlinePath() {
  return SENEGAL.map(([la, lo], i) => { const [x, y] = project(la, lo); return `${i ? "L" : "M"}${x},${y}`; }).join(" ") + " Z";
}
/** Position d'un établissement : ses coordonnées, sinon le chef-lieu de sa région décalé (pour ne pas superposer). */
export function positionOf(f: Facility, i: number): [number, number] | null {
  if (f.lat !== null && f.lng !== null) return project(Number(f.lat), Number(f.lng));
  const c = f.region ? REGION_CENTER[f.region] : null;
  if (!c) return null;
  const ang = (i * 137.5 * Math.PI) / 180, r = 0.06 + 0.02 * (i % 4);
  return project(c[0] + r * Math.sin(ang), c[1] + r * Math.cos(ang));
}
