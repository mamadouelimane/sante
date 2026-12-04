export const LEVEL: Record<string, [string, "neutral" | "ok" | "warn" | "danger"]> = { non_evalue: ["Non évalué", "neutral"], conforme: ["Conforme", "ok"], partiel: ["Partiellement conforme", "warn"], non_conforme: ["Non conforme", "danger"], sans_objet: ["Sans objet", "neutral"] };
export const CAMPAIGN_KIND: Record<string, string> = { auto_evaluation: "Auto-évaluation", visite_blanche: "Visite blanche", visite_officielle: "Visite officielle" };
/** Score de conformité : conforme = 1, partiel = 0,5, non conforme = 0 ; « sans objet » et « non évalué » exclus. */
export function certScore(levels: string[]) {
  const ev = levels.filter((l) => ["conforme", "partiel", "non_conforme"].includes(l));
  if (!ev.length) return null;
  return Math.round((100 * ev.reduce((s, l) => s + (l === "conforme" ? 1 : l === "partiel" ? 0.5 : 0), 0)) / ev.length);
}
/** Lignes « chapitre ; code ; intitulé ; critique (oui) ; aide » collées depuis un tableur. */
export function parseCriteria(text: string) {
  return text.split(/\r?\n/).map((l) => l.split(/[;\t]/).map((x) => x.trim())).filter((c) => c.length >= 3 && c[0] && c[1] && c[2])
    .map((c, i) => ({ chapter: c[0], code: c[1], title: c[2], critical: /^(oui|o|x|1|true|critique)$/i.test(c[3] ?? ""), guidance: c[4] || null, sort: i + 1 }));
}
export const SETTING: Record<string, string> = { consultation: "Consultation", hospitalisation: "Hospitalisation", urgences: "Urgences", maternite: "Maternité", examens: "Examens (labo, imagerie)" };
export const DIMS: [string, string][] = [["welcome", "Accueil"], ["waiting", "Temps d'attente"], ["information", "Information reçue"], ["pain", "Prise en charge de la douleur"], ["cleanliness", "Propreté"], ["meals", "Repas"]];
