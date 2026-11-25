import type { Role } from "@/lib/types";

type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";
export const MAIL_OFFICE: Role[] = ["admin", "direction", "secretariat", "communication"];
export const COMM_TEAM: Role[] = ["admin", "direction", "communication"];
export const NOTE_KIND: Record<string, string> = { note_service: "Note de service", note_administrative: "Note administrative", circulaire: "Circulaire", decision: "Décision", information: "Information" };
export const NOTE_STATUS: Record<string, { label: string; tone: Tone }> = {
  brouillon: { label: "Brouillon", tone: "neutral" }, en_validation: { label: "En validation", tone: "warn" }, publiee: { label: "Publiée", tone: "ok" },
  rejetee: { label: "Refusée, à reprendre", tone: "danger" }, archivee: { label: "Archivée", tone: "neutral" },
};
export const MEETING_KIND: Record<string, string> = { direction: "Comité de direction", cme: "Commission médicale (CME)", service: "Réunion de service", staff_medical: "Staff médical", comite: "Comité", commission: "Commission", formation: "Formation", externe: "Réunion externe", autre: "Autre" };
export const MEETING_STATUS: Record<string, { label: string; tone: Tone }> = { planifiee: { label: "Planifiée", tone: "info" }, tenue: { label: "Tenue", tone: "ok" }, annulee: { label: "Annulée", tone: "neutral" } };
export const RESPONSE: Record<string, { label: string; tone: Tone }> = { en_attente: { label: "Sans réponse", tone: "neutral" }, accepte: { label: "Présent(e)", tone: "ok" }, decline: { label: "Excusé(e)", tone: "warn" } };
export const MAIL_CATEGORY: Record<string, string> = { ministere: "Ministère", administration: "Administration", partenaire: "Partenaire", fournisseur: "Fournisseur", assurance: "Assurance, mutuelle", juridique: "Juridique", patient: "Patient, famille", personnel: "Personnel", syndicat: "Syndicat", autre: "Autre" };
export const MAIL_CHANNEL: Record<string, string> = { poste: "Poste", depot: "Dépôt en main propre", email: "Courriel", coursier: "Coursier", fax: "Fax" };
export const MAIL_INSTRUCTION: Record<string, string> = { attribution: "Pour attribution (traiter et répondre)", information: "Pour information", avis: "Pour avis", signature: "Pour signature" };
export const MAIL_STATUS: Record<string, { label: string; tone: Tone }> = {
  enregistre: { label: "À imputer", tone: "warn" }, impute: { label: "Imputé", tone: "info" }, en_traitement: { label: "En traitement", tone: "primary" }, repondu: { label: "Répondu", tone: "ok" },
  classe: { label: "Classé", tone: "neutral" }, brouillon: { label: "Projet", tone: "neutral" }, en_validation: { label: "À la signature", tone: "warn" }, valide: { label: "Signé, à expédier", tone: "info" },
  envoye: { label: "Expédié", tone: "ok" }, rejete: { label: "Refusé, à reprendre", tone: "danger" },
};
export const EXT_CHANNEL: Record<string, string> = { communique: "Communiqué", presse: "Presse", reseaux_sociaux: "Réseaux sociaux", site_web: "Site internet", radio_tv: "Radio, télévision", affichage: "Affichage", sms: "SMS", evenement: "Événement" };
export const EXT_STATUS: Record<string, { label: string; tone: Tone }> = {
  redaction: { label: "En rédaction", tone: "neutral" }, en_validation: { label: "En validation", tone: "warn" }, valide: { label: "Validée, à publier", tone: "info" },
  publie: { label: "Publiée", tone: "ok" }, annule: { label: "Annulée", tone: "neutral" }, rejete: { label: "Refusée, à reprendre", tone: "danger" },
};
export const ATTACH_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
