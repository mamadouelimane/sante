// Terminologies de référence : CIM-10 (base), LOINC (src/lib/loinc.ts), ATC (catalogue national +
// groupes ci-dessous) et un sous-ensemble SNOMED CT relié à la CIM-10.
// Le sous-ensemble SNOMED CT est indicatif : il couvre les diagnostics les plus fréquents et doit être
// validé par l'autorité nationale de terminologie ; son usage en production suppose la licence SNOMED.

export const SYS_SNOMED = "http://snomed.info/sct";

export type Equivalence = "equivalent" | "wider" | "narrower" | "inexact";
export type SnomedMap = { icd: string; sct: string; display: string; eq: Equivalence };

/** CIM-10 → SNOMED CT. « wider » : le concept SNOMED est plus large que le code CIM. */
export const ICD_SNOMED: SnomedMap[] = [
  // maladies infectieuses
  { icd: "A00", sct: "63650001", display: "Cholera", eq: "equivalent" },
  { icd: "A01.0", sct: "4834000", display: "Typhoid fever", eq: "equivalent" },
  { icd: "A09", sct: "25374005", display: "Gastroenteritis", eq: "inexact" },
  { icd: "A15.0", sct: "154283005", display: "Pulmonary tuberculosis", eq: "wider" },
  { icd: "A16.2", sct: "154283005", display: "Pulmonary tuberculosis", eq: "wider" },
  { icd: "A35", sct: "76902006", display: "Tetanus", eq: "inexact" },
  { icd: "A53.9", sct: "76272004", display: "Syphilis", eq: "equivalent" },
  { icd: "A54", sct: "15628003", display: "Gonorrhea", eq: "equivalent" },
  { icd: "A82", sct: "14168008", display: "Rabies", eq: "equivalent" },
  { icd: "A90", sct: "38362002", display: "Dengue", eq: "equivalent" },
  { icd: "A95", sct: "16541001", display: "Yellow fever", eq: "equivalent" },
  { icd: "A98.4", sct: "37109004", display: "Ebola virus disease", eq: "equivalent" },
  { icd: "B01", sct: "38907003", display: "Varicella", eq: "equivalent" },
  { icd: "B05", sct: "14189004", display: "Measles", eq: "equivalent" },
  { icd: "B16", sct: "66071002", display: "Viral hepatitis type B", eq: "wider" },
  { icd: "B18.1", sct: "61977001", display: "Chronic type B viral hepatitis", eq: "equivalent" },
  { icd: "B20", sct: "86406008", display: "Human immunodeficiency virus infection", eq: "wider" },
  { icd: "B24", sct: "86406008", display: "Human immunodeficiency virus infection", eq: "equivalent" },
  { icd: "B26", sct: "36989005", display: "Mumps", eq: "equivalent" },
  { icd: "B50.0", sct: "62676009", display: "Plasmodium falciparum malaria", eq: "wider" },
  { icd: "B50.8", sct: "62676009", display: "Plasmodium falciparum malaria", eq: "wider" },
  { icd: "B50.9", sct: "62676009", display: "Plasmodium falciparum malaria", eq: "equivalent" },
  { icd: "B54", sct: "61462000", display: "Malaria", eq: "equivalent" },
  { icd: "B86", sct: "128869009", display: "Scabies", eq: "equivalent" },
  { icd: "U07.1", sct: "840539006", display: "COVID-19", eq: "equivalent" },
  // tumeurs, sang
  { icd: "C50", sct: "254837009", display: "Malignant neoplasm of breast", eq: "equivalent" },
  { icd: "C53", sct: "363354003", display: "Malignant tumor of cervix", eq: "equivalent" },
  { icd: "C61", sct: "399068003", display: "Malignant tumor of prostate", eq: "equivalent" },
  { icd: "D50.9", sct: "87522002", display: "Iron deficiency anemia", eq: "equivalent" },
  { icd: "D57.0", sct: "127040003", display: "Sickle cell-hemoglobin SS disease", eq: "inexact" },
  { icd: "D57.1", sct: "127040003", display: "Sickle cell-hemoglobin SS disease", eq: "inexact" },
  { icd: "D64.9", sct: "271737000", display: "Anemia", eq: "equivalent" },
  // endocrinologie, psychiatrie, neurologie
  { icd: "E10", sct: "46635009", display: "Diabetes mellitus type 1", eq: "equivalent" },
  { icd: "E11", sct: "44054006", display: "Diabetes mellitus type 2", eq: "equivalent" },
  { icd: "E14.9", sct: "73211009", display: "Diabetes mellitus", eq: "equivalent" },
  { icd: "E66.9", sct: "414916001", display: "Obesity", eq: "equivalent" },
  { icd: "E78.5", sct: "55822004", display: "Hyperlipidemia", eq: "equivalent" },
  { icd: "F20.9", sct: "58214004", display: "Schizophrenia", eq: "equivalent" },
  { icd: "F32.9", sct: "35489007", display: "Depressive disorder", eq: "inexact" },
  { icd: "G03.9", sct: "7180009", display: "Meningitis", eq: "equivalent" },
  { icd: "G40.9", sct: "84757009", display: "Epilepsy", eq: "equivalent" },
  { icd: "G43.9", sct: "37796009", display: "Migraine", eq: "equivalent" },
  { icd: "H10.9", sct: "9826008", display: "Conjunctivitis", eq: "equivalent" },
  { icd: "H66.9", sct: "65363002", display: "Otitis media", eq: "equivalent" },
  // cardio-vasculaire, respiratoire
  { icd: "I10", sct: "59621000", display: "Essential hypertension", eq: "equivalent" },
  { icd: "I21.9", sct: "57054005", display: "Acute myocardial infarction", eq: "equivalent" },
  { icd: "I48", sct: "49436004", display: "Atrial fibrillation", eq: "inexact" },
  { icd: "I50.9", sct: "84114007", display: "Heart failure", eq: "equivalent" },
  { icd: "I63.9", sct: "432504007", display: "Cerebral infarction", eq: "equivalent" },
  { icd: "I64", sct: "230690007", display: "Cerebrovascular accident", eq: "equivalent" },
  { icd: "J03.9", sct: "90176007", display: "Tonsillitis", eq: "wider" },
  { icd: "J18.9", sct: "233604007", display: "Pneumonia", eq: "equivalent" },
  { icd: "J20.9", sct: "10509002", display: "Acute bronchitis", eq: "equivalent" },
  { icd: "J44.9", sct: "13645005", display: "Chronic obstructive lung disease", eq: "equivalent" },
  { icd: "J45.9", sct: "195967001", display: "Asthma", eq: "equivalent" },
  // digestif, peau, rein, obstétrique
  { icd: "K25.9", sct: "397825006", display: "Gastric ulcer", eq: "equivalent" },
  { icd: "K27.9", sct: "13200003", display: "Peptic ulcer", eq: "equivalent" },
  { icd: "K29.7", sct: "4556007", display: "Gastritis", eq: "equivalent" },
  { icd: "K35.8", sct: "85189001", display: "Acute appendicitis", eq: "wider" },
  { icd: "L03.9", sct: "128045006", display: "Cellulitis", eq: "equivalent" },
  { icd: "M10.9", sct: "90560007", display: "Gout", eq: "equivalent" },
  { icd: "N17.9", sct: "14669001", display: "Acute renal failure syndrome", eq: "equivalent" },
  { icd: "N18.9", sct: "709044004", display: "Chronic kidney disease", eq: "equivalent" },
  { icd: "N39.0", sct: "68566005", display: "Urinary tract infectious disease", eq: "equivalent" },
  { icd: "O14.9", sct: "398254007", display: "Pre-eclampsia", eq: "equivalent" },
  { icd: "O15.0", sct: "15938005", display: "Eclampsia", eq: "wider" },
  { icd: "P59.9", sct: "387712008", display: "Neonatal jaundice", eq: "equivalent" },
  // symptômes
  { icd: "R05", sct: "49727002", display: "Cough", eq: "equivalent" },
  { icd: "R10.4", sct: "21522001", display: "Abdominal pain", eq: "inexact" },
  { icd: "R50.9", sct: "386661006", display: "Fever", eq: "equivalent" },
  { icd: "R51", sct: "25064002", display: "Headache", eq: "equivalent" },
];

