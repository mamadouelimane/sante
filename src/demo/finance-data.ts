import { ASSUREURS, IPMS, MUTUELLES } from "./data";

/* ------------------------------------------------------------ Nomenclature et tarifs (FCFA) */
export type Tariff = { code: string; label: string; cat: string; pub: number; csu: number; ipm: number; prive: number; key?: string };
const T = (code: string, label: string, cat: string, pub: number, k = 1): Tariff => ({ code, label, cat, pub, csu: pub, ipm: Math.round(pub * 1.15 / 100) * 100, prive: Math.round(pub * 1.6 * k / 500) * 500 });
export const TARIFFS: Tariff[] = [
  T("CS", "Consultation de médecine générale", "Consultations", 5000),
  T("CSS", "Consultation spécialisée", "Consultations", 10000),
  T("CSP", "Consultation de professeur", "Consultations", 15000),
  T("CSU", "Consultation d'urgence", "Consultations", 7500),
  T("CPN", "Consultation prénatale", "Consultations", 1000),
  T("JH", "Journée d'hospitalisation (salle commune)", "Hospitalisation", 10000),
  T("JHC", "Journée d'hospitalisation (cabine individuelle)", "Hospitalisation", 25000),
  T("JHV", "Journée d'hospitalisation (VIP)", "Hospitalisation", 50000),
  T("JREA", "Journée de réanimation", "Hospitalisation", 60000),
  T("JNEO", "Journée de néonatologie", "Hospitalisation", 15000),
  T("RX", "Radiographie standard (1 incidence)", "Imagerie", 12000),
  T("ECHO", "Échographie abdominale ou pelvienne", "Imagerie", 15000),
  T("ECHOO", "Échographie obstétricale", "Imagerie", 10000),
  T("TDM", "Scanner sans injection", "Imagerie", 75000),
  T("TDMI", "Scanner avec injection", "Imagerie", 95000),
  T("IRM", "IRM", "Imagerie", 150000),
  T("MAMMO", "Mammographie", "Imagerie", 25000),
  T("NFS", "Numération formule sanguine", "Laboratoire", 6000),
  T("GE", "Goutte épaisse / TDR paludisme", "Laboratoire", 2000),
  T("GLY", "Glycémie", "Laboratoire", 2000),
  T("CREA", "Créatinine", "Laboratoire", 3000),
  T("IONO", "Ionogramme sanguin", "Laboratoire", 8000),
  T("HBA1C", "Hémoglobine glyquée", "Laboratoire", 8000),
  T("CV", "Charge virale VIH", "Laboratoire", 0),
  T("ECG", "Électrocardiogramme", "Explorations", 10000),
  T("ECHOC", "Échographie cardiaque", "Explorations", 30000),
  T("FOGD", "Fibroscopie digestive haute", "Explorations", 40000),
  T("ACC", "Accouchement par voie basse", "Maternité", 25000),
  T("CES", "Césarienne", "Maternité", 0),
  T("APP", "Appendicectomie", "Chirurgie", 200000, 1.3),
  T("HERN", "Cure de hernie inguinale", "Chirurgie", 150000, 1.3),
  T("CHOL", "Cholécystectomie", "Chirurgie", 300000, 1.3),
  T("OSTE", "Ostéosynthèse du fémur", "Chirurgie", 450000, 1.3),
  T("THYR", "Thyroïdectomie", "Chirurgie", 350000, 1.3),
  T("ANES", "Anesthésie générale (forfait)", "Chirurgie", 60000),
  T("PANS", "Pansement simple", "Soins infirmiers", 2000),
  T("PANSC", "Pansement complexe", "Soins infirmiers", 5000),
  T("INJ", "Injection", "Soins infirmiers", 500),
  T("PERF", "Pose de perfusion", "Soins infirmiers", 2500),
  T("DIA", "Séance d'hémodialyse", "Programmes gratuits", 0),
  T("TB", "Traitement antituberculeux", "Programmes gratuits", 0),
  T("ARV", "Traitement antirétroviral", "Programmes gratuits", 0),
  T("CERT", "Certificat médical", "Divers", 5000),
  T("CARN", "Carnet de santé", "Divers", 1000),
  T("AMB", "Transport en ambulance (Dakar)", "Divers", 25000),
];
export const TARIFF_CATS = Array.from(new Set(TARIFFS.map((t) => t.cat)));
export type Grid = "pub" | "csu" | "ipm" | "prive";
export const GRID_LABEL: Record<Grid, string> = { pub: "Tarif public", csu: "Tarif conventionné CSU", ipm: "Tarif IPM", prive: "Tarif assurances privées" };
export const gridOf = (payer: string): Grid => (payer.startsWith("Mutuelle") || payer.startsWith("État") ? "csu" : payer.startsWith("IPM") ? "ipm" : payer.startsWith("Assureur") ? "prive" : "pub");

