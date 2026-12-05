// Espaces de travail des services de soins : pour chaque service (code), les examens de spécialité qui le concernent
// et les outils de l'application propres à son activité. Les services non listés ont l'espace commun.
export type Tool = { href: string; label: string };
export type Space = { specialties: string[]; tools: Tool[] };

const BLOC: Tool[] = [{ href: "/bloc", label: "Programme opératoire" }, { href: "/bloc/preparation", label: "Préparation des opérés" }];
const PEDIA: Tool[] = [{ href: "/pediatrie/hospitalises", label: "Enfants hospitalisés" }, { href: "/pediatrie/vaccination", label: "Vaccination" }, { href: "/pediatrie/malnutrition", label: "Malnutrition" }, { href: "/maternite/pcime", label: "PCIME" }];
const REEDUC: Tool[] = [{ href: "/reeducation", label: "Prises en charge de rééducation" }, { href: "/reeducation/seances", label: "Séances du jour" }];
const MENTAL: Tool[] = [{ href: "/sante-mentale", label: "Santé mentale" }];
const URG: Tool[] = [{ href: "/urgences", label: "Tableau des urgences" }, { href: "/lits", label: "Lits disponibles" }];
const ONCO: Tool[] = [{ href: "/oncologie", label: "Dossiers d'oncologie" }, { href: "/oncologie/hopital-de-jour", label: "Hôpital de jour" }];
const MATER: Tool[] = [{ href: "/maternite", label: "Grossesses suivies" }, { href: "/maternite/salle-naissance", label: "Salle de naissance" }, { href: "/maternite/postnatal", label: "Suites de couches" }, { href: "/maternite/echographies", label: "Échographies obstétricales" }];

