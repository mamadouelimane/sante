// Protection des données : libellés partagés (archivage des dossiers, copies de sauvegarde, revue des habilitations).
export const RECORD_REASON: Record<string, string> = { inactivite: "Inactivité", deces: "Décès", manuel: "Archivage manuel" };
export const RECORD_EVENT: Record<string, string> = { archive: "Archivé", reactive: "Réactivé", prolonge: "Conservation prolongée", gel: "Gel (conservation obligatoire)", degel: "Gel levé", export: "Copie du dossier exportée" };
export const MEDIUM: Record<string, string> = { serveur: "Serveur", disque_externe: "Disque externe", nas: "Stockage réseau (NAS)", nuage: "Nuage", bande: "Bande", cle_usb: "Clé USB", autre: "Autre" };
export const REVIEW_FLAG: Record<string, { label: string; tone: "danger" | "warn" | "info" }> = {
  jamais_connecte: { label: "Jamais connecté", tone: "warn" }, inactif: { label: "Inactif depuis longtemps", tone: "warn" },
  sans_double_auth: { label: "Sans double authentification", tone: "danger" }, privilegie: { label: "Compte administrateur", tone: "info" },
  autorisation_expiree: { label: "Autorisation d'exercice expirée", tone: "danger" },
};
export const DECISION: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { maintenu: { label: "Maintenu", tone: "ok" }, a_modifier: { label: "Droits à modifier", tone: "warn" }, desactive: { label: "Désactivé", tone: "danger" } };
export type BackupStatus = { last_at: string | null; sha256: string | null; age_hours: number | null; copies: number; media: number; offsite: number; offline: number; verified: number; last_test: string | null; max_age_hours: number | null };
/** Règle 3-2-1 : trois copies, deux supports différents, une hors site (dont, idéalement, une hors ligne). */
export const rule321 = (s: BackupStatus | null) => !!s && s.copies >= 3 && s.media >= 2 && s.offsite >= 1;
