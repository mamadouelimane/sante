// Sécurité des soins : évaluations standardisées (Braden, Morse, MUST, Padua), PEWS de Brighton, bilan entrées-sorties,
// dispositifs invasifs, appels SBAR et charge en soins.

export type Scale = { key: string; label: string; help: string; items: { key: string; label: string; options: [number, string][] }[];
  level: Record<string, string> };

export const SCALES: Record<string, Scale> = {
  braden: { key: "braden", label: "Escarres (Braden)", help: "6 à 23 ; ≤ 12 risque élevé, 13-14 modéré, 15-18 faible", level: { eleve: "Risque élevé", modere: "Risque modéré", faible: "Risque faible", aucun: "Pas de risque" },
    items: [
      { key: "sensory", label: "Perception sensorielle", options: [[1, "Complètement limitée"], [2, "Très limitée"], [3, "Légèrement limitée"], [4, "Aucune atteinte"]] },
      { key: "moisture", label: "Humidité", options: [[1, "Constamment humide"], [2, "Très humide"], [3, "Occasionnellement humide"], [4, "Rarement humide"]] },
      { key: "activity", label: "Activité", options: [[1, "Alité"], [2, "Au fauteuil"], [3, "Marche occasionnelle"], [4, "Marche fréquente"]] },
      { key: "mobility", label: "Mobilité", options: [[1, "Complètement immobile"], [2, "Très limitée"], [3, "Légèrement limitée"], [4, "Aucune limitation"]] },
      { key: "nutrition", label: "Nutrition", options: [[1, "Très pauvre"], [2, "Probablement inadéquate"], [3, "Adéquate"], [4, "Excellente"]] },
      { key: "friction", label: "Friction et cisaillement", options: [[1, "Problème"], [2, "Problème potentiel"], [3, "Pas de problème apparent"]] },
    ] },
  morse: { key: "morse", label: "Chutes (Morse)", help: "0 à 125 ; ≥ 45 risque élevé, 25-44 modéré", level: { eleve: "Risque élevé", modere: "Risque modéré", faible: "Risque faible", aucun: "—" },
    items: [
      { key: "history", label: "Antécédent de chute (3 mois)", options: [[0, "Non"], [25, "Oui"]] },
      { key: "secondary", label: "Plus d'un diagnostic", options: [[0, "Non"], [15, "Oui"]] },
      { key: "aid", label: "Aide à la marche", options: [[0, "Aucune, alité, aide d'un soignant"], [15, "Canne, béquilles, déambulateur"], [30, "S'appuie sur le mobilier"]] },
      { key: "iv", label: "Perfusion ou cathéter hépariné", options: [[0, "Non"], [20, "Oui"]] },
      { key: "gait", label: "Démarche", options: [[0, "Normale, alité, immobile"], [10, "Faible"], [20, "Altérée"]] },
      { key: "mental", label: "État mental", options: [[0, "Conscient de ses capacités"], [15, "Surestime ou oublie ses limites"]] },
    ] },
  must: { key: "must", label: "Dénutrition (MUST)", help: "0 faible, 1 moyen, ≥ 2 élevé", level: { eleve: "Risque élevé", modere: "Risque moyen", faible: "Risque faible", aucun: "—" },
    items: [
      { key: "bmi", label: "IMC (kg/m²)", options: [[0, "> 20"], [1, "18,5 à 20"], [2, "< 18,5"]] },
      { key: "loss", label: "Perte de poids involontaire (3-6 mois)", options: [[0, "< 5 %"], [1, "5 à 10 %"], [2, "> 10 %"]] },
      { key: "acute", label: "Maladie aiguë sans apport depuis plus de 5 jours", options: [[0, "Non"], [2, "Oui"]] },
    ] },
  padua: { key: "padua", label: "Thrombose (Padua)", help: "≥ 4 : risque élevé, prophylaxie à envisager", level: { eleve: "Risque élevé", modere: "—", faible: "Risque faible", aucun: "—" },
    items: [
      { key: "cancer", label: "Cancer actif", options: [[0, "Non"], [3, "Oui"]] },
      { key: "vte", label: "Antécédent de thrombose", options: [[0, "Non"], [3, "Oui"]] },
      { key: "mobility", label: "Mobilité réduite (≥ 3 jours)", options: [[0, "Non"], [3, "Oui"]] },
      { key: "thrombophilia", label: "Thrombophilie connue", options: [[0, "Non"], [3, "Oui"]] },
      { key: "trauma", label: "Traumatisme ou chirurgie récente (< 1 mois)", options: [[0, "Non"], [2, "Oui"]] },
      { key: "age", label: "Âge ≥ 70 ans", options: [[0, "Non"], [1, "Oui"]] },
      { key: "heart", label: "Insuffisance cardiaque ou respiratoire", options: [[0, "Non"], [1, "Oui"]] },
      { key: "mi", label: "Infarctus ou AVC ischémique", options: [[0, "Non"], [1, "Oui"]] },
      { key: "infection", label: "Infection aiguë ou maladie rhumatologique", options: [[0, "Non"], [1, "Oui"]] },
      { key: "obesity", label: "Obésité (IMC ≥ 30)", options: [[0, "Non"], [1, "Oui"]] },
      { key: "hormones", label: "Traitement hormonal", options: [[0, "Non"], [1, "Oui"]] },
    ] },
};
export const LEVEL_TONE: Record<string, "danger" | "warn" | "ok" | "neutral"> = { eleve: "danger", modere: "warn", faible: "ok", aucun: "ok" };

