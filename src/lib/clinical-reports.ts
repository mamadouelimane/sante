export const REPORT_KIND: Record<string, string> = {
  consultation: "Consultation", hospitalisation: "Hospitalisation", operatoire: "Compte rendu opératoire", imagerie: "Imagerie",
  echographie: "Échographie", endoscopie: "Endoscopie", autre: "Autre",
};

export type ReportCtx = Partial<Record<"patient" | "age" | "date" | "medecin" | "motif" | "antecedents" | "allergies" | "constantes" | "date_entree" | "date_sortie" | "unite" | "diagnostic", string>>;

/** Remplace les champs {{...}} d'un modèle ; un champ sans valeur devient « … » à compléter. */
export function fillTemplate(body: string, ctx: ReportCtx) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: keyof ReportCtx) => (ctx[k] && String(ctx[k]).trim() ? String(ctx[k]) : "…"));
}

export const PLACEHOLDERS = ["patient", "age", "date", "medecin", "motif", "antecedents", "allergies", "constantes", "date_entree", "date_sortie", "unite", "diagnostic"];
