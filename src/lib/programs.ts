export const PROGRAM: Record<string, { label: string; short: string; categories: string[] }> = {
  tb: { label: "Tuberculose", short: "TB", categories: ["Nouveau cas pulmonaire bactériologiquement confirmé", "Nouveau cas pulmonaire cliniquement diagnostiqué", "Extrapulmonaire", "Rechute", "Reprise après interruption", "Échec", "TB résistante (RR/MR)"] },
  vih: { label: "VIH", short: "VIH", categories: ["Adulte", "Enfant", "Femme enceinte (PTME)", "Prophylaxie post-exposition"] },
  diabete: { label: "Diabète", short: "Diabète", categories: ["Type 1", "Type 2", "Gestationnel"] },
  hta: { label: "Hypertension artérielle", short: "HTA", categories: ["HTA grade 1", "HTA grade 2", "HTA grade 3", "HTA compliquée"] },
  drepanocytose: { label: "Drépanocytose", short: "Drépanocytose", categories: ["SS", "SC", "S-bêta thalassémie"] },
};
export const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  actif: { label: "Actif", tone: "info" }, gueri: { label: "Guéri", tone: "ok" }, termine: { label: "Traitement terminé", tone: "ok" }, echec: { label: "Échec", tone: "danger" },
  decede: { label: "Décédé", tone: "danger" }, perdu_de_vue: { label: "Perdu de vue", tone: "warn" }, transfere: { label: "Transféré", tone: "neutral" }, arret: { label: "Arrêt", tone: "neutral" },
};
/** Issues possibles selon le programme (cohortes OMS pour la tuberculose). */
export const OUTCOMES: Record<string, string[]> = {
  tb: ["gueri", "termine", "echec", "decede", "perdu_de_vue", "transfere"],
  vih: ["decede", "perdu_de_vue", "transfere", "arret"],
  diabete: ["decede", "perdu_de_vue", "transfere", "arret"],
  hta: ["decede", "perdu_de_vue", "transfere", "arret"],
  drepanocytose: ["decede", "perdu_de_vue", "transfere", "arret"],
};
