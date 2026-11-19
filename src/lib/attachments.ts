export const ATTACH_CATEGORY: Record<string, string> = {
  resultat_externe: "Résultat d'examen extérieur", ordonnance_externe: "Ordonnance extérieure", imagerie: "Imagerie (cliché, compte rendu)", courrier: "Courrier",
  consentement: "Consentement signé", piece_identite: "Pièce d'identité", carnet: "Carnet de santé", dossier_papier: "Ancien dossier papier numérisé", photo: "Photo clinique", autre: "Autre",
};
export const ATTACH_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const ATTACH_MAX = 5 * 1024 * 1024;
export const sizeFr = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);
