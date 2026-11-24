export type Step = { day: number; label: string; kind: "examen" | "traitement" | "surveillance" | "sortie" | "education" };
export const KIND_LABEL: Record<Step["kind"], string> = { examen: "Examen", traitement: "Traitement", surveillance: "Surveillance", sortie: "Sortie", education: "Éducation" };
/** Échéance d'une étape : jour J du parcours à partir de l'inclusion. */
export function dueDate(started: string, day: number) { const d = new Date(started); d.setUTCDate(d.getUTCDate() + day); return d.toISOString().slice(0, 10); }
