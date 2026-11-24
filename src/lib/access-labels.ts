/** Ce qui a été consulté, en mots compréhensibles par le patient. */
const LABELS: Record<string, string> = {
  dossier: "Votre dossier", sejour: "Votre hospitalisation", ordonnance: "Une ordonnance", consultation: "Une consultation", soins: "Le plan de soins",
  imagerie: "Un examen d'imagerie", bris_de_glace: "Accès d'urgence à votre dossier", export_complet: "Export complet du dossier", bloc: "Une intervention au bloc",
  grossesse: "Le suivi de grossesse", compte_rendu: "Un compte rendu", chevet: "La fiche au lit du malade", piece_jointe: "Un document joint",
  certificat_deces: "Un certificat", bracelet: "Le bracelet d'identification", messagerie: "Vos messages", resume_ips: "Le résumé de votre dossier",
  carte_patient: "Votre carte patient", envoi_dpp: "Envoi au dossier patient partagé national", sauvegarde_complete: "Sauvegarde de sécurité de l'établissement",
  test_restauration: "Test de restauration des sauvegardes", cancerologie: "Votre dossier de cancérologie", sante_mentale: "Un questionnaire de santé mentale",
};
export function accessLabel(r: string) {
  if (r.startsWith("api_fhir")) return "Logiciel autorisé d'un autre service de santé (échange sécurisé)";
  return LABELS[r] ?? "Votre dossier";
}
/** Accès techniques de l'établissement (sauvegardes) : listés à part, sans possibilité de signalement nominatif. */
export const SYSTEM_RESOURCES = new Set(["sauvegarde_complete", "test_restauration"]);
