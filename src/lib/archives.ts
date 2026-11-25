import type { Role } from "@/lib/types";

type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";
export const ARCHIVISTS: Role[] = ["admin", "archives"];
export const ARCHIVE_VIEW: Role[] = ["admin", "archives", "direction"];
export const CATEGORY: Record<string, string> = { medical: "Médical", administratif: "Administratif", financier: "Financier", rh: "Ressources humaines", juridique: "Juridique", technique: "Technique", instances: "Instances" };
export const FINAL_ACTION: Record<string, string> = { destruction: "Destruction", conservation: "Conservation définitive", tri: "Tri (échantillon conservé)" };
export const TRIGGER: Record<string, string> = { cloture: "après la clôture du dossier", creation: "après la création", fin_annee: "après la fin de l'année" };
export const UNIT_STATUS: Record<string, { label: string; tone: Tone }> = {
  en_service: { label: "Dans le service", tone: "neutral" }, archive: { label: "Aux archives", tone: "ok" }, en_pret: { label: "En prêt", tone: "warn" }, elimine: { label: "Éliminée", tone: "danger" }, transfere: { label: "Transférée", tone: "info" },
};
export const MEDIUM: Record<string, string> = { papier: "Papier", electronique: "Électronique", mixte: "Papier et numérisé" };
export const LOAN_STATUS: Record<string, { label: string; tone: Tone }> = { demande: { label: "Demandé", tone: "warn" }, sorti: { label: "Sorti", tone: "info" }, rendu: { label: "Rendu", tone: "ok" }, refuse: { label: "Refusé", tone: "danger" } };
export const ELIM_STATUS: Record<string, { label: string; tone: Tone }> = { en_validation: { label: "En validation", tone: "warn" }, autorisee: { label: "Autorisée, à exécuter", tone: "info" }, executee: { label: "Exécutée", tone: "ok" }, refusee: { label: "Refusée", tone: "danger" } };
export const SOURCE: Record<string, string> = { pv: "Procès-verbal", courrier: "Courrier", note: "Note de service", document_qualite: "Document qualité" };
export const ARCHIVE_FILE_MAX = 4 * 1024 * 1024;
