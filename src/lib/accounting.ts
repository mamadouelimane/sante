/** Comptabilité SYSCOHADA : libellés, classes et sections du compte de résultat. */

export const JOURNALS: Record<string, string> = {
  VT: "Ventes (facturation)", CA: "Caisse", BQ: "Banque", MM: "Monnaie électronique", AC: "Achats", OD: "Opérations diverses",
};

export const SOURCE: Record<string, string> = {
  facture: "Facture", annulation: "Annulation de facture", paiement: "Encaissement", reglement_organisme: "Règlement d'organisme",
  depense: "Facture fournisseur", paiement_depense: "Paiement fournisseur", manuel: "Saisie manuelle", import: "Import",
};

export const CLASSES: Record<string, string> = {
  "1": "Ressources durables", "2": "Actif immobilisé", "3": "Stocks", "4": "Tiers", "5": "Trésorerie", "6": "Charges", "7": "Produits", "8": "Autres charges et produits",
};

export const EXPENSE_STATUS: Record<string, { label: string; tone: "neutral" | "ok" | "warn" | "danger" | "info" | "primary" }> = {
  a_payer: { label: "À payer", tone: "warn" }, partielle: { label: "Payée en partie", tone: "info" }, payee: { label: "Payée", tone: "ok" }, annulee: { label: "Annulée", tone: "neutral" },
};

export const PAY_METHOD: Record<string, string> = { banque: "Banque (virement, chèque)", especes: "Espèces", wave: "Wave", orange_money: "Orange Money" };

/** Comptes de charge proposés à la saisie d'une dépense. */
export const EXPENSE_ACCOUNTS = ["601", "604", "6051", "6052", "6053", "6055", "6056", "6132", "6243", "625", "627", "628", "631", "6324", "638", "641", "661", "663", "664", "671", "2411", "2442", "311", "321"];

/** Sections du compte de résultat (SYSCOHADA révisé, présentation simplifiée par nature). */
export const RESULT_SECTIONS: { key: string; label: string; side: "produit" | "charge"; match: (a: string) => boolean }[] = [
  { key: "ventes", label: "Ventes de médicaments", side: "produit", match: (a) => a.startsWith("701") },
  { key: "prestations", label: "Prestations de soins (consultations, séjours, actes, examens)", side: "produit", match: (a) => a.startsWith("706") },
  { key: "autres_produits", label: "Subventions et autres produits", side: "produit", match: (a) => a.startsWith("7") && !a.startsWith("701") && !a.startsWith("706") },
  { key: "achats", label: "Achats de médicaments et consommables", side: "charge", match: (a) => a.startsWith("60") && !a.startsWith("605") },
  { key: "fournitures", label: "Eau, électricité, carburant et fournitures", side: "charge", match: (a) => a.startsWith("605") },
  { key: "externes", label: "Services extérieurs (loyers, maintenance, assurances, honoraires…)", side: "charge", match: (a) => a.startsWith("61") || a.startsWith("62") || a.startsWith("63") },
  { key: "impots", label: "Impôts et taxes", side: "charge", match: (a) => a.startsWith("64") },
  { key: "personnel", label: "Charges de personnel", side: "charge", match: (a) => a.startsWith("66") },
  { key: "financier", label: "Frais financiers", side: "charge", match: (a) => a.startsWith("67") },
  { key: "dotations", label: "Dotations aux amortissements", side: "charge", match: (a) => a.startsWith("68") },
];

export type BalanceRow = { account: string; label: string; debit: number; credit: number; solde: number };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Période demandée (du, au) ; par défaut le mois en cours. */
export function period(sp: { du?: string; au?: string }) {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const du = sp.du && ISO.test(sp.du) ? sp.du : first;
  const au = sp.au && ISO.test(sp.au) ? sp.au : now.toISOString().slice(0, 10);
  return { du, au };
}

export function monthLabel(m: string) {
  return new Date(m + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
}

export type JournalDef = { code: string; label: string; kind: string; counterpart_account: string | null; active: boolean };
export const JOURNAL_KIND: Record<string, string> = {
  ventes: "Ventes", achats: "Achats", tresorerie: "Trésorerie", od: "Opérations diverses", a_nouveaux: "À-nouveaux", situation: "Situation (extra-comptable)",
};
/** Journaux paramétrés de l'établissement (les journaux historiques servent de repli). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadJournals(supabase: any, all = false): Promise<JournalDef[]> {
  let q = supabase.from("account_journals").select("code, label, kind, counterpart_account, active").order("sort").order("code");
  if (!all) q = q.eq("active", true);
  const { data } = await q;
  const rows = (data ?? []) as JournalDef[];
  return rows.length ? rows : Object.entries(JOURNALS).map(([code, label]) => ({ code, label, kind: "od", counterpart_account: null, active: true }));
}

export const TIERS_KIND: Record<string, string> = {
  patient: "Patients", organisme: "Organismes et assurances", etat: "État et gratuités", fournisseur: "Fournisseurs", personnel: "Personnel", autre: "Autres tiers",
};
