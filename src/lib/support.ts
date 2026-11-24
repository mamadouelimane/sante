export const CATEGORY: Record<string, string> = { panne: "Panne ou lenteur", erreur: "Message d'erreur", acces: "Connexion ou droits", donnees: "Données à corriger", formation: "Question d'utilisation", demande: "Demande d'évolution", securite: "Sécurité ou confidentialité" };
export const PRIORITY: Record<string, { label: string; tone: "danger" | "warn" | "neutral" | "ok"; sla: string }> = {
  critique: { label: "Critique", tone: "danger", sla: "prise en charge 1 h · résolution 4 h" },
  haute: { label: "Haute", tone: "warn", sla: "prise en charge 4 h · résolution 24 h" },
  normale: { label: "Normale", tone: "neutral", sla: "prise en charge 8 h · résolution 3 jours" },
  basse: { label: "Basse", tone: "ok", sla: "prise en charge 24 h · résolution 7 jours" },
};
export const STATUS: Record<string, string> = { ouvert: "Ouverte", pris_en_charge: "Prise en charge", attente_client: "En attente de votre réponse", resolu: "Résolue", clos: "Close" };
export type Ticket = { id: string; number: string; created_at: string; category: string; priority: string; subject: string; description: string; page_url: string | null; status: string;
  first_response_at: string | null; resolved_at: string | null; due_response_at: string | null; due_resolution_at: string; satisfaction: number | null; clinic_id: string };
export function late(t: Ticket) {
  if (["resolu", "clos"].includes(t.status)) return t.resolved_at && t.resolved_at > t.due_resolution_at ? "résolue en retard" : null;
  if (!t.first_response_at && t.due_response_at && new Date(t.due_response_at) < new Date()) return "prise en charge en retard";
  return new Date(t.due_resolution_at) < new Date() ? "résolution en retard" : null;
}
