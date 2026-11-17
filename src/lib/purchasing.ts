/** Achats : libellés. */
type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";

export const ITEM_KIND: Record<string, string> = { medicament: "Médicament", consommable: "Consommable médical", piece: "Pièce détachée", equipement: "Équipement", autre: "Autre" };
export const REQ_STATUS: Record<string, { label: string; tone: Tone }> = {
  soumise: { label: "À traiter", tone: "warn" }, approuvee: { label: "Approuvée", tone: "info" }, rejetee: { label: "Rejetée", tone: "danger" },
  commandee: { label: "Commandée", tone: "ok" }, annulee: { label: "Annulée", tone: "neutral" },
};
export const PO_STATUS: Record<string, { label: string; tone: Tone }> = {
  brouillon: { label: "Brouillon", tone: "neutral" }, a_approuver: { label: "Visa de la direction", tone: "warn" }, approuve: { label: "Approuvée", tone: "info" },
  envoye: { label: "Envoyée au fournisseur", tone: "primary" }, partiel: { label: "Reçue en partie", tone: "warn" }, recu: { label: "Reçue", tone: "ok" }, annule: { label: "Annulée", tone: "neutral" },
};
export type Matching = { commande: number; recu: number; facture: number };