export const SPACES: Record<string, Space> = {
  // Médecine
  CEX: { specialties: ["medecine_interne"], tools: [] },
  MI: { specialties: ["medecine_interne", "geriatrie"], tools: [] },
  CAR: { specialties: ["cardiologie"], tools: [] },
  CIR: { specialties: ["cardiologie_interventionnelle", "cardiologie"], tools: BLOC },
  PNE: { specialties: ["pneumologie"], tools: [{ href: "/programmes", label: "Programme tuberculose" }] },
  GAS: { specialties: ["gastro"], tools: [] },
  NEP: { specialties: ["nephrologie"], tools: [{ href: "/dialyse", label: "Hémodialyse" }, { href: "/dialyse/postes", label: "Générateurs" }] },
  NEU: { specialties: ["neurologie"], tools: [] },
  UNV: { specialties: ["neurologie"], tools: [{ href: "/urgences", label: "Alerte AVC aux urgences" }] },
  END: { specialties: ["endocrinologie"], tools: [{ href: "/programmes", label: "File active diabète" }] },
  MIT: { specialties: ["infectiologie"], tools: [{ href: "/surveillance", label: "Surveillance épidémiologique" }] },
  DER: { specialties: ["dermatologie"], tools: [] },
  RHU: { specialties: ["rhumatologie"], tools: [] },
  HEM: { specialties: ["hematologie"], tools: [{ href: "/banque-de-sang", label: "Banque de sang" }] },
  ONC: { specialties: ["palliatifs"], tools: ONCO },
  RTH: { specialties: [], tools: ONCO },
  PSY: { specialties: [], tools: MENTAL },
  PDP: { specialties: [], tools: MENTAL },
  ADD: { specialties: ["addictologie"], tools: MENTAL },
  GER: { specialties: ["geriatrie"], tools: [] },
  MPR: { specialties: [], tools: REEDUC },
  ALL: { specialties: ["allergologie"], tools: [] },
  PAL: { specialties: ["palliatifs", "algologie"], tools: [] },
  MNU: { specialties: ["medecine_nucleaire"], tools: [{ href: "/imagerie", label: "Imagerie" }] },
  GEN: { specialties: ["genetique"], tools: [] },
  MSP: { specialties: ["medecine_sport"], tools: [] },
  MLG: { specialties: [], tools: [{ href: "/deces", label: "Décès et certificats" }, { href: "/morgue", label: "Morgue" }] },
  // Chirurgie
  CGD: { specialties: ["chirurgie_viscerale"], tools: BLOC },
  ORT: { specialties: ["orthopedie"], tools: BLOC },
  CPL: { specialties: ["dermatologie", "grands_brules"], tools: BLOC },
  CPE: { specialties: ["chirurgie_pediatrique"], tools: BLOC },
  CCV: { specialties: ["chirurgie_cardiothoracique"], tools: BLOC },
  CVA: { specialties: ["chirurgie_vasculaire"], tools: BLOC },
  NCH: { specialties: ["neurochirurgie"], tools: BLOC },
  ORL: { specialties: ["orl"], tools: [{ href: "/services-cliniques/ORL/audiogrammes", label: "Audiogrammes" }, ...BLOC] },
  OPH: { specialties: ["ophtalmologie"], tools: [{ href: "/services-cliniques/OPH/lunettes", label: "Ordonnances de lunettes" }, { href: "/services-cliniques/OPH/glaucome", label: "Suivi des glaucomes" }, { href: "/services-cliniques/OPH/cataracte", label: "Chirurgie de la cataracte" }, { href: "/services-cliniques/OPH/retinopathie", label: "Dépistage de la rétinopathie diabétique" }, ...BLOC] },
  ODO: { specialties: ["odontologie"], tools: [{ href: "/services-cliniques/ODO/odontogramme", label: "Schéma dentaire" }] },
  SMF: { specialties: ["maxillo_faciale", "odontologie"], tools: [{ href: "/services-cliniques/SMF/odontogramme", label: "Schéma dentaire" }, ...BLOC] },
  URO: { specialties: ["urologie"], tools: BLOC },
  CCA: { specialties: [], tools: [...BLOC, ...ONCO] },
  CEB: { specialties: ["endocrinologie"], tools: BLOC },
  UCA: { specialties: [], tools: [{ href: "/bloc/ambulatoire", label: "Chirurgie ambulatoire" }, ...BLOC] },
  TRE: { specialties: ["transplantation", "nephrologie"], tools: [{ href: "/dialyse", label: "Hémodialyse" }, ...BLOC] },
  // Mère et enfant
  GYN: { specialties: ["gynecologie"], tools: MATER },
  GRS: { specialties: ["gynecologie"], tools: MATER },
  SEN: { specialties: ["gynecologie"], tools: ONCO },
  PMA: { specialties: ["gynecologie"], tools: [] },
  SMI: { specialties: [], tools: [{ href: "/maternite/planification", label: "Planification familiale" }, { href: "/pediatrie/vaccination", label: "Vaccination" }, { href: "/maternite", label: "Consultations prénatales" }] },
  NEO: { specialties: ["neonatologie"], tools: [{ href: "/maternite/neonatologie", label: "Néonatologie" }, { href: "/maternite/kangourou", label: "Méthode kangourou" }] },
  PED: { specialties: [], tools: PEDIA },
  PDS: { specialties: ["hematologie", "nephrologie", "cardiologie"], tools: PEDIA },
  // Urgences et soins critiques
  URG: { specialties: [], tools: URG },
  URP: { specialties: [], tools: [...URG, ...PEDIA.slice(0, 1)] },
  UGO: { specialties: ["gynecologie"], tools: [...URG, { href: "/maternite/salle-naissance", label: "Salle de naissance" }] },
  DCH: { specialties: [], tools: URG },
  REA: { specialties: ["anesthesie"], tools: [{ href: "/lits", label: "Lits de réanimation" }] },
  RPN: { specialties: ["neonatologie"], tools: [{ href: "/maternite/neonatologie", label: "Néonatologie" }, { href: "/pediatrie/hospitalises", label: "Enfants hospitalisés" }] },
  USIC: { specialties: ["cardiologie"], tools: [{ href: "/lits", label: "Lits" }] },
  ANE: { specialties: ["anesthesie"], tools: [{ href: "/bloc/preparation", label: "Consultations d'anesthésie" }, { href: "/bloc/sspi", label: "Salle de réveil" }] },
  CGB: { specialties: ["grands_brules", "dermatologie"], tools: BLOC },
  // Plateau, rééducation, santé publique
  EXP: { specialties: ["gastro", "pneumologie"], tools: [] },
  ENE: { specialties: ["neurologie"], tools: [] },
  KTC: { specialties: ["cardiologie_interventionnelle"], tools: BLOC },
  KIN: { specialties: [], tools: REEDUC },
  ORP: { specialties: [], tools: REEDUC },
  ERG: { specialties: [], tools: REEDUC },
  PSM: { specialties: [], tools: REEDUC },
  APP: { specialties: ["orthopedie"], tools: REEDUC },
  DIE: { specialties: ["endocrinologie"], tools: [{ href: "/restauration", label: "Régimes et repas" }, { href: "/pediatrie/malnutrition", label: "Malnutrition" }] },
  PCL: { specialties: [], tools: MENTAL },
  HAD: { specialties: [], tools: [{ href: "/suivi-communautaire", label: "Suivi à domicile" }, { href: "/telesante", label: "Téléconsultation" }] },
  CDT: { specialties: ["infectiologie"], tools: [{ href: "/programmes", label: "Programmes VIH, tuberculose, hépatites" }] },
  CTE: { specialties: ["infectiologie"], tools: [{ href: "/surveillance", label: "Surveillance épidémiologique" }, { href: "/hygiene", label: "Hygiène" }] },
  MTR: { specialties: ["travail"], tools: [] },
};

/** Natures de service qui ont un espace de soins. */
export const CARE_KINDS = ["clinique", "chirurgie", "mere_enfant", "critique", "ambulatoire"];
export const CARE_CODES_EXTRA = ["EXP", "ENE", "KTC"];
export const SERVICE_ROLES: ("admin" | "medecin" | "infirmier" | "direction" | "qualite" | "accueil")[] = ["admin", "medecin", "infirmier", "direction", "qualite", "accueil"];
