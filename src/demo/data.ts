/* Données de démonstration — entièrement fictives, générées de façon déterministe.
   Aucun patient, aucun soignant réel. */

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261115);
export const pick = <T,>(a: readonly T[], r = R): T => a[Math.floor(r() * a.length)];
export const int = (min: number, max: number, r = R) => Math.floor(r() * (max - min + 1)) + min;

export const PRENOMS_F = ["Aminata", "Fatou", "Awa", "Mariama", "Khady", "Ndèye", "Coumba", "Aïssatou", "Bineta", "Astou", "Rokhaya", "Seynabou", "Adja", "Yacine", "Dieynaba", "Mame Diarra", "Sokhna", "Oumy", "Ramatoulaye", "Fama", "Maimouna", "Penda", "Nafissatou", "Khadidiatou"];
export const PRENOMS_M = ["Mamadou", "Moussa", "Ibrahima", "Cheikh", "Abdoulaye", "Ousmane", "Modou", "Babacar", "Aliou", "Mbaye", "Serigne", "Alioune", "Pape", "Lamine", "Omar", "Souleymane", "Malick", "Boubacar", "El Hadji", "Assane", "Amadou", "Saliou", "Demba", "Ismaïla"];
export const NOMS = ["Diop", "Ndiaye", "Fall", "Sow", "Diallo", "Ba", "Sarr", "Faye", "Gueye", "Mbaye", "Cissé", "Seck", "Kane", "Thiam", "Niang", "Diouf", "Sy", "Touré", "Camara", "Mbengue", "Wade", "Dieng", "Sène", "Sall", "Badji", "Coly", "Diatta", "Ndao", "Lô", "Samb"];
export const QUARTIERS = ["Médina", "Grand Yoff", "Parcelles Assainies", "Pikine", "Guédiawaye", "Ouakam", "Yoff", "HLM", "Sicap Liberté", "Fann", "Point E", "Rufisque", "Keur Massar", "Thiaroye", "Mermoz", "Colobane", "Grand Dakar", "Yeumbeul"];
export const REGIONS = ["Dakar", "Thiès", "Diourbel", "Fatick", "Kaolack", "Kaffrine", "Louga", "Saint-Louis", "Matam", "Tambacounda", "Kédougou", "Kolda", "Sédhiou", "Ziguinchor"] as const;

export type Coverage = "CSU" | "IPM" | "Assurance privée" | "Plan Sésame" | "Gratuité < 5 ans" | "Sans couverture";
export const IPMS = ["IPM Transports Dakar", "IPM Industries du Cap-Vert", "IPM Banques et Assurances", "IPM Commerce Ouest", "IPM BTP Sénégal"];
export const MUTUELLES = ["Mutuelle de santé de Pikine", "Mutuelle de Grand Yoff", "Mutuelle de Guédiawaye", "Mutuelle de Rufisque", "Mutuelle des Parcelles"];
export const ASSUREURS = ["Assureur Atlantique Santé", "Assureur Teranga Vie", "Assureur Baobab Santé"];

export const SERVICES = [
  { id: "urg", name: "Urgences", beds: 18 },
  { id: "med", name: "Médecine interne", beds: 40 },
  { id: "card", name: "Cardiologie", beds: 24 },
  { id: "ped", name: "Pédiatrie", beds: 30 },
  { id: "gyn", name: "Gynécologie-obstétrique", beds: 36 },
  { id: "chir", name: "Chirurgie générale", beds: 32 },
  { id: "rea", name: "Réanimation", beds: 10 },
  { id: "neo", name: "Néonatologie", beds: 16 },
  { id: "inf", name: "Maladies infectieuses", beds: 20 },
  { id: "nephro", name: "Néphrologie et dialyse", beds: 14 },
] as const;
export type ServiceId = (typeof SERVICES)[number]["id"];

