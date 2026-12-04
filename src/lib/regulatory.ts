export const REG_DOMAIN: Record<string, string> = {
  securite_electrique: "Sécurité électrique", controle_qualite_imagerie: "Contrôle qualité en imagerie", radioprotection: "Radioprotection", etalonnage: "Étalonnage et métrologie",
  incendie: "Sécurité incendie", ascenseur: "Ascenseurs", gaz_medicaux: "Gaz médicaux", groupe_electrogene: "Groupe électrogène", eau: "Qualité de l'eau", climatisation: "Climatisation et traitement d'air", autre: "Autre",
};
export const REG_RESULT: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { conforme: { label: "Conforme", tone: "ok" }, reserves: { label: "Avec réserves", tone: "warn" }, non_conforme: { label: "Non conforme", tone: "danger" } };
