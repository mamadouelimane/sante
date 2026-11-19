export const SERIOUSNESS: Record<string, string> = {
  non_grave: "Non grave", hospitalisation: "Hospitalisation ou prolongation", pronostic_vital: "Mise en jeu du pronostic vital",
  incapacite: "Incapacité ou invalidité", anomalie_congenitale: "Anomalie congénitale", deces: "Décès",
};
export const OUTCOME: Record<string, string> = { guerison: "Guérison sans séquelle", guerison_sequelles: "Guérison avec séquelles", en_cours: "En cours", deces: "Décès", inconnu: "Inconnue" };
export const ACTION: Record<string, string> = { arret: "Médicament arrêté", reduction: "Dose réduite", aucune: "Aucune", inconnu: "Inconnue" };
export const RECHALLENGE: Record<string, string> = { non_fait: "Non faite", positive: "Positive (réapparition)", negative: "Négative" };