export type Staff = { id: string; name: string; role: string; service: ServiceId; phone: string };
export const STAFF: Staff[] = (() => {
  const r = rng(7);
  const out: Staff[] = [];
  const roles: [string, number][] = [["Médecin", 3], ["Infirmier·ère", 4], ["Sage-femme", 0], ["Aide-soignant·e", 2]];
  let n = 1;
  for (const s of SERVICES) {
    for (const [role, count] of roles) {
      const c = role === "Sage-femme" ? (s.id === "gyn" ? 6 : 0) : count;
      for (let i = 0; i < c; i++) {
        const f = r() < 0.5;
        const name = `${f ? pick(PRENOMS_F, r) : pick(PRENOMS_M, r)} ${pick(NOMS, r)}`;
        out.push({ id: `S${String(n++).padStart(3, "0")}`, name: role === "Médecin" ? `Dr ${name}` : name, role, service: s.id, phone: `77 ${int(100, 999, r)} ${int(10, 99, r)} ${int(10, 99, r)}` });
      }
    }
  }
  return out;
})();
export const doctorsOf = (s: ServiceId) => STAFF.filter((x) => x.service === s && x.role === "Médecin");

export type Patient = {
  id: string; ipp: string; firstName: string; lastName: string; sex: "F" | "M"; birth: string; age: number;
  phone: string; quartier: string; region: string; coverage: Coverage; payer: string; coverageRate: number;
  allergies: string[]; conditions: string[]; blood: string; nin?: string;
};

const ALLERGIES = ["Pénicilline", "Sulfamides", "Aspirine", "Iode", "Arachide", "Latex"];
const CONDITIONS = ["Hypertension artérielle", "Diabète de type 2", "Drépanocytose", "Asthme", "Insuffisance rénale chronique", "VIH sous traitement", "Hépatite B", "Épilepsie"];
const BLOOD = ["O+", "O+", "O+", "A+", "A+", "B+", "B+", "AB+", "O-", "A-"];

