// Référentiel LOINC des examens courants des laboratoires sénégalais (hôpitaux, centres de santé).
// Les codes proposés automatiquement sont des suggestions : le biologiste les valide dans
// Paramètres › Examens labo avant qu'ils ne soient transmis (FHIR, dossier patient partagé).

export type Loinc = { code: string; label: string; unit?: string; keys: string[] };

export const LOINC: Loinc[] = [
  // ---- hématologie
  { code: "718-7", label: "Hémoglobine (sang)", unit: "g/dL", keys: ["hemoglobine", "hb", "hgb", "taux d hemoglobine"] },
  { code: "4544-3", label: "Hématocrite (sang, automate)", unit: "%", keys: ["hematocrite", "ht", "hct"] },
  { code: "6690-2", label: "Leucocytes (sang, automate)", unit: "10*3/uL", keys: ["leucocytes", "globules blancs", "gb", "wbc"] },
  { code: "789-8", label: "Hématies (sang, automate)", unit: "10*6/uL", keys: ["hematies", "globules rouges", "gr", "rbc", "erythrocytes"] },
  { code: "777-3", label: "Plaquettes (sang, automate)", unit: "10*3/uL", keys: ["plaquettes", "plt", "thrombocytes"] },
  { code: "787-2", label: "Volume globulaire moyen (VGM)", unit: "fL", keys: ["vgm", "mcv", "volume globulaire moyen"] },
  { code: "785-6", label: "Teneur corpusculaire moyenne en hémoglobine (TCMH)", unit: "pg", keys: ["tcmh", "mch"] },
  { code: "786-4", label: "Concentration corpusculaire moyenne en hémoglobine (CCMH)", unit: "g/dL", keys: ["ccmh", "mchc"] },
  { code: "751-8", label: "Polynucléaires neutrophiles (nombre)", unit: "10*3/uL", keys: ["neutrophiles", "pnn", "polynucleaires neutrophiles"] },
  { code: "731-0", label: "Lymphocytes (nombre)", unit: "10*3/uL", keys: ["lymphocytes", "lympho"] },
  { code: "17849-1", label: "Réticulocytes (% des hématies)", unit: "%", keys: ["reticulocytes"] },
  { code: "4537-7", label: "Vitesse de sédimentation (Westergren)", unit: "mm/h", keys: ["vs", "vitesse de sedimentation", "sedimentation"] },
  { code: "882-1", label: "Groupe sanguin ABO et Rhésus", keys: ["groupe sanguin", "groupage", "abo", "groupe rhesus", "groupe sanguin rhesus"] },
  { code: "5902-2", label: "Temps de Quick (TP)", unit: "s", keys: ["tp", "temps de quick", "taux de prothrombine", "quick"] },
  { code: "6301-6", label: "INR", keys: ["inr"] },
  { code: "3173-2", label: "Temps de céphaline activée (TCA)", unit: "s", keys: ["tca", "tck", "temps de cephaline"] },
  { code: "4548-4", label: "Hémoglobine glyquée (HbA1c)", unit: "%", keys: ["hba1c", "hemoglobine glyquee", "glyquee"] },
  { code: "24467-3", label: "Lymphocytes T CD4 (nombre)", unit: "/uL", keys: ["cd4", "lymphocytes cd4", "taux de cd4"] },
  // ---- biochimie
  { code: "2345-7", label: "Glucose (sérum/plasma)", unit: "mg/dL", keys: ["glycemie", "glucose", "glycemie a jeun"] },
  { code: "2339-0", label: "Glucose (sang total, capillaire)", unit: "mg/dL", keys: ["glycemie capillaire", "dextro"] },
  { code: "2160-0", label: "Créatinine (sérum/plasma)", unit: "mg/dL", keys: ["creatinine", "creatininemie", "creat"] },
  { code: "3091-6", label: "Urée (sérum/plasma)", unit: "mg/dL", keys: ["uree", "azotemie", "uremie"] },
  { code: "1742-6", label: "ALAT (transaminase ALT)", unit: "U/L", keys: ["alat", "alt", "sgpt", "tgp"] },
  { code: "1920-8", label: "ASAT (transaminase AST)", unit: "U/L", keys: ["asat", "ast", "sgot", "tgo"] },
  { code: "6768-6", label: "Phosphatases alcalines", unit: "U/L", keys: ["phosphatases alcalines", "pal"] },
  { code: "2324-2", label: "Gamma-glutamyltransférase (GGT)", unit: "U/L", keys: ["ggt", "gamma gt", "gamma glutamyl transferase"] },
  { code: "1975-2", label: "Bilirubine totale", unit: "mg/dL", keys: ["bilirubine totale", "bilirubine"] },
  { code: "1968-7", label: "Bilirubine directe (conjuguée)", unit: "mg/dL", keys: ["bilirubine directe", "bilirubine conjuguee"] },
  { code: "2951-2", label: "Sodium (sérum/plasma)", unit: "mmol/L", keys: ["sodium", "na", "natremie"] },
  { code: "2823-3", label: "Potassium (sérum/plasma)", unit: "mmol/L", keys: ["potassium", "k", "kaliemie"] },
  { code: "2075-0", label: "Chlorures (sérum/plasma)", unit: "mmol/L", keys: ["chlore", "chlorures", "cl", "chloremie"] },
  { code: "17861-6", label: "Calcium (sérum/plasma)", unit: "mg/dL", keys: ["calcium", "calcemie", "ca"] },
  { code: "19123-9", label: "Magnésium (sérum/plasma)", unit: "mg/dL", keys: ["magnesium", "magnesemie", "mg"] },
  { code: "2777-1", label: "Phosphore (sérum/plasma)", unit: "mg/dL", keys: ["phosphore", "phosphatemie", "phosphate"] },
  { code: "2093-3", label: "Cholestérol total", unit: "mg/dL", keys: ["cholesterol total", "cholesterol"] },
  { code: "2085-9", label: "Cholestérol HDL", unit: "mg/dL", keys: ["hdl", "cholesterol hdl", "hdl cholesterol"] },
  { code: "2089-1", label: "Cholestérol LDL", unit: "mg/dL", keys: ["ldl", "cholesterol ldl", "ldl cholesterol"] },
  { code: "2571-8", label: "Triglycérides", unit: "mg/dL", keys: ["triglycerides", "tg"] },
  { code: "2885-2", label: "Protéines totales (sérum/plasma)", unit: "g/dL", keys: ["proteines totales", "protidemie", "proteines"] },
  { code: "1751-7", label: "Albumine (sérum/plasma)", unit: "g/dL", keys: ["albumine", "albuminemie"] },
  { code: "3084-1", label: "Acide urique", unit: "mg/dL", keys: ["acide urique", "uricemie"] },
  { code: "1988-5", label: "Protéine C réactive (CRP)", unit: "mg/L", keys: ["crp", "proteine c reactive"] },
  { code: "2532-0", label: "Lactate déshydrogénase (LDH)", unit: "U/L", keys: ["ldh", "lactate deshydrogenase"] },
  { code: "2157-6", label: "Créatine kinase (CPK)", unit: "U/L", keys: ["cpk", "ck", "creatine kinase"] },
  { code: "1798-8", label: "Amylase", unit: "U/L", keys: ["amylase", "amylasemie"] },
  { code: "3040-3", label: "Lipase", unit: "U/L", keys: ["lipase", "lipasemie"] },
  { code: "10839-9", label: "Troponine I cardiaque", unit: "ng/mL", keys: ["troponine", "troponine i"] },
  { code: "2276-4", label: "Ferritine", unit: "ng/mL", keys: ["ferritine", "ferritinemie"] },
  { code: "2498-4", label: "Fer sérique", unit: "ug/dL", keys: ["fer serique", "fer", "sideremie"] },
  { code: "3016-3", label: "TSH (thyréostimuline)", unit: "m[IU]/L", keys: ["tsh", "thyreostimuline"] },
  { code: "2857-1", label: "PSA (antigène prostatique spécifique)", unit: "ng/mL", keys: ["psa", "antigene prostatique"] },
  { code: "21198-7", label: "Bêta-hCG plasmatique (dosage)", unit: "m[IU]/mL", keys: ["beta hcg", "bhcg", "hcg plasmatique"] },
  { code: "2106-3", label: "Test de grossesse urinaire", keys: ["test de grossesse", "tdg", "hcg urinaire"] },
  // ---- sérologies, virologie
  { code: "75622-1", label: "VIH 1 et 2 (anticorps et antigène p24)", keys: ["vih", "hiv", "serologie vih", "test vih", "depistage vih"] },
  { code: "20447-9", label: "Charge virale VIH-1 (ARN)", unit: "{copies}/mL", keys: ["charge virale", "charge virale vih", "cv vih"] },
  { code: "5196-1", label: "Antigène HBs (hépatite B)", keys: ["aghbs", "ag hbs", "antigene hbs", "hepatite b", "hbs"] },
  { code: "16128-1", label: "Anticorps anti-VHC (hépatite C)", keys: ["vhc", "hcv", "hepatite c", "anti vhc"] },
  { code: "20507-0", label: "Syphilis — RPR", keys: ["rpr", "syphilis", "vdrl"] },
  // ---- parasitologie, bactériologie
  { code: "32700-7", label: "Goutte épaisse / frottis (paludisme)", keys: ["goutte epaisse", "ge", "frottis sanguin", "paludisme microscopie", "plasmodium"] },
  { code: "70569-9", label: "Test de diagnostic rapide du paludisme (antigène Plasmodium)", keys: ["tdr", "tdr paludisme", "test rapide paludisme", "paludisme"] },
  { code: "11545-1", label: "Bacilloscopie (coloration acido-alcoolo-résistante)", keys: ["bacilloscopie", "baar", "ziehl", "crachats baar"] },
  { code: "600-7", label: "Hémoculture (bactéries identifiées)", keys: ["hemoculture"] },
  { code: "630-4", label: "Uroculture (bactéries identifiées)", keys: ["uroculture", "ecbu culture", "ecbu"] },
  { code: "10704-5", label: "Examen parasitologique des selles", keys: ["kaop", "selles", "parasitologie des selles", "examen parasitologique des selles"] },
  // ---- urines (bandelette)
  { code: "5804-0", label: "Protéines urinaires (bandelette)", keys: ["proteinurie", "proteines urinaires", "albuminurie"] },
  { code: "5792-7", label: "Glucose urinaire (bandelette)", keys: ["glycosurie", "glucose urinaire"] },
  { code: "5803-2", label: "pH urinaire (bandelette)", keys: ["ph urinaire", "ph"] },
  { code: "5811-5", label: "Densité urinaire (bandelette)", keys: ["densite urinaire", "densite"] },
  { code: "5794-3", label: "Sang dans les urines (bandelette)", keys: ["hematurie", "sang urinaire"] },
  { code: "5799-2", label: "Leucocytes urinaires (bandelette)", keys: ["leucocyturie", "leucocytes urinaires"] },
  { code: "5802-4", label: "Nitrites urinaires (bandelette)", keys: ["nitrites"] },
];