const BY_ICD = new Map<string, SnomedMap>();
for (const m of ICD_SNOMED) BY_ICD.set(m.icd, m);

/** Correspondance SNOMED d'un code CIM-10 ; à défaut du code exact, celle du code à 3 caractères. */
export function snomedForIcd(code: string | null | undefined): SnomedMap | null {
  if (!code) return null;
  const c = code.toUpperCase();
  return BY_ICD.get(c) ?? BY_ICD.get(c.slice(0, 3)) ?? null;
}
export function icdForSnomed(sct: string) {
  return ICD_SNOMED.filter((m) => m.sct === sct);
}

export const EQ_LABEL: Record<Equivalence, string> = {
  equivalent: "équivalent", wider: "SNOMED plus large", narrower: "SNOMED plus précis", inexact: "approché",
};

/** Groupes ATC (niveaux 1 à 3) utiles à l'affichage et au regroupement des consommations. */
export const ATC_GROUPS: Record<string, string> = {
  A: "Voies digestives et métabolisme", B: "Sang et organes hématopoïétiques", C: "Système cardiovasculaire",
  D: "Médicaments dermatologiques", G: "Système génito-urinaire et hormones sexuelles",
  H: "Hormones systémiques (hors hormones sexuelles et insulines)", J: "Anti-infectieux généraux à usage systémique",
  L: "Antinéoplasiques et immunomodulateurs", M: "Muscle et squelette", N: "Système nerveux",
  P: "Antiparasitaires, insecticides et répulsifs", R: "Système respiratoire", S: "Organes sensoriels", V: "Divers",
  A02: "Antiacides et antiulcéreux", A03: "Troubles fonctionnels gastro-intestinaux", A07: "Antidiarrhéiques et anti-infectieux intestinaux",
  A10: "Antidiabétiques", A11: "Vitamines", A12: "Suppléments minéraux",
  B01: "Antithrombotiques", B03: "Antianémiques", B05: "Substituts du sang et solutions de perfusion",
  C01: "Cardiothérapie", C03: "Diurétiques", C07: "Bêtabloquants", C08: "Inhibiteurs calciques",
  C09: "Agents du système rénine-angiotensine", C10: "Hypolipémiants",
  D01: "Antifongiques dermatologiques", D06: "Antibiotiques et chimiothérapie dermatologiques", D08: "Antiseptiques et désinfectants",
  G03: "Hormones sexuelles", H02: "Corticoïdes à usage systémique",
  J01: "Antibactériens à usage systémique", J01C: "Bêtalactamines : pénicillines", J01D: "Autres bêtalactamines (céphalosporines…)",
  J01M: "Quinolones", J02: "Antimycosiques à usage systémique", J04: "Antimycobactériens", J05: "Antiviraux à usage systémique", J07: "Vaccins",
  M01: "Anti-inflammatoires et antirhumatismaux", N01: "Anesthésiques", N02: "Analgésiques", N03: "Antiépileptiques",
  N05: "Psycholeptiques", N06: "Psychoanaleptiques",
  P01: "Antiprotozoaires", P01B: "Antipaludiques", P02: "Anthelminthiques",
  R03: "Médicaments des syndromes obstructifs des voies aériennes", R05: "Toux et rhume", R06: "Antihistaminiques à usage systémique",
  S01: "Médicaments ophtalmologiques",
};

/** « J01CA04 » → chaîne des groupes connus, du plus large au plus précis. */
export function atcPath(code: string | null | undefined) {
  if (!code) return [];
  const c = code.toUpperCase();
  return [1, 3, 4, 5].map((n) => c.slice(0, n)).filter((k, i, a) => k.length <= c.length && a.indexOf(k) === i && ATC_GROUPS[k]).map((k) => ({ code: k, label: ATC_GROUPS[k] }));
}
export const isAtcCode = (s: string) => /^[A-Z]\d{2}[A-Z]{0,2}\d{0,2}$/.test(s.toUpperCase()) && s.length <= 7;
