export const CONTROL_RULE: Record<string, { label: string; tone: "warn" | "danger" }> = {
  remise_forte: { label: "Remise importante", tone: "warn" },
  remises_repetees: { label: "Remises répétées", tone: "warn" },
  annulation_apres_paiement: { label: "Annulation après encaissement", tone: "warn" },
  separation_encaissement: { label: "Encaisse puis annule (séparation des tâches)", tone: "danger" },
  avoir_meme_agent: { label: "Avoir par l'encaisseur (séparation des tâches)", tone: "danger" },
  ecart_caisse: { label: "Écart de caisse", tone: "danger" },
  depense_meme_agent: { label: "Dépense saisie et payée par la même personne", tone: "warn" },
  ecriture_manuelle: { label: "Écriture manuelle importante", tone: "warn" },
};
export const ALERT_STATUS: Record<string, { label: string; tone: "info" | "ok" | "danger" }> = {
  ouverte: { label: "À examiner", tone: "info" }, justifiee: { label: "Justifiée", tone: "ok" }, confirmee: { label: "Anomalie confirmée", tone: "danger" },
};
export const REF_LINK: Record<string, (id: string) => string> = {
  invoices: (id) => `/factures/${id}`, credit_notes: () => `/factures`, cash_sessions: () => `/caisse`, expenses: () => `/comptabilite/depenses`, journal_entries: (id) => `/comptabilite/ecritures?id=${id}`, profiles: () => `/controle-interne`,
};
