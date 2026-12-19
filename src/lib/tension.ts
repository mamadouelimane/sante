export type TensionSettings = { enabled: boolean; vigilance_pct: number | null; tension_pct: number | null; crisis_pct: number | null; waiting_tension: number | null };
export const LEVELS: Record<string, [string, "ok" | "info" | "warn" | "danger"]> = { normal: ["Normal", "ok"], vigilance: ["Vigilance", "info"], tension: ["Tension", "warn"], crise: ["Crise", "danger"] };
export const MEASURES = ["Sorties anticipées", "Déprogrammation des admissions non urgentes", "Ouverture de lits supplémentaires", "Rappel de personnel", "Transferts vers d'autres établissements", "Salon de sortie ouvert", "Information de l'autorité sanitaire"];
/** Niveau calculé à partir des seuils de l'établissement ; null tant que les seuils ne sont pas saisis. */
export function tensionLevel(s: TensionSettings | null, occupancyPct: number, waiting: number) {
  if (!s?.enabled || s.vigilance_pct == null || s.tension_pct == null || s.crisis_pct == null) return null;
  let l = occupancyPct >= s.crisis_pct ? "crise" : occupancyPct >= s.tension_pct ? "tension" : occupancyPct >= s.vigilance_pct ? "vigilance" : "normal";
  if (s.waiting_tension != null && waiting >= s.waiting_tension && (l === "normal" || l === "vigilance")) l = "tension";
  return l;
}
export const TRANSFER_STATUS: Record<string, [string, "neutral" | "info" | "ok" | "danger" | "warn"]> = { recherche: ["Recherche de place", "warn"], accepte: ["Accepté", "info"], refuse: ["Refusé", "danger"], parti: ["Parti", "info"], recu: ["Réception confirmée", "ok"], annule: ["Annulé", "neutral"] };
export const TRANSPORT: Record<string, string> = { ambulance: "Ambulance de l'hôpital", samu: "SAMU", famille: "Véhicule de la famille", autre: "Autre" };
