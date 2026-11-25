// Lot 111 : pharmacie clinique (codification des interventions pharmaceutiques de la SFPC, réévaluation des antibiotiques).
export const PROBLEM: Record<string, string> = {
  contre_indication: "Non-conformité aux référentiels ou contre-indication", indication_non_traitee: "Indication non traitée", sous_dosage: "Sous-dosage",
  surdosage: "Surdosage", non_indique: "Médicament non indiqué", interaction: "Interaction", effet_indesirable: "Effet indésirable",
  voie_inappropriee: "Voie ou administration inappropriée", traitement_non_recu: "Traitement non reçu (observance)", monitorage: "Monitorage à suivre",
};
export const INTERVENTION: Record<string, string> = {
  ajout: "Ajout (prescription nouvelle)", arret: "Arrêt", substitution: "Substitution ou échange", choix_voie: "Choix de la voie d'administration",
  suivi_therapeutique: "Suivi thérapeutique", optimisation_modalites: "Optimisation des modalités d'administration", adaptation_posologique: "Adaptation posologique",
};
export const PHARMA_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "neutral" }> = {
  a_analyser: { label: "À analyser", tone: "warn" }, validee: { label: "Validée par le pharmacien", tone: "ok" }, avec_intervention: { label: "Validée avec intervention", tone: "ok" },
};
export const REASSESS: Record<string, string> = {
  poursuite: "Poursuite (durée totale fixée)", desescalade: "Désescalade (spectre réduit)", relais_oral: "Relais oral", arret: "Arrêt", adaptation: "Adaptation à l'antibiogramme",
};