const BY_CODE = new Map(LOINC.map((l) => [l.code, l]));
export const loincByCode = (code: string | null | undefined) => (code ? BY_CODE.get(code) ?? null : null);
export const isLoincCode = (s: string) => /^\d{1,7}-\d$/.test(s);

/** Chiffre de contrôle LOINC (algorithme mod 10) : détecte les fautes de frappe. */
export function loincCheckOk(code: string) {
  const m = /^(\d{1,7})-(\d)$/.exec(code);
  if (!m) return false;
  const digits = m[1].split("").reverse().map(Number);
  let sum = 0;
  digits.forEach((d, i) => {
    if (i % 2 === 0) { const x = d * 2; sum += x > 9 ? x - 9 : x; } else sum += d;
  });
  return (10 - (sum % 10)) % 10 === Number(m[2]);
}

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Code proposé pour un paramètre (nom du paramètre, puis nom de l'examen). */
export function suggestLoinc(param: string, test = ""): Loinc | null {
  const p = norm(param), t = norm(test);
  for (const s of [p, `${t} ${p}`.trim()]) {
    const exact = LOINC.find((l) => l.keys.includes(s));
    if (exact) return exact;
  }
  // mots-clés de plusieurs lettres contenus dans le libellé (le plus long gagne)
  let best: Loinc | null = null, len = 0;
  for (const l of LOINC) for (const k of l.keys) {
    if (k.length < 4) continue;
    if ((` ${p} `.includes(` ${k} `) || (p === "resultat" && ` ${t} `.includes(` ${k} `))) && k.length > len) { best = l; len = k.length; }
  }
  return best;
}
