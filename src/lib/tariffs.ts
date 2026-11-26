export const VISIT_TYPE: Record<string, string> = {
  premiere: "Consultation (1re visite)", controle: "Consultation de contrôle", urgence: "Consultation d'urgence", teleconsultation: "Téléconsultation",
  domicile: "Visite à domicile", pre_anesthesique: "Consultation pré-anesthésique", prenatale: "Consultation prénatale", certificat: "Visite et certificat médical",
};
export const LEVEL: Record<string, string> = { generaliste: "Généraliste", specialiste: "Spécialiste", professeur: "Professeur / chef de service" };
export const LAB_CATEGORY: Record<string, string> = {
  biochimie: "Biochimie", hematologie: "Hématologie", immunologie: "Immunologie et sérologie", microbiologie: "Bactériologie", parasitologie: "Parasitologie et mycologie",
  hormonologie: "Hormonologie", biologie_moleculaire: "Biologie moléculaire", anatomopathologie: "Anatomie pathologique", autre: "Autres analyses",
};
export const SURCHARGE: Record<string, string> = { nuit: "Nuit", weekend: "Week-end", ferie: "Jour férié", urgence: "Urgence" };
