import type { Role } from "@/lib/types";

export const QUALITY_EDITORS: Role[] = ["admin", "qualite", "direction"];
export const PROCESS_KIND: Record<string, { label: string; hint: string }> = {
  pilotage: { label: "Processus de pilotage", hint: "Orientent et pilotent l'établissement" },
  realisation: { label: "Processus de réalisation", hint: "Du besoin du patient à sa prise en charge" },
  support: { label: "Processus support", hint: "Fournissent les ressources nécessaires" },
};
export const DOC_KIND: Record<string, string> = { politique: "Politique", procedure: "Procédure", mode_operatoire: "Mode opératoire", protocole: "Protocole", instruction: "Instruction", formulaire: "Formulaire" };
export const VERSION_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  brouillon: { label: "Brouillon", tone: "neutral" }, en_validation: { label: "En validation", tone: "warn" }, applicable: { label: "Applicable", tone: "ok" },
  archivee: { label: "Archivée", tone: "neutral" }, rejetee: { label: "Refusée, à reprendre", tone: "danger" },
};
export const RISK_STATUS: Record<string, string> = { a_traiter: "À traiter", maitrise: "Maîtrisé", accepte: "Accepté" };
/** Écart à la cible : ok, attention (à moins de 10 %), hors cible. */
export function indicatorState(value: number | null | undefined, target: number | null, better: string): "ok" | "warn" | "danger" | "neutral" {
  if (value === null || value === undefined || target === null) return "neutral";
  const good = better === "bas" ? value <= target : value >= target;
  if (good) return "ok";
  const gap = target === 0 ? Math.abs(value) : Math.abs(value - target) / Math.abs(target);
  return gap <= (target === 0 ? 1 : 0.1) ? "warn" : "danger";
}
export const fmt = (n: number | string | null | undefined) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 }));
