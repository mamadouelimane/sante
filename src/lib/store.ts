import type { Role } from "@/lib/types";

/** Magasin : magasinier (rôle achats) et administrateur. */
export const STORE_KEEPERS: Role[] = ["admin", "achats"];
export const STORE_VIEW: Role[] = ["admin", "achats", "direction", "comptable"];

export const CATEGORY: Record<string, string> = {
  consommable_medical: "Consommables médicaux", fourniture_bureau: "Fournitures de bureau", entretien: "Produits d'entretien", linge: "Linge",
  alimentaire: "Alimentaire", petit_materiel: "Petit matériel", informatique: "Informatique", autre: "Autres",
};
export const REQ_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  en_validation: { label: "En validation", tone: "warn" }, validee: { label: "Validée, à préparer", tone: "info" }, livree: { label: "Livrée", tone: "primary" },
  receptionnee: { label: "Reçue par le service", tone: "ok" }, rejetee: { label: "Refusée", tone: "danger" }, annulee: { label: "Annulée", tone: "neutral" },
};
export const APPROVAL_TYPE: Record<string, { label: string; hint: string }> = {
  demande_interne: { label: "Demandes internes au magasin", hint: "Commandes des services au magasin central" },
  demande_achat: { label: "Demandes d'achat", hint: "Besoins à acheter auprès d'un fournisseur" },
  bon_commande: { label: "Bons de commande", hint: "Engagement de dépense envoyé au fournisseur" },
  document: { label: "Documents qualité", hint: "Procédures, modes opératoires, protocoles avant diffusion" },
  courrier_sortant: { label: "Courrier départ", hint: "Signature des courriers avant expédition" },
  note: { label: "Notes de service et informations", hint: "Validation avant publication et diffusion au personnel" },
  communication_externe: { label: "Communication externe", hint: "Communiqués, publications et campagnes avant diffusion" },
  elimination_archives: { label: "Éliminations d'archives", hint: "Autorisation de détruire des archives dont la durée de conservation est échue" },
};
export const APPROVAL_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" }> = {
  en_attente: { label: "En attente", tone: "warn" }, approuve: { label: "Validé", tone: "ok" }, rejete: { label: "Refusé", tone: "danger" }, annule: { label: "Sans objet", tone: "neutral" },
};
export const qty = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
