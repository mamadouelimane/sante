export const ICD_CHAPTERS: Record<string, string> = {
  I: "Maladies infectieuses et parasitaires", II: "Tumeurs", III: "Sang et immunité", IV: "Endocrinologie et nutrition",
  V: "Troubles mentaux", VI: "Système nerveux", VII: "Œil", VIII: "Oreille", IX: "Appareil circulatoire",
  X: "Appareil respiratoire", XI: "Appareil digestif", XII: "Peau", XIII: "Ostéo-articulaire", XIV: "Génito-urinaire",
  XV: "Grossesse et accouchement", XVI: "Période périnatale", XVII: "Malformations", XVIII: "Symptômes",
  XIX: "Traumatismes et intoxications", XX: "Causes externes", XXI: "Recours aux services de santé", XXII: "Codes d'urgence",
};
export type Icd = { code: string; label: string; chapter: string; notifiable: boolean };
export type Diagnosis = { id: string; code: string; label: string; rank: string; certainty: string; chronic: boolean; status: string; onset_date: string; note: string | null; notifiable?: boolean };

/** « B50.9 — Paludisme… » ou « b50.9 » → « B50.9 » */
export function parseIcd(v: FormDataEntryValue | null) {
  const s = String(v ?? "").trim();
  const m = s.match(/^([A-Za-z]\d{2}(?:\.\d{1,2})?)/);
  return m ? m[1].toUpperCase() : null;
}
