// Dispensation journalière par service : besoin du jour de chaque ligne de prescription, plan de cueillette par lot.
import { slotHours } from "@/lib/bedside";

/** Unités galéniques par prise (« 2 comprimés » → 2, « ½ comprimé » → 0,5) ; une dose exprimée en mg ou en ml = 1 unité. */
export function unitsPerDose(dose: string | null): number {
  const d = (dose ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (/^½|^1\/2/.test(d)) return 0.5;
  const m = d.match(/^(\d+(?:[.,]\d+)?)\s*(comprime|cp|gelule|sachet|flacon|ampoule|amp|suppositoire|ovule|dose|bouffee|plaquette|unite|poche)/);
  return m ? Number(m[1].replace(",", ".")) : 1;
}

/** Besoin de la journée : prises du jour × unités par prise (arrondi à l'unité supérieure) ; à la demande = 0 (à ajuster). */
export function dailyNeed(frequency: string | null, dose: string | null): { slots: number[]; perSlot: number; need: number; onDemand: boolean } {
  const slots = slotHours(frequency ?? "");
  const perSlot = unitsPerDose(dose);
  return { slots, perSlot, need: Math.ceil(slots.length * perSlot), onDemand: slots.length === 0 };
}

export type Lot = { id: string; lot_number: string; expiry: string; quantity: number };
/** Lots à prélever pour une quantité, péremption la plus proche d'abord (comme la délivrance). */
export function pickLots(lots: Lot[], qty: number): { picks: { lot: Lot; qty: number }[]; missing: number } {
  const picks: { lot: Lot; qty: number }[] = [];
  let left = qty;
  for (const lot of [...lots].sort((a, b) => a.expiry.localeCompare(b.expiry))) {
    if (left <= 0) break;
    const take = Math.min(left, lot.quantity);
    if (take > 0) { picks.push({ lot, qty: take }); left -= take; }
  }
  return { picks, missing: Math.max(0, left) };
}
