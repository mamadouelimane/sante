export const ACT_CATEGORY: Record<string, string> = { soins: "Soins infirmiers", bloc: "Bloc opératoire", kine: "Kinésithérapie", reanimation: "Réanimation", nutrition: "Nutrition", autre: "Autre" };
export const SOURCE: Record<string, string> = { labo: "Laboratoire", imagerie: "Imagerie", bloc: "Bloc", acte: "Acte" };
export type Act = { id: string; code: string; label: string; category: string; price: number; active: boolean };
