// Contrôle de la dose pédiatrique au poids. Partagé entre l'écran (alerte immédiate) et le serveur (contrôle définitif).
// La dose prescrite est lue dans le texte (« 250 mg », « 5 ml », « 1/2 comprimé »), convertie en mg grâce au dosage
// du produit (« 500 mg », « 125 mg/5 ml »), puis rapportée au poids récent de l'enfant.
import type { Alert } from "@/lib/drug-safety";

export const CHILD_MAX_MONTHS = 180; // moins de 15 ans
export const WEIGHT_MAX_AGE_DAYS = 30;
export type DoseRule = {
  dci_key: string; label: string; route_group: "orale" | "parenterale" | "toutes"; kind: "mg_kg" | "paliers";
  min_mg_kg_dose: number | null; max_mg_kg_dose: number | null; max_mg_kg_day: number | null; max_mg_dose: number | null; max_mg_day: number | null;
  min_age_months: number | null; bands: { min_kg: number; max_kg: number; units: number }[] | null; note: string | null; clinic_id: string | null;
};
export type Child = { ageMonths: number | null; weightKg: number | null; weightDate: string | null };
export type DoseLine = { drugId: string; dci: string; strength: string | null; form?: string; dose: string; frequency: string; route: string };
export type DoseInfo = { drugId: string; text: string };

export const dciKey = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");
const num = (s: string) => {
  const t = s.replace(",", ".").trim();
  const f = t.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (f) return Number(f[1]) / Number(f[2]);
  if (t === "½" || t === "demi") return 0.5;
  return Number(t);
};
const toMg = (v: number, unit: string) => (/^(g|gr|gramme)/i.test(unit) ? v * 1000 : /^(µg|ug|mcg|microgramme)/i.test(unit) ? v / 1000 : v);

/** mg contenus dans une unité de prise (comprimé, ampoule…) et, pour les liquides, mg par ml. */
export function parseStrength(strength: string | null): { mgPerUnit: number | null; mgPerMl: number | null } {
  if (!strength) return { mgPerUnit: null, mgPerMl: null };
  const s = strength.toLowerCase().replace(/\s+/g, " ");
  const liquid = s.match(/([\d.,]+)\s*(mg|g|µg|mcg)\s*\/\s*([\d.,]*)\s*ml/);
  if (liquid) { const mg = toMg(num(liquid[1]), liquid[2]); const ml = liquid[3] ? num(liquid[3]) : 1; return { mgPerUnit: null, mgPerMl: ml > 0 ? mg / ml : null }; }
  if (/\d\s*\/\s*\d/.test(s)) return { mgPerUnit: null, mgPerMl: null }; // association (20/120 mg) : contrôle par paliers
  const solid = s.match(/^([\d.,]+)\s*(mg|g|µg|mcg)\b/);
  if (solid) return { mgPerUnit: toMg(num(solid[1]), solid[2]), mgPerMl: null };
  return { mgPerUnit: null, mgPerMl: null };
}

/** Dose par prise : en mg si possible, sinon en nombre d'unités (comprimés, ampoules…). */
export function parseDose(dose: string, strength: string | null): { mg: number | null; units: number | null } {
  const d = dose.toLowerCase().replace(/\s+/g, " ").trim();
  const m = d.match(/^([\d.,]+(?:\s*\/\s*\d+)?|½|demi)\s*(mg|g|gr|µg|mcg|ml|cp|comprim\w*|g[ée]lule\w*|sachet\w*|ampoule\w*|flacon\w*|capsule\w*|suppositoire\w*|unit\w*|plaquette\w*|cuill\w*)?/);
  if (!m) return { mg: null, units: null };
  const v = num(m[1]); const u = m[2] ?? "";
  if (!(v > 0)) return { mg: null, units: null };
  if (/^(mg|g|gr|µg|mcg)$/.test(u)) return { mg: toMg(v, u), units: null };
  const st = parseStrength(strength);
  if (u === "ml") return { mg: st.mgPerMl ? v * st.mgPerMl : null, units: null };
  if (/^cuill/.test(u)) return { mg: st.mgPerMl ? v * 5 * st.mgPerMl : null, units: null }; // cuillère-mesure de 5 ml
  return { mg: st.mgPerUnit ? v * st.mgPerUnit : null, units: v };
}

/** Nombre de prises par jour ; null si « à la demande ». */
export function dosesPerDay(freq: string): number | null {
  const f = freq.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/unique|une seule fois/.test(f)) return 1;
  if (/si (douleur|fievre|besoin)|a la demande/.test(f)) return null;
  const every = f.match(/toutes? les\s+(\d+)\s*h/);
  if (every) return Math.max(1, Math.round(24 / Number(every[1])));
  const times = f.match(/(\d+)\s*(fois|x|prises?)/) ?? f.match(/x\s*(\d+)/);
  if (times) return Number(times[1]);
  if (/matin.*soir|soir.*matin|2 prises/.test(f)) return 2;
  if (/matin|soir|par jour|\/ ?j/.test(f)) return 1;
  return null;
}

