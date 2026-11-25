// Lot 114 : termes CTCAE v5 les plus fréquents en chimiothérapie, échelles de rééducation.
export const CTCAE_TERMS = ["Neutropénie", "Anémie", "Thrombopénie", "Nausées", "Vomissements", "Mucite", "Diarrhée", "Neuropathie périphérique", "Alopécie", "Asthénie",
  "Syndrome main-pied", "Insuffisance cardiaque", "Insuffisance rénale aiguë", "Hépatotoxicité", "Réaction d'hypersensibilité", "Extravasation", "Ototoxicité"];
export const SCALE: Record<string, { label: string; unit: string; hint: string }> = {
  tug: { label: "Timed Up and Go", unit: "s", hint: "> 13,5 s : risque de chute" }, tm6: { label: "Test de marche de 6 minutes", unit: "m", hint: "" },
  eva: { label: "Douleur (EVA)", unit: "/10", hint: "" }, mrc: { label: "Force musculaire (MRC)", unit: "/5", hint: "" }, berg: { label: "Équilibre (Berg)", unit: "/56", hint: "< 45 : risque de chute" },
};
export const DOMAIN: Record<string, string> = { fonction: "Fonction organique", activite: "Activité", participation: "Participation", environnement: "Environnement" };
export const GOAL_STATUS: Record<string, string> = { en_cours: "En cours", atteint: "Atteint", partiel: "Partiellement atteint", non_atteint: "Non atteint", abandonne: "Abandonné" };
export const CSSRS = ["Avez-vous souhaité être mort ou vous endormir et ne pas vous réveiller ?", "Avez-vous eu des pensées de vous suicider ?",
  "Avez-vous pensé à la manière de le faire ?", "Avez-vous eu l'intention de passer à l'acte ?", "Avez-vous commencé à élaborer ou élaboré un plan détaillé ?",
  "Avez-vous fait, commencé ou préparé quelque chose pour mettre fin à vos jours (3 derniers mois) ?"];
