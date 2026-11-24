// Cancérologie, santé mentale, rééducation : libellés et questionnaires validés.
export const CANCER_STATUS: Record<string, [string, "neutral" | "info" | "ok" | "warn" | "danger"]> = {
  bilan: ["Bilan", "neutral"], traitement: ["En traitement", "info"], remission: ["Rémission", "ok"], recidive: ["Récidive", "danger"], palliatif: ["Soins palliatifs", "warn"], decede: ["Décédé", "neutral"], perdu_de_vue: ["Perdu de vue", "warn"],
};
export const BASIS: Record<string, string> = { histologie: "Histologie", cytologie: "Cytologie", imagerie: "Imagerie", clinique: "Clinique seule", marqueurs: "Marqueurs tumoraux" };
export const MODALITIES = ["Chirurgie", "Chimiothérapie", "Radiothérapie", "Hormonothérapie", "Soins palliatifs", "Surveillance"];
export const CYCLE_STATUS: Record<string, [string, "neutral" | "info" | "ok" | "warn" | "danger"]> = {
  prescrit: ["Prescrit", "info"], valide_pharmacie: ["Validé pharmacie", "warn"], administre: ["Administré", "ok"], reporte: ["Reporté", "danger"], annule: ["Annulé", "neutral"],
};
/** Surface corporelle (formule de Mosteller), en m². */
export const bsa = (kg: number, cm: number) => Math.round(Math.sqrt((kg * cm) / 3600) * 100) / 100;

export const PHQ9 = [
  "Peu d'intérêt ou de plaisir à faire les choses", "Se sentir triste, déprimé(e) ou désespéré(e)", "Difficultés à s'endormir ou à rester endormi(e), ou trop dormir",
  "Se sentir fatigué(e) ou manquer d'énergie", "Peu d'appétit ou manger trop", "Mauvaise opinion de soi-même, sentiment d'échec",
  "Difficultés à se concentrer", "Bouger ou parler lentement, ou au contraire être agité(e)", "Penser qu'il vaudrait mieux mourir ou envisager de se faire du mal",
];
export const GAD7 = [
  "Se sentir nerveux(se), anxieux(se) ou à bout", "Être incapable d'arrêter de s'inquiéter", "S'inquiéter trop à propos de différentes choses",
  "Avoir du mal à se détendre", "Être si agité(e) qu'il est difficile de tenir en place", "Devenir facilement contrarié(e) ou irritable", "Avoir peur que quelque chose d'épouvantable arrive",
];
export const FREQ = ["Jamais", "Plusieurs jours", "Plus de la moitié des jours", "Presque tous les jours"];
export const SEVERITY: Record<string, string> = { minimale: "Minimale", legere: "Légère", moderee: "Modérée", moderement_severe: "Modérément sévère", severe: "Sévère" };
export const MH_CONDITION: Record<string, string> = { depression: "Dépression", anxiete: "Trouble anxieux", psychose: "Trouble psychotique", bipolaire: "Trouble bipolaire", epilepsie: "Épilepsie", addiction: "Addiction", demence: "Démence", autre: "Autre" };

export const BARTHEL: [string, string, number[]][] = [
  ["alimentation", "Alimentation", [0, 5, 10]], ["bain", "Bain, douche", [0, 5]], ["toilette", "Toilette personnelle", [0, 5]], ["habillage", "Habillage", [0, 5, 10]],
  ["selles", "Contrôle des selles", [0, 5, 10]], ["urines", "Contrôle des urines", [0, 5, 10]], ["wc", "Utilisation des toilettes", [0, 5, 10]],
  ["transferts", "Transferts lit-fauteuil", [0, 5, 10, 15]], ["deplacements", "Déplacements", [0, 5, 10, 15]], ["escaliers", "Escaliers", [0, 5, 10]],
];
export const barthelLevel = (s: number) => (s >= 100 ? "Indépendant" : s >= 91 ? "Dépendance légère" : s >= 61 ? "Dépendance modérée" : s >= 21 ? "Dépendance sévère" : "Dépendance totale");
export const IMPAIRMENT: Record<string, string> = { moteur: "Moteur", neurologique: "Neurologique (AVC, traumatisme…)", amputation: "Amputation", visuel: "Visuel", auditif: "Auditif", developpement: "Retard de développement (enfant)", autre: "Autre" };
export const DEVICES = ["Fauteuil roulant", "Béquilles", "Canne", "Déambulateur", "Prothèse de membre", "Orthèse", "Appareil auditif", "Lunettes", "Coussin anti-escarres"];
