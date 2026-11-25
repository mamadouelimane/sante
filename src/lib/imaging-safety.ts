// Lot 107 : référentiels de sécurité et de qualité en imagerie.

/** Questionnaire de sécurité IRM (inspiré du manuel ACR 2024 et des questionnaires des CHU). `hard` = élément à risque : avis du radiologue obligatoire. */
export const MRI_QUESTIONS: { key: string; label: string; hard?: boolean }[] = [
  { key: "stimulateur", label: "Stimulateur cardiaque (pacemaker) ou sondes abandonnées", hard: true },
  { key: "defibrillateur", label: "Défibrillateur implantable", hard: true },
  { key: "neurostimulateur", label: "Neurostimulateur, stimulateur cérébral ou médullaire", hard: true },
  { key: "implant_cochleaire", label: "Implant cochléaire ou auditif", hard: true },
  { key: "clip_anevrisme", label: "Clip d'anévrisme intracrânien", hard: true },
  { key: "valve_cardiaque", label: "Valve cardiaque ou anneau prothétique", hard: true },
  { key: "stent_recent", label: "Stent ou coil posé il y a moins de 6 semaines", hard: true },
  { key: "pompe", label: "Pompe implantable (insuline, morphine) ou capteur de glucose", hard: true },
  { key: "metal_oeil", label: "Éclat métallique dans l'œil (soudeur, meuleur, ferrailleur)", hard: true },
  { key: "eclats_metalliques", label: "Éclats de balle, d'obus ou fragments métalliques", hard: true },
  { key: "autre_implant", label: "Autre implant, prothèse, broche ou matériel d'ostéosynthèse", hard: true },
  { key: "chirurgie_recente", label: "Chirurgie dans les 6 dernières semaines" },
  { key: "grossesse", label: "Grossesse possible ou allaitement" },
  { key: "claustrophobie", label: "Claustrophobie" },
  { key: "tatouage_patch", label: "Tatouage récent, maquillage permanent ou patch médicamenteux" },
  { key: "insuffisance_renale", label: "Insuffisance rénale ou dialyse (si gadolinium)" },
  { key: "allergie_gado", label: "Réaction antérieure à un produit de contraste" },
];
export const MRI_RESULT: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  apte: { label: "Apte à l'IRM", tone: "ok" },
  a_valider: { label: "Avis du radiologue requis", tone: "warn" },
  apte_sous_conditions: { label: "Apte sous conditions", tone: "warn" },
  contre_indication: { label: "Contre-indication", tone: "danger" },
};

export const CONTRAST: Record<string, string> = { aucun: "Sans injection", iode: "Produit iodé", gadolinium: "Gadolinium", gadolinium_possible: "Gadolinium selon protocole" };

