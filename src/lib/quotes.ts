export const QUOTE_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  brouillon: { label: "Brouillon", tone: "neutral" }, remis: { label: "Remis au patient", tone: "info" }, accepte: { label: "Accepté", tone: "ok" },
  refuse: { label: "Refusé", tone: "danger" }, facture: { label: "Facturé", tone: "ok" },
};
/** Estimation : total, part de l'organisme (taux du patient) et reste à charge. */
export function quoteTotals(items: { quantity: number; unit_price: number }[], discount: number, rate: number) {
  const sub = items.reduce((s, i) => s + i.quantity * i.unit_price, 0);
  const total = Math.max(0, sub - discount);
  const payer = Math.round((total * rate) / 100);
  return { sub, total, payer, patient: total - payer };
}

/** Estimation calculée par la base (quote_estimate) : convention par type de prestation, plafond, gratuité, bon. */
export type Estimate = {
  sub: number; total: number; payer: number; patient: number; payer_name: string | null; rate: number; convention: boolean;
  scheme: string | null; referral_required: boolean; ceiling: number | null; ceiling_left: number | null; capped: number;
  voucher_required: boolean; voucher: string | null; lines: { label: string; kind: string; amount: number; rate: number }[];
};
