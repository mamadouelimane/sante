/** Marchés publics : libellés et procédure exigée par les seuils de l'établissement.
 *  Les seuils par défaut sont indicatifs : la cellule de passation les règle selon le Code des marchés publics en vigueur. */
export const NATURES: Record<string, string> = { fournitures: "Fournitures", travaux: "Travaux", services: "Services courants", prestations_intellectuelles: "Prestations intellectuelles" };
export const PROCEDURES: Record<string, string> = { cotation: "Demande de cotation", drp: "Demande de renseignements et de prix (DRP)", appel_offres: "Appel d'offres ouvert", entente_directe: "Entente directe" };
export const TENDER_STATUS: Record<string, [string, "neutral" | "info" | "warn" | "ok" | "danger"]> = {
  planifie: ["Planifié", "neutral"], lance: ["Consultation en cours", "info"], ouverture: ["Plis ouverts", "warn"], attribue: ["Attribué", "ok"],
  contrat: ["Contrat signé", "ok"], execute: ["Exécuté", "ok"], infructueux: ["Infructueux", "danger"], annule: ["Annulé", "danger"],
};
export type Thresholds = { threshold_quote: number; threshold_drp: number; min_quotes: number };
export const DEFAULT_THRESHOLDS: Thresholds = { threshold_quote: 5_000_000, threshold_drp: 25_000_000, min_quotes: 3 };
export function requiredProcedure(amount: number, t: Thresholds = DEFAULT_THRESHOLDS) {
  return amount < t.threshold_quote ? "cotation" : amount < t.threshold_drp ? "drp" : "appel_offres";
}
export const PRESENCE: Record<string, string> = { present: "Présent", absent: "Absent", deplace: "Déplacé" };