/** PEWS de Brighton : comportement, cardiovasculaire, respiratoire (0-3), +2 nébulisations, +2 vomissements post-opératoires. */
export const PEWS: { key: string; label: string; options: string[] }[] = [
  { key: "pews_behaviour", label: "Comportement", options: ["Joue, adapté", "Endormi", "Irritable", "Léthargique, confus, réponse à la douleur réduite"] },
  { key: "pews_cardio", label: "Cardiovasculaire", options: ["Rose, TRC 1-2 s", "Pâle, TRC 3 s", "Gris, TRC 4 s, tachycardie +20", "Gris marbré, TRC ≥ 5 s, tachycardie +30 ou bradycardie"] },
  { key: "pews_resp", label: "Respiratoire", options: ["Normale", "FR +10, muscles accessoires, FiO₂ 30 %", "FR +20, tirage, FiO₂ 40 %", "FR -5 sous la normale, geignement, FiO₂ 50 %"] },
];

export const ALERT_SOURCE: Record<string, string> = { news2: "NEWS2", pews: "PEWS", meows: "MEOWS" };
export const ALERT_OUTCOME: Record<string, string> = { surveillance: "Surveillance renforcée", traitement: "Traitement adapté", transfert_rea: "Transfert en réanimation", equipe_urgence: "Équipe d'urgence appelée", limitation: "Limitation des soins décidée", autre: "Autre" };

export const FLUID_KIND: Record<string, { label: string; dir: "entree" | "sortie" }> = {
  perfusion: { label: "Perfusion", dir: "entree" }, boisson: { label: "Boisson", dir: "entree" }, alimentation: { label: "Alimentation entérale", dir: "entree" }, transfusion: { label: "Transfusion", dir: "entree" },
  diurese: { label: "Diurèse", dir: "sortie" }, drain: { label: "Drain", dir: "sortie" }, vomissement: { label: "Vomissement", dir: "sortie" }, selles: { label: "Selles liquides", dir: "sortie" }, aspiration: { label: "Aspiration", dir: "sortie" }, autre: { label: "Autre", dir: "sortie" },
};

/** Dispositifs invasifs : durée au-delà de laquelle le maintien doit être justifié (jours). */
export const DEVICE: Record<string, { label: string; maxDays: number | null }> = {
  kt_peripherique: { label: "Cathéter veineux périphérique", maxDays: 4 }, cvc: { label: "Cathéter veineux central", maxDays: null },
  sonde_urinaire: { label: "Sonde urinaire", maxDays: 7 }, sonde_gastrique: { label: "Sonde gastrique", maxDays: 30 }, drain: { label: "Drain", maxDays: null },
  sonde_intubation: { label: "Sonde d'intubation", maxDays: null }, autre: { label: "Autre", maxDays: null },
};

/** Classification des patients en 4 niveaux de soins ; heures de soins infirmiers requises par 24 h. */
export const ACUITY: { key: "autonomy" | "monitoring" | "treatments" | "psycho"; label: string; options: string[] }[] = [
  { key: "autonomy", label: "Autonomie", options: ["Autonome", "Aide partielle", "Aide totale pour certains actes", "Dépendance totale"] },
  { key: "monitoring", label: "Surveillance", options: ["Toutes les 8-12 h", "Toutes les 4 h", "Toutes les heures", "Continue"] },
  { key: "treatments", label: "Soins techniques", options: ["Simples", "Perfusion, pansement simple", "Plusieurs perfusions, pansements complexes", "Soins lourds continus"] },
  { key: "psycho", label: "Soutien et éducation", options: ["Habituel", "Information, éducation", "Anxiété importante", "Agitation, confusion, fin de vie"] },
];
export const ACUITY_HOURS: Record<number, number> = { 1: 2.5, 2: 4, 3: 6, 4: 10 };
export const ACUITY_LABEL: Record<number, string> = { 1: "Soins minimaux", 2: "Soins modérés", 3: "Soins intensifs", 4: "Soins critiques" };
export const SBAR_URGENCY: Record<string, { label: string; tone: "neutral" | "warn" | "danger" }> = { normale: { label: "Normale", tone: "neutral" }, urgente: { label: "Urgente", tone: "warn" }, immediate: { label: "Immédiate", tone: "danger" } };
