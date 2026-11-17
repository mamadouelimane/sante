/** Ressources humaines : libellés. */
type Tone = "neutral" | "ok" | "warn" | "danger" | "info" | "primary";

export const CONTRACT: Record<string, string> = {
  cdi: "CDI", cdd: "CDD", stage: "Stage", vacataire: "Vacataire", fonctionnaire: "Fonctionnaire (payé par l'État)", prestataire: "Prestataire",
};
export const EMP_STATUS: Record<string, { label: string; tone: Tone }> = {
  actif: { label: "Actif", tone: "ok" }, suspendu: { label: "Suspendu", tone: "warn" }, sorti: { label: "Sorti", tone: "neutral" },
};
export const MARITAL: Record<string, string> = { celibataire: "Célibataire", marie: "Marié(e)", divorce: "Divorcé(e)", veuf: "Veuf / veuve" };
export const LEAVE_KIND: Record<string, string> = {
  annuel: "Congé annuel", maladie: "Maladie", maternite: "Maternité", paternite: "Paternité", exceptionnel: "Permission exceptionnelle", sans_solde: "Sans solde",
};
export const LEAVE_STATUS: Record<string, { label: string; tone: Tone }> = {
  demande: { label: "En attente", tone: "warn" }, approuve: { label: "Approuvé", tone: "ok" }, refuse: { label: "Refusé", tone: "danger" }, annule: { label: "Annulé", tone: "neutral" },
};
export const RUN_STATUS: Record<string, { label: string; tone: Tone }> = {
  brouillon: { label: "En préparation", tone: "warn" }, valide: { label: "Validée", tone: "info" }, paye: { label: "Payée", tone: "ok" },
};
export const PAY_MODE: Record<string, string> = { virement: "Virement bancaire", especes: "Espèces", wave: "Wave", orange_money: "Orange Money" };
export const ITEM_KIND: Record<string, string> = { gain: "Gain soumis (garde, heures sup., prime)", gain_exonere: "Gain non soumis (remboursement)", retenue: "Retenue (avance, prêt)" };

export function monthFr(m: string) {
  const s = new Date(m.slice(0, 10) + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export type Balance = { acquis: number; pris: number; en_attente: number };
