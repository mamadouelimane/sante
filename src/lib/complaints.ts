import type { Role } from "@/lib/types";

export const COMPLAINT_WRITE: Role[] = ["admin", "qualite", "accueil", "direction", "communication", "secretariat"];
export const COMPLAINT_CATEGORY: Record<string, string> = {
  accueil: "Accueil", attente: "Temps d'attente", soins: "Qualité des soins", facturation: "Facturation et paiement", hygiene: "Hygiène et propreté",
  comportement: "Comportement d'un agent", confidentialite: "Confidentialité", restauration: "Restauration", autre: "Autre",
};
export const COMPLAINT_CHANNEL: Record<string, string> = { guichet: "Au guichet", telephone: "Téléphone", whatsapp: "WhatsApp", courrier: "Courrier", email: "E-mail", portail: "Espace patient", registre: "Registre des plaintes" };
export const COMPLAINT_SEVERITY: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  mineure: { label: "Mineure", tone: "neutral" }, majeure: { label: "Majeure", tone: "warn" }, grave: { label: "Grave", tone: "danger" },
};
export const COMPLAINT_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  recue: { label: "Reçue", tone: "info" }, en_cours: { label: "En traitement", tone: "warn" }, repondue: { label: "Répondue", tone: "ok" }, close: { label: "Close", tone: "neutral" },
};
export const RELATION: Record<string, string> = { patient: "Le patient", famille: "Un proche", accompagnant: "Un accompagnant", autre: "Autre" };

export const PLAN_STATE: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  payee: { label: "Réglée", tone: "ok" }, a_venir: { label: "À venir", tone: "info" }, en_retard: { label: "En retard", tone: "danger" }, solde: { label: "Soldée", tone: "ok" }, annule: { label: "Annulé", tone: "neutral" },
};
export type PlanRow = { id: string; seq: number; due_date: string; amount: number; covered: number; state: string };