export const FORFAITS = [
  { code: "F-ACC", label: "Forfait accouchement normal", price: 35000, content: ["Accouchement par voie basse", "2 journées en maternité", "Kit d'accouchement", "Consultation du nouveau-né"] },
  { code: "F-CES", label: "Forfait césarienne (gratuité nationale)", price: 0, content: ["Intervention et anesthésie", "5 journées d'hospitalisation", "Médicaments et consommables", "Remboursé par l'État : 85 000 FCFA"] },
  { code: "F-APP", label: "Forfait appendicectomie", price: 260000, content: ["Intervention et anesthésie", "3 journées d'hospitalisation", "Bilan préopératoire", "Médicaments du séjour"] },
  { code: "F-PALU", label: "Forfait paludisme grave de l'enfant", price: 0, content: ["Artésunate injectable", "Hospitalisation", "Examens", "Gratuité des moins de 5 ans"] },
  { code: "F-BILAN", label: "Bilan de santé complet", price: 45000, content: ["Consultation", "NFS, glycémie, créatinine, bilan lipidique", "ECG", "Radiographie thoracique"] },
];

/* ------------------------------------------------------------ Organismes et conventions */
export const payerGroup = (payer: string) => (payer.startsWith("Mutuelle") ? "SEN-CSU (mutuelles)" : payer.startsWith("IPM") ? "IPM" : payer.startsWith("Assureur") ? "Assurances privées" : payer.startsWith("État") ? "État (gratuités)" : "Patients");
export type Convention = { payer: string; group: string; rate: number; ceiling: string; delay: number; excluded: string; channel: string; contact: string; until: string };
export const CONVENTIONS: Convention[] = [
  ...MUTUELLES.map((m, i) => ({ payer: m, group: "SEN-CSU (mutuelles)", rate: 80, ceiling: "Panier de soins CSU", delay: 60, excluded: "Chirurgie esthétique, lunettes", channel: "Plateforme SEN-CSU (FHIR Claim)", contact: ["Mme Ndiaye", "M. Sarr", "Mme Fall", "M. Gueye", "Mme Sow"][i], until: "31/12/2026" })),
  ...IPMS.map((m, i) => ({ payer: m, group: "IPM", rate: 80, ceiling: `${[1.5, 2, 2, 1.5, 1][i]} M FCFA / an / assuré`, delay: 45, excluded: "Médicaments hors liste", channel: "Bordereau électronique", contact: ["M. Diallo", "Mme Ba", "M. Kane", "Mme Cissé", "M. Thiam"][i], until: "30/06/2027" })),
  ...ASSUREURS.map((m, i) => ({ payer: m, group: "Assurances privées", rate: 90, ceiling: "Selon contrat", delay: 30, excluded: "Selon contrat", channel: "Bordereau électronique + prise en charge préalable", contact: ["Service sinistres", "Service santé", "Gestion tiers payant"][i], until: "31/12/2026" })),
  { payer: "État — Plan Sésame", group: "État (gratuités)", rate: 100, ceiling: "Personnes de 60 ans et plus", delay: 120, excluded: "—", channel: "Agence de la CSU", contact: "Direction des gratuités", until: "—" },
  { payer: "État — gratuité", group: "État (gratuités)", rate: 100, ceiling: "Enfants de moins de 5 ans, césariennes, dialyse", delay: 120, excluded: "—", channel: "Agence de la CSU", contact: "Direction des gratuités", until: "—" },
];

/* ------------------------------------------------------------ Comptabilité (référentiel SYSCOHADA) */
export const ACCOUNTS: Record<string, string> = {
  "4111": "Patients", "4112": "Organismes de tiers payant", "4113": "État — gratuités à rembourser", "4191": "Patients — cautions reçues",
  "5211": "Banque (compte au Trésor)", "5711": "Caisse principale", "5851": "Monnaie électronique — Wave", "5852": "Monnaie électronique — Orange Money", "5853": "Cartes bancaires à encaisser",
  "7061": "Prestations — consultations", "7062": "Prestations — hospitalisation", "7063": "Prestations — actes médico-techniques", "7064": "Prestations — urgences", "7091": "Rabais et avoirs accordés",
};
export const cashAccount = (method: string) => (method === "Wave" ? "5851" : method === "Orange Money" ? "5852" : method === "Carte bancaire" ? "5853" : method === "Caution" ? "4191" : method === "Virement" ? "5211" : "5711");
export const revenueAccount = (kind?: string) => (kind === "Séjour" ? "7062" : kind === "Examens" ? "7063" : kind === "Urgences" ? "7064" : "7061");

export const BUDGET = [
  { title: "Titre 1 — Charges de personnel", voted: 2140, engaged: 1712, paid: 1690 },
  { title: "Titre 2 — Médicaments, réactifs et consommables", voted: 1320, engaged: 1118, paid: 1002 },
  { title: "Titre 3 — Hôtellerie, énergie et fonctionnement", voted: 640, engaged: 471, paid: 430 },
  { title: "Titre 4 — Maintenance des équipements et bâtiments", voted: 310, engaged: 196, paid: 171 },
  { title: "Titre 5 — Investissements", voted: 980, engaged: 512, paid: 398 },
];
export const RECETTES_BUDGET = [
  { title: "Recettes propres — prestations", voted: 2600, done: 2154 },
  { title: "Remboursements tiers payant (CSU, IPM, assurances)", voted: 1450, done: 1012 },
  { title: "Subvention de l'État (fonctionnement)", voted: 2400, done: 1780 },
  { title: "Compensation des gratuités par l'État", voted: 620, done: 318 },
  { title: "Partenaires techniques et financiers", voted: 300, done: 241 },
];
