// Logistique hospitalière : stérilisation, restauration, hygiène des locaux.
export const SET_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  sale: { label: "À stériliser", tone: "warn" }, en_cycle: { label: "En cycle", tone: "info" }, sterile: { label: "Stérile", tone: "ok" },
  utilise: { label: "Utilisée", tone: "neutral" }, retire: { label: "Retirée", tone: "neutral" },
};
export const PROGRAMS = ["134 °C 18 min", "134 °C 5 min", "121 °C 20 min", "Bowie-Dick"];
export const DIETS: Record<string, string> = {
  normal: "Normal", diabetique: "Diabétique", sans_sel: "Sans sel", hypocalorique: "Hypocalorique", mixe: "Mixé",
  liquide: "Liquide", a_jeun: "À jeun", sans_residu: "Sans résidu", enfant: "Enfant",
};
export const MEALS: Record<string, string> = { petit_dejeuner: "Petit-déjeuner", dejeuner: "Déjeuner", diner: "Dîner" };
export const RISK: Record<number, { label: string; tone: "danger" | "warn" | "info" | "neutral" }> = {
  4: { label: "Très haut risque", tone: "danger" }, 3: { label: "Haut risque", tone: "warn" }, 2: { label: "Risque modéré", tone: "info" }, 1: { label: "Risque faible", tone: "neutral" },
};
