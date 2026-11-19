export const FP_METHOD: Record<string, { label: string; unit: string }> = {
  coc: { label: "Pilule combinée", unit: "plaquette(s)" }, pop: { label: "Pilule progestative", unit: "plaquette(s)" },
  dmpa_im: { label: "Injectable (DMPA-IM, 3 mois)", unit: "dose(s)" }, dmpa_sc: { label: "Injectable auto-administrable (DMPA-SC)", unit: "dose(s)" },
  implant_3: { label: "Implant 3 ans", unit: "implant" }, implant_5: { label: "Implant 5 ans", unit: "implant" }, diu: { label: "DIU au cuivre", unit: "DIU" },
  condom_m: { label: "Préservatif masculin", unit: "unité(s)" }, condom_f: { label: "Préservatif féminin", unit: "unité(s)" },
  mama: { label: "Allaitement maternel exclusif (MAMA)", unit: "—" }, collier: { label: "Collier du cycle", unit: "collier" },
  ligature: { label: "Ligature des trompes", unit: "—" }, vasectomie: { label: "Vasectomie", unit: "—" }, urgence: { label: "Contraception d'urgence", unit: "dose(s)" },
};
export const FP_KIND: Record<string, string> = { nouvelle: "Nouvelle utilisatrice", renouvellement: "Renouvellement", changement: "Changement de méthode", arret: "Arrêt", conseil: "Counseling seul" };
