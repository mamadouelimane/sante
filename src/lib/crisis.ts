export const CRISIS_KIND: Record<string, string> = { afflux: "Afflux massif de victimes", epidemie: "Épidémie", incendie: "Incendie", coupure_energie: "Coupure d'énergie ou d'eau", inondation: "Inondation", cyberattaque: "Panne ou cyberattaque informatique", autre: "Autre" };
export const LOG_KIND: Record<string, [string, "neutral" | "info" | "warn" | "ok" | "danger"]> = { info: ["Information", "neutral"], decision: ["Décision", "info"], action: ["Action", "ok"], alerte: ["Alerte", "danger"], communication: ["Communication", "warn"] };
export const DRILL_FORMAT: Record<string, string> = { sur_table: "Exercice sur table", simulation: "Simulation", grandeur_nature: "Grandeur nature" };
/** État d'un matériel de crise : quantité sous la cible, péremption proche, vérification en retard. */
export function supplyIssues(s: { quantity: number; target: number; expires_on: string | null; checked_on: string | null; check_every_days: number }, today: string) {
  const out: string[] = [];
  if (s.quantity < s.target) out.push(`manque ${s.target - s.quantity}`);
  if (s.expires_on && s.expires_on <= new Date(new Date(today).getTime() + 30 * 864e5).toISOString().slice(0, 10)) out.push(s.expires_on < today ? "périmé" : "péremption < 30 j");
  if (!s.checked_on || new Date(s.checked_on).getTime() + s.check_every_days * 864e5 < new Date(today).getTime()) out.push("vérification en retard");
  return out;
}