function ruleFor(rules: DoseRule[], dci: string, route: string) {
  const key = dciKey(dci);
  const grp = /veine|muscul|cutan|perfus/.test(route) && !/^cutan/.test(route) ? "parenterale" : "orale";
  const cand = rules.filter((r) => r.dci_key === key && (r.route_group === "toutes" || r.route_group === grp));
  // la règle de l'établissement l'emporte ; la plus précise (voie) l'emporte sur « toutes »
  return cand.sort((a, b) => Number(!!b.clinic_id) - Number(!!a.clinic_id) || Number(b.route_group !== "toutes") - Number(a.route_group !== "toutes"))[0] ?? null;
}
const f1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString("fr-FR");

export function checkPediatricDoses(child: Child, lines: DoseLine[], rules: DoseRule[]): { alerts: Alert[]; infos: DoseInfo[] } {
  const alerts: Alert[] = [], infos: DoseInfo[] = [];
  if (child.ageMonths === null || child.ageMonths >= CHILD_MAX_MONTHS) return { alerts, infos };
  const w = child.weightKg;
  for (const l of lines) {
    const r = ruleFor(rules, l.dci, l.route);
    if (!r || (r as { active?: boolean }).active === false) continue;
    if (!w) { alerts.push({ level: "warn", drugId: l.drugId, text: `Enfant : poids récent (moins de ${WEIGHT_MAX_AGE_DAYS} jours) requis pour vérifier la dose de ${r.label}. Pesez l'enfant et saisissez ses constantes.` }); continue; }
    if (r.min_age_months !== null && child.ageMonths < r.min_age_months) alerts.push({ level: "danger", drugId: l.drugId, text: `${r.label} : déconseillé avant ${r.min_age_months} mois.` });
    if (child.ageMonths < 1) alerts.push({ level: "warn", drugId: l.drugId, text: `Nouveau-né : vérifiez la posologie néonatale de ${r.label}.` });
    const d = parseDose(l.dose, l.strength);
    const perDay = dosesPerDay(l.frequency);
    if (r.kind === "paliers" && r.bands) {
      const band = r.bands.find((b) => w >= b.min_kg && w < b.max_kg);
      if (!band) { alerts.push({ level: "danger", drugId: l.drugId, text: `${r.label} : pas de posologie validée pour ${f1(w)} kg.` }); continue; }
      infos.push({ drugId: l.drugId, text: `Pour ${f1(w)} kg : ${band.units} comprimé(s) par prise${r.note ? ` — ${r.note}` : ""}` });
      if (d.units !== null && Math.abs(d.units - band.units) > 0.01)
        alerts.push({ level: d.units > band.units ? "danger" : "warn", drugId: l.drugId, text: `${r.label} : ${f1(d.units)} comprimé(s) par prise prescrit(s), ${band.units} attendu(s) pour ${f1(w)} kg.` });
      continue;
    }
    const lo = r.min_mg_kg_dose! * w, hi = Math.min(r.max_mg_kg_dose! * w, r.max_mg_dose ?? Infinity);
    infos.push({ drugId: l.drugId, text: `Pour ${f1(w)} kg : ${f1(lo)} à ${f1(hi)} mg par prise${r.max_mg_kg_day ? `, ${f1(Math.min(r.max_mg_kg_day * w, r.max_mg_day ?? Infinity))} mg par jour au plus` : ""}${r.note ? ` — ${r.note}` : ""}` });
    if (d.mg === null) { alerts.push({ level: "warn", drugId: l.drugId, text: `${r.label} : dose « ${l.dose} » non convertible en mg ; précisez-la en mg pour un contrôle au poids.` }); continue; }
    const perKg = d.mg / w;
    if (d.mg > hi * 1.1) alerts.push({ level: "danger", drugId: l.drugId, text: `Surdosage possible : ${r.label} ${f1(d.mg)} mg par prise = ${f1(perKg)} mg/kg (au plus ${f1(hi)} mg pour ${f1(w)} kg).` });
    else if (d.mg < lo * 0.8) alerts.push({ level: "warn", drugId: l.drugId, text: `Sous-dosage possible : ${r.label} ${f1(d.mg)} mg par prise = ${f1(perKg)} mg/kg (au moins ${f1(lo)} mg pour ${f1(w)} kg).` });
    if (perDay && r.max_mg_kg_day) {
      const day = d.mg * perDay, maxDay = Math.min(r.max_mg_kg_day * w, r.max_mg_day ?? Infinity);
      if (day > maxDay * 1.1 && d.mg <= hi * 1.1) alerts.push({ level: "danger", drugId: l.drugId, text: `Dose journalière trop élevée : ${r.label} ${f1(day)} mg par jour (${perDay} prises), au plus ${f1(maxDay)} mg pour ${f1(w)} kg.` });
    }
  }
  return { alerts, infos };
}

/** Âge en mois et dernier poids récent, à partir de la date de naissance et des constantes. */
export function childContext(birthDate: string | null, vitals: { weight: number | null; taken_at: string }[] | null): Child {
  const ageMonths = birthDate ? Math.floor((Date.now() - new Date(birthDate).getTime()) / (30.4375 * 864e5)) : null;
  const v = (vitals ?? []).find((x) => x.weight && Date.now() - new Date(x.taken_at).getTime() <= WEIGHT_MAX_AGE_DAYS * 864e5);
  return { ageMonths, weightKg: v?.weight ? Number(v.weight) : null, weightDate: v?.taken_at ?? null };
}