/** Systèmes RADS de l'ACR : catégorie → libellé et délai de suivi proposé (mois ; 0 = sans délai, biopsie ou avis). */
export type RadsCat = { code: string; label: string; months: number | null; action: string };
export const RADS: Record<string, { label: string; organ: string; cats: RadsCat[] }> = {
  "BI-RADS": { label: "BI-RADS (sein)", organ: "sein", cats: [
    { code: "0", label: "Incomplet : bilan complémentaire", months: 0, action: "Compléments d'imagerie" },
    { code: "1", label: "Négatif", months: 24, action: "Dépistage habituel" },
    { code: "2", label: "Bénin", months: 24, action: "Dépistage habituel" },
    { code: "3", label: "Probablement bénin", months: 6, action: "Contrôle à 6 mois" },
    { code: "4A", label: "Faible suspicion", months: 0, action: "Biopsie" },
    { code: "4B", label: "Suspicion intermédiaire", months: 0, action: "Biopsie" },
    { code: "4C", label: "Forte suspicion", months: 0, action: "Biopsie" },
    { code: "5", label: "Très évocateur de malignité", months: 0, action: "Biopsie et avis oncologique" },
    { code: "6", label: "Malignité prouvée", months: 0, action: "Prise en charge oncologique" } ] },
  "TI-RADS": { label: "TI-RADS ACR (thyroïde)", organ: "thyroïde", cats: [
    { code: "TR1", label: "Bénin", months: null, action: "Pas de suivi" },
    { code: "TR2", label: "Non suspect", months: null, action: "Pas de suivi" },
    { code: "TR3", label: "Peu suspect", months: 12, action: "Ponction si ≥ 2,5 cm, suivi si ≥ 1,5 cm" },
    { code: "TR4", label: "Modérément suspect", months: 12, action: "Ponction si ≥ 1,5 cm, suivi si ≥ 1 cm" },
    { code: "TR5", label: "Très suspect", months: 0, action: "Ponction si ≥ 1 cm, suivi annuel si ≥ 0,5 cm" } ] },
  "PI-RADS": { label: "PI-RADS v2.1 (prostate)", organ: "prostate", cats: [
    { code: "1", label: "Très faible", months: 12, action: "Surveillance du PSA" },
    { code: "2", label: "Faible", months: 12, action: "Surveillance du PSA" },
    { code: "3", label: "Intermédiaire", months: 6, action: "Discussion de biopsie (densité du PSA)" },
    { code: "4", label: "Élevé", months: 0, action: "Biopsie ciblée" },
    { code: "5", label: "Très élevé", months: 0, action: "Biopsie ciblée" } ] },
  "LI-RADS": { label: "LI-RADS (foie, patient à risque)", organ: "foie", cats: [
    { code: "LR-1", label: "Certainement bénin", months: 6, action: "Dépistage habituel à 6 mois" },
    { code: "LR-2", label: "Probablement bénin", months: 6, action: "Dépistage à 6 mois" },
    { code: "LR-3", label: "Probabilité intermédiaire", months: 3, action: "Contrôle à 3–6 mois" },
    { code: "LR-4", label: "Probablement CHC", months: 0, action: "RCP, imagerie à 3 mois ou biopsie" },
    { code: "LR-5", label: "Certainement CHC", months: 0, action: "RCP d'hépatologie" },
    { code: "LR-M", label: "Malignité non spécifique", months: 0, action: "Biopsie" } ] },
  "Lung-RADS": { label: "Lung-RADS v2022 (nodule pulmonaire)", organ: "poumon", cats: [
    { code: "1", label: "Négatif", months: 12, action: "Scanner faible dose à 12 mois" },
    { code: "2", label: "Bénin", months: 12, action: "Scanner faible dose à 12 mois" },
    { code: "3", label: "Probablement bénin", months: 6, action: "Scanner faible dose à 6 mois" },
    { code: "4A", label: "Suspect", months: 3, action: "Scanner à 3 mois ou TEP" },
    { code: "4B", label: "Très suspect", months: 0, action: "Scanner injecté, TEP ou biopsie" },
    { code: "4X", label: "Très suspect avec signes supplémentaires", months: 0, action: "RCP de pneumologie" } ] },
  "O-RADS": { label: "O-RADS US (annexes)", organ: "ovaire", cats: [
    { code: "1", label: "Normal", months: null, action: "Pas de suivi" },
    { code: "2", label: "Presque certainement bénin", months: 12, action: "Selon taille et ménopause" },
    { code: "3", label: "Faible risque", months: 6, action: "Échographie ou IRM de caractérisation" },
    { code: "4", label: "Risque intermédiaire", months: 0, action: "Avis gynécologique, IRM" },
    { code: "5", label: "Risque élevé", months: 0, action: "Avis de gynécologie oncologique" } ] },
};
export function radsCat(system: string | null | undefined, code: string | null | undefined) {
  return system ? RADS[system]?.cats.find((c) => c.code === code) : undefined;
}

/** Revue par les pairs RADPEER : b = écart cliniquement significatif. */
export const RADPEER: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  "1": { label: "1 · D'accord avec l'interprétation", tone: "ok" },
  "2a": { label: "2a · Écart, diagnostic difficile, sans conséquence", tone: "neutral" },
  "2b": { label: "2b · Écart, diagnostic difficile, conséquence possible", tone: "warn" },
  "3a": { label: "3a · Écart, diagnostic attendu, sans conséquence", tone: "warn" },
  "3b": { label: "3b · Écart, diagnostic attendu, conséquence possible", tone: "danger" },
  "4a": { label: "4a · Erreur manifeste, sans conséquence", tone: "warn" },
  "4b": { label: "4b · Erreur manifeste, conséquence possible", tone: "danger" },
};

export const FOLLOWUP_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  a_programmer: { label: "À programmer", tone: "warn" }, programme: { label: "Programmé", tone: "ok" },
  fait: { label: "Fait", tone: "ok" }, non_necessaire: { label: "Non nécessaire", tone: "neutral" },
};