export function makePatient(i: number, r = R): Patient {
  const sex = r() < 0.52 ? "F" : "M";
  const age = r() < 0.18 ? int(0, 4, r) : r() < 0.25 ? int(5, 17, r) : r() < 0.82 ? int(18, 64, r) : int(65, 92, r);
  const year = 2026 - age;
  const birth = `${year}-${String(int(1, 12, r)).padStart(2, "0")}-${String(int(1, 28, r)).padStart(2, "0")}`;
  let coverage: Coverage = pick(["CSU", "CSU", "CSU", "IPM", "IPM", "Assurance privée", "Sans couverture", "Sans couverture"] as const, r);
  if (age < 5) coverage = "Gratuité < 5 ans";
  else if (age >= 60 && r() < 0.6) coverage = "Plan Sésame";
  const payer = coverage === "CSU" ? pick(MUTUELLES, r) : coverage === "IPM" ? pick(IPMS, r) : coverage === "Assurance privée" ? pick(ASSUREURS, r) : coverage === "Plan Sésame" ? "État — Plan Sésame" : coverage === "Gratuité < 5 ans" ? "État — gratuité" : "Patient";
  const coverageRate = coverage === "CSU" ? 80 : coverage === "IPM" ? 80 : coverage === "Assurance privée" ? 90 : coverage === "Sans couverture" ? 0 : 100;
  const allergies = r() < 0.15 ? [pick(ALLERGIES, r)] : [];
  const conditions = age > 35 && r() < 0.45 ? [pick(CONDITIONS, r)] : r() < 0.08 ? [pick(CONDITIONS, r)] : [];
  return {
    id: `p${i}`, ipp: `P26-${String(10000 + i * 7).padStart(5, "0")}`,
    firstName: sex === "F" ? pick(PRENOMS_F, r) : pick(PRENOMS_M, r), lastName: pick(NOMS, r), sex, birth, age,
    phone: `${pick(["77", "78", "76", "70", "75"], r)} ${int(100, 999, r)} ${int(10, 99, r)} ${int(10, 99, r)}`,
    quartier: pick(QUARTIERS, r), region: r() < 0.8 ? "Dakar" : pick(REGIONS, r), coverage, payer, coverageRate,
    allergies, conditions, blood: pick(BLOOD, r), nin: r() < 0.7 ? `1 ${int(100, 999, r)} ${int(1900, 2026, r)} ${int(10000, 99999, r)}` : undefined,
  };
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName.toUpperCase()}`;

/* ---------- catalogue ---------- */
export const ACTS = [
  { code: "CS", label: "Consultation de médecine générale", price: 5000 },
  { code: "CSS", label: "Consultation spécialisée", price: 10000 },
  { code: "CSU", label: "Consultation d'urgence", price: 7500 },
  { code: "JH", label: "Journée d'hospitalisation (salle commune)", price: 10000 },
  { code: "JHC", label: "Journée d'hospitalisation (cabine)", price: 25000 },
  { code: "JREA", label: "Journée de réanimation", price: 60000 },
  { code: "ECHO", label: "Échographie", price: 15000 },
  { code: "RX", label: "Radiographie thoracique", price: 12000 },
  { code: "TDM", label: "Scanner (TDM)", price: 75000 },
  { code: "ECG", label: "Électrocardiogramme", price: 10000 },
  { code: "ACC", label: "Accouchement par voie basse", price: 25000 },
  { code: "CES", label: "Césarienne", price: 150000 },
  { code: "DIA", label: "Séance d'hémodialyse", price: 0 },
  { code: "APP", label: "Appendicectomie", price: 200000 },
  { code: "PANS", label: "Pansement", price: 2000 },
] as const;

export type LabParam = { name: string; unit: string; min?: number; max?: number };
export const LAB_TESTS: { code: string; name: string; price: number; params: LabParam[]; loinc: string }[] = [
  { code: "NFS", name: "Numération formule sanguine", price: 6000, loinc: "58410-2", params: [{ name: "Hémoglobine", unit: "g/dL", min: 12, max: 16 }, { name: "Globules blancs", unit: "10³/µL", min: 4, max: 10 }, { name: "Plaquettes", unit: "10³/µL", min: 150, max: 400 }] },
  { code: "GE", name: "Goutte épaisse (paludisme)", price: 2000, loinc: "32700-7", params: [{ name: "Densité parasitaire", unit: "/µL", max: 0 }] },
  { code: "GLY", name: "Glycémie à jeun", price: 2000, loinc: "1558-6", params: [{ name: "Glycémie", unit: "g/L", min: 0.7, max: 1.1 }] },
  { code: "CREA", name: "Créatinine", price: 3000, loinc: "2160-0", params: [{ name: "Créatinine", unit: "mg/L", min: 6, max: 12 }] },
  { code: "CRP", name: "Protéine C réactive", price: 5000, loinc: "1988-5", params: [{ name: "CRP", unit: "mg/L", max: 6 }] },
  { code: "TRANS", name: "Transaminases", price: 6000, loinc: "1920-8", params: [{ name: "ASAT", unit: "UI/L", max: 40 }, { name: "ALAT", unit: "UI/L", max: 40 }] },
  { code: "HBA1C", name: "Hémoglobine glyquée", price: 8000, loinc: "4548-4", params: [{ name: "HbA1c", unit: "%", max: 6.5 }] },
  { code: "K", name: "Ionogramme (potassium)", price: 4000, loinc: "2823-3", params: [{ name: "Potassium", unit: "mmol/L", min: 3.5, max: 5 }] },
];

export type Drug = { code: string; name: string; form: string; atc: string; stock: number; min: number; price: number; expiry: string; lot: string; controlled?: boolean };
export const DRUGS: Drug[] = [
  ["PARA", "Paracétamol 500 mg", "comprimé", "N02BE01", 12000, 3000, 25],
  ["AMOX", "Amoxicilline 500 mg", "gélule", "J01CA04", 4200, 2000, 60],
  ["ACT", "Artéméther-luméfantrine 20/120 mg", "comprimé", "P01BF01", 900, 1500, 150],
  ["ARTI", "Artésunate injectable 60 mg", "flacon", "P01BE03", 140, 100, 2500],
  ["CEFT", "Ceftriaxone 1 g injectable", "flacon", "J01DD04", 380, 300, 1200],
  ["MET", "Metformine 850 mg", "comprimé", "A10BA02", 6400, 2000, 40],
  ["INS", "Insuline humaine 100 UI/mL", "flacon", "A10AB01", 85, 60, 6500],
  ["AML", "Amlodipine 5 mg", "comprimé", "C08CA01", 5200, 1500, 50],
  ["OXY", "Ocytocine 10 UI injectable", "ampoule", "H01BB02", 210, 150, 900],
  ["MGSO", "Sulfate de magnésium 50 %", "ampoule", "A12CC02", 90, 100, 1500],
  ["SRO", "Sels de réhydratation orale", "sachet", "A07CA", 3100, 1000, 100],
  ["ZINC", "Zinc 20 mg", "comprimé", "A12CB01", 2400, 800, 30],
  ["MORPH", "Morphine 10 mg injectable", "ampoule", "N02AA01", 60, 40, 1800],
  ["DIAZ", "Diazépam 10 mg injectable", "ampoule", "N05BA01", 75, 50, 700],
  ["FER", "Fer + acide folique", "comprimé", "B03AD", 8800, 3000, 20],
  ["TDF", "Ténofovir/lamivudine/dolutégravir", "comprimé", "J05AR", 1900, 1200, 0],
  ["RHZE", "Rifampicine/isoniazide/pyrazinamide/éthambutol", "comprimé", "J04AM06", 2600, 1000, 0],
  ["SG5", "Sérum glucosé 5 % 500 mL", "poche", "B05BA03", 520, 400, 900],
  ["RL", "Ringer lactate 500 mL", "poche", "B05BB01", 260, 400, 1000],
  ["HEP", "Héparine 5000 UI", "flacon", "B01AB01", 130, 80, 3500],
].map(([code, name, form, atc, stock, min, price], i) => ({
  code: code as string, name: name as string, form: form as string, atc: atc as string, stock: stock as number, min: min as number, price: price as number,
  expiry: `2027-${String((i % 12) + 1).padStart(2, "0")}-15`, lot: `L${2600 + i * 13}`, controlled: code === "MORPH" || code === "DIAZ",
}));
// une alerte de péremption proche pour la démo
DRUGS[4].expiry = "2026-12-05";
DRUGS[10].expiry = "2026-12-20";

/** Interactions et contre-indications simples pour l'aide à la prescription */
export const INTERACTIONS: { a: string; b: string; level: "majeure" | "modérée"; msg: string }[] = [
  { a: "HEP", b: "ASP", level: "majeure", msg: "Risque hémorragique accru" },
  { a: "MGSO", b: "OXY", level: "modérée", msg: "Surveiller la tension et les réflexes" },
  { a: "MET", b: "IODE", level: "majeure", msg: "Arrêter la metformine avant injection d'iode" },
  { a: "AMOX", b: "MET", level: "modérée", msg: "Surveiller la glycémie" },
];

/* ---------- séries mensuelles pour les graphiques ---------- */
export const MONTHS = ["Déc", "Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov"];
export const SERIES = {
  consultations: [6820, 6510, 6390, 6720, 6950, 7120, 7480, 7910, 8240, 7860, 7420, 7650],
  admissions: [1180, 1120, 1090, 1150, 1210, 1240, 1310, 1420, 1510, 1440, 1360, 1395],
  recettes: [318, 302, 296, 311, 327, 334, 352, 371, 389, 368, 351, 362], // millions FCFA
  urgences: [3920, 3810, 3700, 3860, 4010, 4120, 4300, 4590, 4810, 4520, 4280, 4390],
  paludisme: [210, 120, 80, 70, 65, 90, 160, 420, 780, 910, 640, 380],
};
