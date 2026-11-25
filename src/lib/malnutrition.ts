// Lot 113 : prise en charge intégrée de la malnutrition aiguë (OMS 2013, PCIMA Sénégal).
export const CLASS: Record<string, { label: string; program: string; tone: "danger" | "warn" | "info" }> = {
  mas_compliquee: { label: "MAS compliquée", program: "URENI (hospitalisation) : F-75 puis F-100, antibiotique, surveillance de l'hypoglycémie et de l'hypothermie", tone: "danger" },
  mas: { label: "MAS sans complication", program: "URENAS (ambulatoire) : ATPE à domicile, visite hebdomadaire, amoxicilline", tone: "warn" },
  mam: { label: "MAM", program: "URENAM : farine enrichie, éducation nutritionnelle, visite toutes les 2 semaines", tone: "info" },
};
export const OUTCOME: Record<string, string> = { en_cours: "En cours", gueri: "Guéri", abandon: "Abandon", deces: "Décès", non_repondant: "Non-répondant", transfere: "Transféré" };
