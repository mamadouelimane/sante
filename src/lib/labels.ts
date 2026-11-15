import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrateur",
  medecin: "Médecin",
  infirmier: "Infirmier·ère",
  accueil: "Accueil",
  labo: "Laboratoire",
  caisse: "Caisse",
};

export const APPT_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  prevu: { label: "Prévu", tone: "info" },
  arrive: { label: "Arrivé", tone: "primary" },
  vu: { label: "Vu", tone: "ok" },
  annule: { label: "Annulé", tone: "neutral" },
  absent: { label: "Absent", tone: "danger" },
};

export const OPD_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  attente: { label: "En attente", tone: "warn" },
  en_cours: { label: "En consultation", tone: "primary" },
  terminee: { label: "Terminée", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const LAB_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  demandee: { label: "Demandée", tone: "warn" },
  prelevee: { label: "Prélevée", tone: "info" },
  resultats: { label: "Résultats saisis", tone: "primary" },
  validee: { label: "Validée", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const INVOICE_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  impayee: { label: "Impayée", tone: "danger" },
  partielle: { label: "Partielle", tone: "warn" },
  payee: { label: "Payée", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" },
};

export const PAY_METHOD: Record<string, string> = {
  especes: "Espèces",
  wave: "Wave",
  orange_money: "Orange Money",
  carte: "Carte bancaire",
  assurance: "Assurance / IPM",
  autre: "Autre",
};
