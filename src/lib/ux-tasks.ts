/**
 * Tâches clés chronométrées pendant le travail réel (proposition de refonte, « mesurer, puis généraliser »).
 * Une tâche démarre quand l'agent ouvre son écran de départ et s'arrête quand l'application confirme le résultat
 * (adresse de retour avec ?ok=…). Mesure anonyme : temps, nombre de clics, style et densité d'affichage, rôle.
 */
export type UxTask = "accueil" | "prescription" | "labo_validation" | "encaissement";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export const UX_TASKS: { key: UxTask; label: string; start: RegExp; end: RegExp; targetMs: number; targetClicks?: number }[] = [
  { key: "accueil", label: "Enregistrer un patient connu à l'accueil", start: /^\/opd$/, end: /^\/opd\?(.*&)?ok=ajoute/, targetMs: 30_000, targetClicks: 3 },
  { key: "prescription", label: "Prescrire un traitement courant", start: /^\/prescriptions\/nouvelle(\?|$)/, end: new RegExp(`^/prescriptions/${UUID}\\?(.*&)?ok=cree`), targetMs: 45_000, targetClicks: 4 },
  { key: "labo_validation", label: "Valider un résultat au laboratoire", start: new RegExp(`^/labo/${UUID}$`), end: new RegExp(`^/labo/${UUID}\\?(.*&)?ok=(valide|auto)`), targetMs: 10_000 },
  { key: "encaissement", label: "Encaisser une facture", start: new RegExp(`^/factures/${UUID}$`), end: new RegExp(`^/factures/${UUID}\\?(.*&)?ok=paiement`), targetMs: 40_000 },
];

export const UX_TASK = new Map(UX_TASKS.map((t) => [t.key, t]));

/** Une tâche commencée il y a plus de 30 minutes est abandonnée, pas mesurée. */
export const UX_TASK_MAX_MS = 30 * 60_000;

/** Questionnaire SUS (System Usability Scale), formulation française usuelle ; réponses de 1 (pas du tout d'accord) à 5 (tout à fait d'accord). */
export const SUS_QUESTIONS = [
  "Je pense que j'aimerais utiliser Gravity Santé fréquemment.",
  "J'ai trouvé l'application inutilement complexe.",
  "J'ai trouvé l'application facile à utiliser.",
  "Je pense que j'aurais besoin de l'aide d'un technicien pour pouvoir l'utiliser.",
  "J'ai trouvé que les différentes fonctions de l'application étaient bien intégrées.",
  "J'ai trouvé qu'il y avait trop d'incohérences dans l'application.",
  "J'imagine que la plupart des gens apprendraient très rapidement à utiliser l'application.",
  "J'ai trouvé l'application très lourde à utiliser.",
  "Je me suis senti(e) très en confiance en utilisant l'application.",
  "J'ai dû apprendre beaucoup de choses avant de pouvoir utiliser l'application.",
];

export function susScore(a: number[]) {
  return a.reduce((s, x, i) => s + (i % 2 === 0 ? x - 1 : 5 - x), 0) * 2.5;
}
