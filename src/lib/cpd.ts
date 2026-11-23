// Formation continue du personnel.
export const THEME: Record<string, string> = {
  hygiene: "Hygiène", urgence: "Urgences", securite_patient: "Sécurité des patients", soins: "Soins", qualite: "Qualité", management: "Management", informatique: "Informatique", autre: "Autre",
};
export const ROLE_LABEL: Record<string, string> = {
  admin: "Administrateur", direction: "Direction", medecin: "Médecins", infirmier: "Infirmiers et sages-femmes", accueil: "Accueil", caisse: "Caisse", pharmacie: "Pharmacie",
  labo: "Laboratoire", imagerie: "Imagerie", technique: "Technique", comptable: "Comptabilité", rh: "Ressources humaines", achats: "Achats", qualite: "Qualité",
};
export const STATE: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  a_jour: { label: "À jour", tone: "ok" }, a_renouveler: { label: "À renouveler", tone: "warn" }, expiree: { label: "Expirée", tone: "danger" }, jamais: { label: "Jamais suivie", tone: "danger" },
};
