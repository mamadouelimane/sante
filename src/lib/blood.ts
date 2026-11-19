// Produits sanguins et compatibilité (mêmes règles que la fonction SQL abo_compatible).
export const PRODUCT: Record<string, string> = { ST: "Sang total", CGR: "Culot globulaire (CGR)", PFC: "Plasma frais congelé (PFC)", CP: "Concentré plaquettaire (CP)" };
export const GROUPS = ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"] as const;
export const URGENCY: Record<string, string> = { vitale: "Urgence vitale", urgente: "Urgente (< 2 h)", programmee: "Programmée" };
export const REQ_STATUS: Record<string, { l: string; t: "info" | "warn" | "ok" | "neutral" | "danger" }> = {
  demandee: { l: "Demandée", t: "warn" }, prete: { l: "Poches prêtes", t: "info" }, delivree: { l: "Délivrée", t: "info" }, terminee: { l: "Transfusée", t: "ok" }, annulee: { l: "Annulée", t: "neutral" },
};
export const UNIT_STATUS: Record<string, string> = { disponible: "Disponible", reserve: "Réservée", delivre: "Délivrée", transfuse: "Transfusée", perime: "Périmée", detruit: "Détruite" };

export function compatible(product: string, dAbo: string, dRh: string, rAbo: string, rRh: string) {
  if (product === "ST" || product === "CGR") return (dAbo === "O" || dAbo === rAbo || rAbo === "AB") && (dRh === "-" || rRh === "+");
  if (product === "PFC") return dAbo === "AB" || dAbo === rAbo || rAbo === "O";
  return true;
}
export const ACCESS: Record<string, string> = { fav: "Fistule artério-veineuse", prothese: "Prothèse", catheter_jugulaire: "Cathéter jugulaire", catheter_femoral: "Cathéter fémoral", autre: "Autre" };
export const SHIFT: Record<string, string> = { matin: "Matin", apres_midi: "Après-midi", soir: "Soir" };
export const DAYS = ["", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
