import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administrateur",
  medecin: "Médecin",
  infirmier: "Infirmier·ère",
  accueil: "Accueil",
  labo: "Laboratoire",
  caisse: "Caisse",
  pharmacie: "Pharmacie",
  direction: "Direction",
  imagerie: "Imagerie (manipulateur)",
  technique: "Technique et maintenance",
  comptable: "Comptabilité",
  rh: "Ressources humaines",
  achats: "Achats et logistique",
  qualite: "Qualité et gestion des risques",
  secretariat: "Secrétariat médical",
  communication: "Communication",
  archives: "Archives",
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
/** Moyens internes (non proposés à l'encaissement) : imputation d'une avance, avoir. */
export const PAY_METHOD_ALL: Record<string, string> = { ...PAY_METHOD, caution: "Imputation d'avance", avoir: "Avoir" };
export const DEPOSIT_KIND: Record<string, string> = { caution: "Caution", provision: "Provision", avoir: "Crédit d'avoir" };

type T = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";
export const BED_STATUS: Record<string, { label: string; tone: T }> = {
  libre: { label: "Libre", tone: "ok" },
  occupe: { label: "Occupé", tone: "primary" },
  nettoyage: { label: "Nettoyage", tone: "warn" },
  bloque: { label: "Bloqué", tone: "danger" },
};
export const ADM_STATUS: Record<string, { label: string; tone: T }> = {
  en_cours: { label: "Hospitalisé", tone: "primary" },
  sortie: { label: "Sorti", tone: "ok" },
  transfere: { label: "Transféré", tone: "info" },
  decede: { label: "Décédé", tone: "neutral" },
};
export const ADM_SOURCE: Record<string, string> = {
  consultation: "Consultation", urgences: "Urgences", programmee: "Programmée", reference: "Référence", autre: "Autre",
};
export const TRIAGE: Record<number, { label: string; tone: T; delay: number }> = {
  1: { label: "N1 · Immédiat", tone: "danger", delay: 0 },
  2: { label: "N2 · Très urgent", tone: "danger", delay: 10 },
  3: { label: "N3 · Urgent", tone: "warn", delay: 30 },
  4: { label: "N4 · Peu urgent", tone: "info", delay: 60 },
  5: { label: "N5 · Non urgent", tone: "neutral", delay: 120 },
};
export const ER_STATUS: Record<string, { label: string; tone: T }> = {
  attente: { label: "En attente", tone: "warn" },
  en_soins: { label: "En soins", tone: "primary" },
  observation: { label: "Observation", tone: "info" },
  sorti: { label: "Sorti", tone: "neutral" },
};
export const ER_ORIENT: Record<string, string> = {
  domicile: "Retour à domicile", hospitalisation: "Hospitalisation", transfert: "Transfert", decede: "Décès", parti_sans_soins: "Parti sans soins",
};
export const ER_BOARDING_BLOCK: Record<string, string> = {
  lit: "Lit indisponible", nettoyage: "Nettoyage", transport: "Transport interne",
  accueil_unite: "Accueil par l’unité", autre: "Autre blocage",
};
export const ER_DEPARTURE: Record<string, string> = {
  avant_evaluation: "Départ avant évaluation",
  apres_evaluation: "Départ après évaluation",
  refus: "Refus de soins",
};
export const PAYER_KIND: Record<string, string> = { csu: "Mutuelle CSU", ipm: "IPM", assurance: "Assurance", etat: "État", entreprise: "Entreprise conventionnée" };
/** Types de prestations facturées (lignes de facture), pour les conventions de tiers payant. */
export const ITEM_KIND: Record<string, string> = { consultation: "Consultations", acte: "Actes et soins", examen: "Examens (laboratoire, imagerie)", medicament: "Médicaments et consommables", sejour: "Séjours (hospitalisation)", service: "Autres prestations", supplement: "Suppléments de confort (chambre particulière, accompagnant)" };
export const VOUCHER_STATUS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = { valide: { label: "Valide", tone: "ok" }, utilise: { label: "Utilisé", tone: "info" }, annule: { label: "Annulé", tone: "neutral" } };
export const RX_STATUS: Record<string, { label: string; tone: T }> = {
  a_dispenser: { label: "À délivrer", tone: "warn" },
  partielle: { label: "Délivrée en partie", tone: "info" },
  dispensee: { label: "Délivrée", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" },
};
export const MOVE_KIND: Record<string, string> = { entree: "Entrée", dispensation: "Délivrance", ajustement: "Ajustement", perime: "Périmé retiré", retour: "Retour", vente: "Vente au comptoir", preparation: "Préparation" };
export const PAYER_STATUS: Record<string, { label: string; tone: T }> = {
  na: { label: "Sans tiers payant", tone: "neutral" },
  a_envoyer: { label: "À transmettre", tone: "warn" },
  envoyee: { label: "Transmise", tone: "info" },
  payee: { label: "Réglée par l'organisme", tone: "ok" },
  rejetee: { label: "Rejetée", tone: "danger" },
};
export const BATCH_STATUS: Record<string, { label: string; tone: T }> = {
  preparee: { label: "Préparé", tone: "warn" },
  envoyee: { label: "Envoyé", tone: "info" },
  partielle: { label: "Réglé en partie", tone: "warn" },
  payee: { label: "Réglé", tone: "ok" },
};

export const IMAGING_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  demandee: { label: "Demandée", tone: "warn" },
  planifiee: { label: "Planifiée", tone: "info" },
  realisee: { label: "Réalisée, à interpréter", tone: "primary" },
  validee: { label: "Compte rendu validé", tone: "ok" },
  annulee: { label: "Annulée", tone: "neutral" },
};
export const MODALITY: Record<string, string> = {
  radiographie: "Radiographie", echographie: "Échographie", scanner: "Scanner", irm: "IRM", mammographie: "Mammographie", autre: "Autre",
};

