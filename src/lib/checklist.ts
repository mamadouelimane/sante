// Liste de contrôle de la sécurité chirurgicale de l'OMS (3 temps).
export const CHECKLIST = {
  sign_in: { label: "Avant l'induction de l'anesthésie", items: [
    "Identité du patient, site, intervention et consentement confirmés",
    "Site opératoire marqué",
    "Vérification de la sécurité anesthésique faite",
    "Oxymètre de pouls en place et fonctionnel",
    "Allergie connue recherchée",
    "Risque d'intubation difficile évalué",
    "Risque de saignement > 500 ml évalué (sang disponible si besoin)",
  ] },
  time_out: { label: "Avant l'incision", items: [
    "Tous les membres de l'équipe se sont présentés",
    "Identité, site et intervention confirmés à voix haute",
    "Antibioprophylaxie administrée dans les 60 dernières minutes (ou non indiquée)",
    "Événements critiques anticipés (chirurgien, anesthésiste, infirmier)",
    "Imagerie essentielle affichée",
  ] },
  sign_out: { label: "Avant la sortie de salle", items: [
    "Intitulé de l'intervention enregistré",
    "Compte des instruments, compresses et aiguilles exact",
    "Prélèvements étiquetés avec le nom du patient",
    "Problèmes de matériel signalés",
    "Consignes de surveillance post-opératoire transmises",
  ] },
} as const;
export type Phase = keyof typeof CHECKLIST;
export const SURGERY_STATUS: Record<string, { label: string; tone: "warn" | "primary" | "ok" | "neutral" }> = {
  programmee: { label: "Programmée", tone: "warn" }, en_cours: { label: "En cours", tone: "primary" }, terminee: { label: "Terminée", tone: "ok" }, annulee: { label: "Annulée", tone: "neutral" },
};
export const ANESTHESIA: Record<string, string> = { generale: "Anesthésie générale", rachianesthesie: "Rachianesthésie", peridurale: "Péridurale", locale: "Locale", sedation: "Sédation" };
