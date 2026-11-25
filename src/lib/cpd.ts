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
export const COURSE_MODE: Record<string, string> = { presentiel: "En salle", en_ligne: "En ligne", mixte: "En salle et en ligne" };
export const LESSON_KIND: Record<string, string> = { texte: "Texte", video: "Vidéo", document: "Document (PDF)", enregistrement: "Enregistrement d'une formation", lien: "Lien" };
/** Lien YouTube → lecteur intégré sans cookies ; sinon null. */
export function youtubeEmbed(url: string | null): string | null {
  if (!url) return null;
  const m = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}