type WT = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";
export const WO_STATUS: Record<string, { label: string; tone: WT }> = {
  ouvert: { label: "Ouvert", tone: "warn" }, pris_en_charge: { label: "En cours", tone: "info" }, attente_piece: { label: "Attente de pièce", tone: "primary" },
  termine: { label: "Terminé", tone: "ok" }, cloture: { label: "Clôturé", tone: "neutral" }, annule: { label: "Annulé", tone: "neutral" },
};
export const WO_PRIORITY: Record<string, { label: string; tone: WT }> = {
  urgente: { label: "Urgente", tone: "danger" }, haute: { label: "Haute", tone: "warn" }, normale: { label: "Normale", tone: "neutral" }, basse: { label: "Basse", tone: "neutral" },
};
export const WO_KIND: Record<string, string> = { corrective: "Panne", preventive: "Préventive", controle: "Contrôle / étalonnage" };
export const EQ_STATUS: Record<string, { label: string; tone: WT }> = {
  en_service: { label: "En service", tone: "ok" }, en_panne: { label: "En panne", tone: "danger" }, en_maintenance: { label: "En maintenance", tone: "warn" },
  hors_service: { label: "Hors service", tone: "danger" }, reforme: { label: "Réformé", tone: "neutral" },
};
export const EQ_CATEGORY: Record<string, string> = {
  biomedical: "Biomédical", laboratoire: "Laboratoire", imagerie: "Imagerie", froid: "Froid (frigos, chambre froide)", energie: "Énergie (groupe, onduleur, solaire)",
  batiment: "Bâtiment", informatique: "Informatique", vehicule: "Véhicule / ambulance", autre: "Autre",
};
export const CRITICALITY: Record<number, string> = { 1: "Vital", 2: "Important", 3: "Courant" };
export const PLAN_KIND: Record<string, string> = { preventive: "Maintenance préventive", controle_qualite: "Contrôle qualité", etalonnage: "Étalonnage", reglementaire: "Contrôle réglementaire" };
export const CONTRACT_KIND: Record<string, string> = { garantie: "Garantie", preventive: "Maintenance préventive", tous_risques: "Tous risques", controle_qualite: "Contrôle qualité", autre: "Autre" };
