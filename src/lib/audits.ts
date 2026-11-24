export type AuditItem = { key: string; text: string; critical?: boolean };
export type Template = { id: string; code: string; title: string; theme: string; kind: "liste" | "hygiene_mains"; sample_label: string; items: AuditItem[]; target: number; source: string | null };
export const AUDIT_STATUS: Record<string, { label: string; tone: "neutral" | "primary" | "ok" | "danger" }> = {
  planifie: { label: "Planifié", tone: "neutral" }, en_cours: { label: "En cours", tone: "primary" }, clos: { label: "Clos", tone: "ok" }, annule: { label: "Annulé", tone: "danger" },
};
export const MOMENTS: Record<number, string> = { 1: "Avant le contact patient", 2: "Avant le geste aseptique", 3: "Après un risque d'exposition à un liquide biologique", 4: "Après le contact patient", 5: "Après le contact avec l'environnement du patient" };
export const PROFESSIONS: Record<string, string> = { medecin: "Médecin", infirmier: "Infirmier", sage_femme: "Sage-femme", aide_soignant: "Aide-soignant", etudiant: "Étudiant", autre: "Autre" };
export const HH_ACTION: Record<string, string> = { friction: "Friction hydroalcoolique", lavage: "Lavage", aucune: "Aucune" };
