// Programmes de soins des spécialités (sur le modèle de l'ophtalmologie : glaucome, cataracte, rétinopathie).
//  - suivi     : maladie chronique, cibles fixées par le médecin pour chaque patient, mesures datées, visites en retard ;
//  - parcours  : intervention suivie de l'inscription au résultat, avec techniques et complications ;
//  - depistage : population repérée dans le dossier (diagnostics CIM-10, âge, sexe) et examen attendu à intervalle régulier.
// Les seuils de classement des résultats sont des échelles cliniques publiées (Rankin, IPSS, CTCAE…) ; aucune cible n'est imposée.

export type Tone = "ok" | "warn" | "danger" | "neutral";
export type Metric = { key: string; label: string; unit: string; goal: "max" | "min"; source?: { form: string; path: string } };
export type Band = { from?: number; upTo?: number; label: string; tone: Tone };
export type Outcome = { label: string; unit?: string; choices?: { value: string; label: string; tone: Tone }[]; bands?: Band[]; delayDays: number };
export type Followup = { kind: "suivi"; key: string; title: string; summary: string; metrics: Metric[]; months: number; treatmentHint?: string };
export type Pathway = { kind: "parcours"; key: string; title: string; summary: string; procedure: string; sides?: Record<string, string>; pre?: { label: string; unit?: string };
  techniques: Record<string, string>; complications: Record<string, string>; outcome: Outcome };
export type Screening = { kind: "depistage"; key: string; title: string; summary: string;
  population: { label: string; icd?: string[]; minAge?: number; maxAge?: number; maxAgeMonths?: number; sex?: "F" | "M" };
  evidence: { label: string; forms?: { form: string; field?: string }[]; lab?: string[]; imaging?: string[] }; months: number | null };
export type Program = Followup | Pathway | Screening;

const SIDES = { droite: "Droite", gauche: "Gauche" };
const SIDES_BI = { droite: "Droite", gauche: "Gauche", bilaterale: "Bilatérale" };
const SIMPLE: Outcome["choices"] = [{ value: "simples", label: "Suites simples", tone: "ok" }, { value: "mineure", label: "Complication mineure", tone: "warn" }, { value: "reprise", label: "Réintervention", tone: "danger" }];
const RANKIN: Band[] = [{ upTo: 2, label: "Autonome (Rankin 0 à 2)", tone: "ok" }, { from: 3, upTo: 3, label: "Handicap modéré (Rankin 3)", tone: "warn" }, { from: 4, label: "Handicap sévère ou décès (Rankin 4 à 6)", tone: "danger" }];

const P: Program[] = [
  // ---------------------------------------------------------------- médecine
  { kind: "suivi", key: "hta", title: "Hypertension artérielle", summary: "Pression artérielle de chaque visite face à la cible du patient", months: 3, treatmentHint: "Antihypertenseurs",
    metrics: [{ key: "pas", label: "Systolique", unit: "mmHg", goal: "max", source: { form: "cardio_hta", path: "data.pas" } }, { key: "pad", label: "Diastolique", unit: "mmHg", goal: "max", source: { form: "cardio_hta", path: "data.pad" } }] },
  { kind: "suivi", key: "insuffisance_cardiaque", title: "Insuffisance cardiaque", summary: "Fraction d'éjection et poids (rétention hydrosodée)", months: 3,
    metrics: [{ key: "fevg", label: "FEVG", unit: "%", goal: "min", source: { form: "cardio_echo", path: "data.fevg" } }, { key: "poids", label: "Poids", unit: "kg", goal: "max" }] },
  { kind: "depistage", key: "fa_anticoagulation", title: "Fibrillation atriale : réévaluation annuelle", summary: "Risque embolique et hémorragique (CHA₂DS₂-VASc, HAS-BLED) revu chaque année", months: 12,
    population: { label: "Patients en fibrillation atriale (I48)", icd: ["I48"] }, evidence: { label: "Évaluation de la fibrillation atriale", forms: [{ form: "cardio_fa" }] } },
  { kind: "parcours", key: "angioplastie", title: "Coronarographie et angioplastie", summary: "Geste, complications et succès angiographique", procedure: "Coronarographie ou angioplastie",
    techniques: { stent_actif: "Angioplastie avec stent actif", stent_nu: "Angioplastie avec stent nu", ballon: "Ballon seul", diagnostique: "Coronarographie diagnostique" },
    complications: { hematome: "Hématome au point de ponction", dissection: "Dissection coronaire", occlusion: "Occlusion aiguë", infarctus: "Infarctus péri-procédural", avc: "AVC", rein: "Insuffisance rénale aiguë (contraste)", deces: "Décès" },
    outcome: { label: "Résultat angiographique", delayDays: 0, choices: [{ value: "succes", label: "Succès (flux TIMI 3, sténose résiduelle faible)", tone: "ok" }, { value: "partiel", label: "Succès partiel", tone: "warn" }, { value: "echec", label: "Échec", tone: "danger" }] } },
  { kind: "suivi", key: "bpco", title: "BPCO", summary: "Fonction respiratoire (VEMS) et exacerbations", months: 6,
    metrics: [{ key: "vems", label: "VEMS", unit: "% théorique", goal: "min", source: { form: "pneumo_spirometrie", path: "data.vems_pct_theorique" } }, { key: "exacerbations", label: "Exacerbations depuis la dernière visite", unit: "", goal: "max" }] },
  { kind: "suivi", key: "asthme", title: "Asthme", summary: "Contrôle de l'asthme (questionnaire ACT, contrôlé à partir de 20)", months: 3,
    metrics: [{ key: "act", label: "Score ACT", unit: "/25", goal: "min", source: { form: "pneumo_act", path: "results.act" } }] },
  { kind: "depistage", key: "tb_vih", title: "Tuberculose : test VIH", summary: "Tout patient tuberculeux connaît son statut VIH", months: 12,
    population: { label: "Patients tuberculeux (A15 à A19)", icd: ["A15", "A16", "A17", "A18", "A19"] }, evidence: { label: "Test VIH au laboratoire", lab: ["%VIH%", "%HIV%"] } },
  { kind: "suivi", key: "cirrhose", title: "Cirrhose", summary: "Score de Child-Pugh et complications", months: 6, metrics: [{ key: "child_pugh", label: "Child-Pugh", unit: "points", goal: "max" }, { key: "albumine", label: "Albumine", unit: "g/L", goal: "min" }] },
  { kind: "depistage", key: "chc", title: "Cirrhose : échographie hépatique semestrielle", summary: "Dépistage du carcinome hépatocellulaire tous les six mois", months: 6,
    population: { label: "Cirrhose (K74, K70.3)", icd: ["K74", "K70.3"] }, evidence: { label: "Échographie abdominale ou hépatique", imaging: ["%abdom%", "%foie%", "%hépat%"] } },
  { kind: "parcours", key: "endoscopie", title: "Endoscopie digestive", summary: "Examen, complications et qualité (examen complet)", procedure: "Endoscopie",
    techniques: { fogd: "Fibroscopie œso-gastro-duodénale", coloscopie: "Coloscopie", ligature: "Ligature de varices œsophagiennes", polypectomie: "Polypectomie", cpre: "CPRE" },
    complications: { perforation: "Perforation", hemorragie: "Hémorragie", sedation: "Complication de la sédation", pancreatite: "Pancréatite (CPRE)" },
    outcome: { label: "Qualité de l'examen", delayDays: 0, choices: [{ value: "complet", label: "Complet, conclusion posée", tone: "ok" }, { value: "incomplet", label: "Incomplet", tone: "warn" }, { value: "echec", label: "Échec", tone: "danger" }] } },
  { kind: "suivi", key: "mrc", title: "Maladie rénale chronique", summary: "Débit de filtration, albuminurie et pression artérielle", months: 3,
    metrics: [{ key: "dfg", label: "DFG", unit: "mL/min/1,73 m²", goal: "min", source: { form: "nephro_mrc", path: "data.dfg" } }, { key: "albuminurie", label: "Albuminurie", unit: "mg/g", goal: "max", source: { form: "nephro_mrc", path: "data.albuminurie" } }, { key: "pas", label: "Systolique", unit: "mmHg", goal: "max" }] },
  { kind: "depistage", key: "rein_diabete_hta", title: "Diabétiques et hypertendus : fonction rénale annuelle", summary: "Créatinine au moins une fois par an", months: 12,
    population: { label: "Diabète (E10 à E14) ou hypertension (I10 à I15)", icd: ["E10", "E11", "E12", "E13", "E14", "I10", "I11", "I12", "I13", "I15"] }, evidence: { label: "Créatinine au laboratoire", lab: ["%créatinin%", "%creatinin%"] } },
  { kind: "suivi", key: "greffe_rein", title: "Greffe rénale", summary: "Créatinine du greffon face à la valeur de référence", months: 1,
    metrics: [{ key: "creatinine", label: "Créatinine", unit: "µmol/L", goal: "max", source: { form: "tx_suivi_rein", path: "data.creat_actuelle" } }] },
  { kind: "suivi", key: "epilepsie", title: "Épilepsie", summary: "Fréquence des crises sous traitement", months: 3,
    metrics: [{ key: "crises", label: "Crises par mois", unit: "", goal: "max", source: { form: "neuro_epilepsie", path: "data.crises_par_mois" } }] },
  { kind: "parcours", key: "thrombolyse", title: "AVC : thrombolyse et thrombectomie", summary: "Délai, hémorragie et autonomie à trois mois", procedure: "Revascularisation de l'AVC", pre: { label: "NIHSS à l'entrée" },
    techniques: { thrombolyse: "Thrombolyse intraveineuse", thrombectomie: "Thrombectomie", les_deux: "Thrombolyse et thrombectomie" },
    complications: { hemorragie: "Hémorragie intracrânienne symptomatique", angioedeme: "Angio-œdème", hemorragie_ext: "Hémorragie extracrânienne", deces: "Décès" },
    outcome: { label: "Score de Rankin à 3 mois", unit: "0 à 6", delayDays: 90, bands: RANKIN } },
  { kind: "suivi", key: "diabete", title: "Diabète", summary: "Équilibre glycémique (HbA1c) face à la cible du patient", months: 3, treatmentHint: "Metformine, insuline…",
    metrics: [{ key: "hba1c", label: "HbA1c", unit: "%", goal: "max", source: { form: "diabete_suivi", path: "data.hba1c" } }, { key: "poids", label: "Poids", unit: "kg", goal: "max" }] },
  { kind: "depistage", key: "bilan_diabete", title: "Diabète : bilan annuel (pied, rein, lipides)", summary: "Examen des pieds au monofilament, microalbuminurie et bilan lipidique chaque année", months: 12,
    population: { label: "Patients diabétiques (E10 à E14)", icd: ["E10", "E11", "E12", "E13", "E14"] }, evidence: { label: "Formulaire « Suivi du diabète »", forms: [{ form: "diabete_suivi" }] } },
  { kind: "suivi", key: "obesite", title: "Obésité", summary: "Poids et indice de masse corporelle", months: 3, metrics: [{ key: "poids", label: "Poids", unit: "kg", goal: "max" }, { key: "imc", label: "IMC", unit: "kg/m²", goal: "max" }] },
  { kind: "suivi", key: "vih", title: "VIH", summary: "Charge virale et CD4 sous traitement antirétroviral", months: 6,
    metrics: [{ key: "cv", label: "Charge virale", unit: "copies/mL", goal: "max", source: { form: "infect_vih", path: "data.charge_virale" } }, { key: "cd4", label: "CD4", unit: "/mm³", goal: "min", source: { form: "infect_vih", path: "data.cd4" } }] },
  { kind: "suivi", key: "hepatite_b", title: "Hépatite B chronique", summary: "Transaminases et ADN viral", months: 6,
    metrics: [{ key: "alat", label: "ALAT", unit: "UI/L", goal: "max", source: { form: "infect_hepatite_b", path: "data.alat" } }, { key: "adn", label: "ADN du VHB", unit: "UI/mL", goal: "max", source: { form: "infect_hepatite_b", path: "data.adn_vhb" } }] },
  { kind: "suivi", key: "psoriasis", title: "Psoriasis", summary: "Étendue et gravité (score PASI)", months: 3, metrics: [{ key: "pasi", label: "PASI", unit: "", goal: "max" }] },
  { kind: "parcours", key: "exerese_cutanee", title: "Exérèse de lésion cutanée", summary: "Geste, marges et cicatrisation", procedure: "Exérèse",
    techniques: { suture: "Exérèse et suture", greffe: "Exérèse et greffe", lambeau: "Lambeau", biopsie: "Biopsie" },
    complications: { infection: "Infection", desunion: "Désunion", hematome: "Hématome", necrose: "Nécrose" },
    outcome: { label: "Marges à l'examen anatomopathologique", delayDays: 14, choices: [{ value: "saines", label: "Marges saines", tone: "ok" }, { value: "non_evaluable", label: "Non évaluables", tone: "warn" }, { value: "atteintes", label: "Marges atteintes", tone: "danger" }] } },
  { kind: "suivi", key: "polyarthrite", title: "Polyarthrite rhumatoïde", summary: "Activité de la maladie (DAS28)", months: 3,
    metrics: [{ key: "das28", label: "DAS28", unit: "", goal: "max", source: { form: "rhumato_das28", path: "results.das28_crp" } }] },
  { kind: "suivi", key: "goutte", title: "Goutte", summary: "Uricémie sous traitement hypo-uricémiant", months: 6,
    metrics: [{ key: "uricemie", label: "Uricémie", unit: "µmol/L", goal: "max", source: { form: "rhumato_goutte", path: "data.uricemie" } }, { key: "crises", label: "Crises depuis la dernière visite", unit: "", goal: "max" }] },
  { kind: "suivi", key: "drepanocytose", title: "Drépanocytose", summary: "Hémoglobine et crises vaso-occlusives", months: 3,
    metrics: [{ key: "hb", label: "Hémoglobine", unit: "g/dL", goal: "min", source: { form: "hemato_drepanocytose", path: "data.hb" } }, { key: "crises", label: "Crises par an", unit: "", goal: "max", source: { form: "hemato_drepanocytose", path: "data.crises_an" } }] },
  { kind: "depistage", key: "doppler_transcranien", title: "Drépanocytose de l'enfant : doppler transcrânien", summary: "Dépistage annuel du risque d'AVC de 2 à 16 ans", months: 12,
    population: { label: "Enfants drépanocytaires de 2 à 16 ans (D57)", icd: ["D57"], minAge: 2, maxAge: 16 },
    evidence: { label: "Doppler transcrânien", forms: [{ form: "hemato_drepanocytose", field: "doppler_vmax" }], imaging: ["%doppler transcr%"] } },
  { kind: "suivi", key: "douleur_palliatif", title: "Soins palliatifs : symptômes", summary: "Intensité des symptômes (score ESAS)", months: 1,
    metrics: [{ key: "esas", label: "ESAS total", unit: "/100", goal: "max", source: { form: "pallia_esas", path: "results.esas_total" } }] },
  { kind: "suivi", key: "alcool", title: "Mésusage de l'alcool", summary: "Consommation (AUDIT-C) au fil des consultations", months: 3,
    metrics: [{ key: "auditc", label: "AUDIT-C", unit: "/12", goal: "max", source: { form: "addicto_auditc", path: "results.audit_c" } }] },
  { kind: "suivi", key: "depression", title: "Dépression", summary: "Sévérité des symptômes (PHQ-9)", months: 1, metrics: [{ key: "phq9", label: "PHQ-9", unit: "/27", goal: "max" }] },
  { kind: "suivi", key: "autonomie_geriatrie", title: "Autonomie de la personne âgée", summary: "Activités de la vie quotidienne (Katz) et cognition (MMSE)", months: 6,
    metrics: [{ key: "katz", label: "Katz", unit: "/6", goal: "min", source: { form: "geriatrie_ega", path: "data.katz" } }, { key: "mmse", label: "MMSE", unit: "/30", goal: "min", source: { form: "geriatrie_ega", path: "data.mmse" } }] },
  { kind: "depistage", key: "ega_75", title: "Évaluation gériatrique annuelle à partir de 75 ans", summary: "Chutes, autonomie, nutrition, cognition et médicaments", months: 12,
    population: { label: "Patients de 75 ans et plus", minAge: 75 }, evidence: { label: "Évaluation gériatrique", forms: [{ form: "geriatrie_ega" }] } },
  { kind: "depistage", key: "anaphylaxie", title: "Allergie grave : réévaluation annuelle", summary: "Allergène identifié, trousse d'adrénaline et plan d'urgence revus chaque année", months: 12,
    population: { label: "Antécédent d'anaphylaxie (T78.0, T78.2, T88.6)", icd: ["T78.0", "T78.2", "T88.6"] }, evidence: { label: "Consultation d'allergologie", forms: [{ form: "allergo_anaphylaxie" }] } },
  { kind: "suivi", key: "readaptation", title: "Rééducation : indépendance fonctionnelle", summary: "Indice de Barthel au fil de la rééducation", months: 1, metrics: [{ key: "barthel", label: "Barthel", unit: "/100", goal: "min" }] },
  { kind: "parcours", key: "iode131", title: "Irathérapie (iode 131)", summary: "Indication, effets indésirables et état thyroïdien à six mois", procedure: "Administration d'iode 131",
    techniques: { hyperthyroidie: "Hyperthyroïdie", cancer: "Cancer thyroïdien différencié" },
    complications: { sialadenite: "Sialadénite", nausees: "Nausées", thyroidite: "Thyroïdite radique" },
    outcome: { label: "État thyroïdien", delayDays: 180, choices: [{ value: "euthyroidie", label: "Euthyroïdie ou hypothyroïdie substituée", tone: "ok" }, { value: "persistante", label: "Hyperthyroïdie persistante", tone: "warn" }, { value: "maladie_residuelle", label: "Maladie résiduelle (cancer)", tone: "danger" }] } },
  { kind: "parcours", key: "radiotherapie", title: "Radiothérapie", summary: "Intention, toxicité maximale (grades CTCAE) et fin de traitement", procedure: "Radiothérapie",
    techniques: { curative: "Curative", adjuvante: "Adjuvante", palliative: "Palliative" },
    complications: { radiodermite: "Radiodermite", mucite: "Mucite", diarrhee: "Diarrhée", cystite: "Cystite", interruption: "Interruption du traitement" },
    outcome: { label: "Toxicité maximale (grade CTCAE)", unit: "0 à 5", delayDays: 90, bands: [{ upTo: 2, label: "Grade 0 à 2", tone: "ok" }, { from: 3, upTo: 3, label: "Grade 3", tone: "warn" }, { from: 4, label: "Grade 4 ou 5", tone: "danger" }] } },
  // ---------------------------------------------------------------- chirurgie
  { kind: "parcours", key: "hernie", title: "Cure de hernie de paroi", summary: "Technique, complications et résultat à un mois", procedure: "Cure de hernie", sides: { ...SIDES_BI, mediane: "Médiane" },
    techniques: { lichtenstein: "Prothèse (Lichtenstein)", raphie: "Raphie (Shouldice, Bassini)", coelioscopie: "Cœlioscopie" },
    complications: { infection: "Infection du site", hematome: "Hématome", retention: "Rétention urinaire", douleur_chronique: "Douleur chronique", recidive: "Récidive" },
    outcome: { label: "Résultat à un mois", delayDays: 30, choices: [{ value: "gueri", label: "Guéri", tone: "ok" }, { value: "douleur", label: "Douleur persistante", tone: "warn" }, { value: "recidive", label: "Récidive", tone: "danger" }] } },
  { kind: "parcours", key: "cholecystectomie", title: "Cholécystectomie", summary: "Voie d'abord, conversion et complications biliaires", procedure: "Cholécystectomie",
    techniques: { coelioscopie: "Cœlioscopie", convertie: "Cœlioscopie convertie", laparotomie: "Laparotomie" },
    complications: { plaie_biliaire: "Plaie de la voie biliaire", fistule: "Fistule biliaire", hemorragie: "Hémorragie", infection: "Infection", calcul_residuel: "Calcul résiduel" },
    outcome: { label: "Suites à un mois", delayDays: 30, choices: SIMPLE } },
  { kind: "parcours", key: "appendicectomie_enfant", title: "Appendicectomie de l'enfant", summary: "Voie d'abord et complications", procedure: "Appendicectomie",
    techniques: { laparotomie: "Laparotomie (Mac Burney)", coelioscopie: "Cœlioscopie" },
    complications: { abces: "Abcès profond", occlusion: "Occlusion", infection_paroi: "Infection de paroi" },
    outcome: { label: "Suites à un mois", delayDays: 30, choices: SIMPLE } },
  { kind: "parcours", key: "prothese_hanche", title: "Prothèse de hanche ou de genou", summary: "Complications et autonomie de marche à trois mois", procedure: "Arthroplastie", sides: SIDES,
    techniques: { pth: "Prothèse totale de hanche", ptg: "Prothèse totale de genou", intermediaire: "Prothèse intermédiaire" },
    complications: { luxation: "Luxation", infection: "Infection", tvp: "Thrombose veineuse ou embolie", fracture: "Fracture périprothétique", inegalite: "Inégalité de longueur" },
    outcome: { label: "Marche à trois mois", delayDays: 90, choices: [{ value: "autonome", label: "Sans aide", tone: "ok" }, { value: "aide", label: "Avec une aide technique", tone: "warn" }, { value: "non", label: "Ne marche pas", tone: "danger" }] } },
  { kind: "parcours", key: "fracture", title: "Traitement des fractures", summary: "Méthode, complications et consolidation", procedure: "Traitement de fracture", sides: SIDES,
    techniques: { platre: "Plâtre ou attelle", enclouage: "Enclouage", plaque: "Plaque vissée", fixateur: "Fixateur externe", traction: "Traction" },
    complications: { infection: "Infection", deplacement: "Déplacement secondaire", loges: "Syndrome des loges", raideur: "Raideur" },
    outcome: { label: "Consolidation à trois mois", delayDays: 90, choices: [{ value: "consolidee", label: "Consolidée", tone: "ok" }, { value: "retard", label: "Retard de consolidation", tone: "warn" }, { value: "pseudarthrose", label: "Pseudarthrose ou cal vicieux", tone: "danger" }] } },
  { kind: "suivi", key: "cicatrisation_brulure", title: "Brûlure : cicatrisation", summary: "Surface restant à cicatriser", months: 1, metrics: [{ key: "surface", label: "Surface non cicatrisée", unit: "% SCT", goal: "max" }] },
  { kind: "parcours", key: "greffe_peau", title: "Greffe de peau", summary: "Prise de la greffe à dix jours", procedure: "Greffe cutanée",
    techniques: { mince: "Greffe de peau mince", totale: "Greffe de peau totale", filet: "Greffe en filet" },
    complications: { infection: "Infection", hematome: "Hématome sous la greffe", lyse: "Lyse de la greffe" },
    outcome: { label: "Prise de la greffe", unit: "%", delayDays: 10, bands: [{ from: 90, label: "Prise de 90 % ou plus", tone: "ok" }, { from: 50, upTo: 89.99, label: "Prise partielle", tone: "warn" }, { upTo: 49.99, label: "Échec de prise", tone: "danger" }] } },
  { kind: "parcours", key: "chirurgie_cardiaque", title: "Chirurgie cardiaque", summary: "Intervention, complications majeures et survie à trente jours", procedure: "Chirurgie cardiaque",
    techniques: { pontage: "Pontage coronaire", valve: "Remplacement valvulaire", plastie: "Plastie valvulaire", congenitale: "Cardiopathie congénitale" },
    complications: { reprise: "Reprise pour saignement", avc: "AVC", rein: "Insuffisance rénale aiguë", mediastinite: "Médiastinite", deces: "Décès" },
    outcome: { label: "État à trente jours", delayDays: 30, choices: [{ value: "vivant", label: "Vivant sans complication majeure", tone: "ok" }, { value: "complication", label: "Vivant avec complication majeure", tone: "warn" }, { value: "deces", label: "Décédé", tone: "danger" }] } },
  { kind: "suivi", key: "aomi", title: "Artériopathie des membres inférieurs", summary: "Index de pression systolique de chaque jambe", months: 6,
    metrics: [{ key: "ips_d", label: "IPS droit", unit: "", goal: "min", source: { form: "vasc_ips", path: "results.ips_droit" } }, { key: "ips_g", label: "IPS gauche", unit: "", goal: "min", source: { form: "vasc_ips", path: "results.ips_gauche" } }] },
  { kind: "parcours", key: "fistule_dialyse", title: "Fistule artério-veineuse de dialyse", summary: "Création de l'abord et maturation à six semaines", procedure: "Création de fistule", sides: SIDES,
    techniques: { radio_cephalique: "Radio-céphalique", brachio_cephalique: "Brachio-céphalique", brachio_basilique: "Brachio-basilique", prothese: "Pontage prothétique" },
    complications: { thrombose: "Thrombose", hematome: "Hématome", infection: "Infection", ischemie: "Ischémie de la main (vol)", anevrisme: "Anévrisme" },
    outcome: { label: "Fistule à six semaines", delayDays: 42, choices: [{ value: "utilisable", label: "Utilisable pour la dialyse", tone: "ok" }, { value: "maturation", label: "En maturation", tone: "warn" }, { value: "non_fonctionnelle", label: "Non fonctionnelle", tone: "danger" }] } },
  { kind: "parcours", key: "neurochirurgie", title: "Intervention neurochirurgicale", summary: "Complications et autonomie à trois mois", procedure: "Intervention neurochirurgicale",
    techniques: { craniotomie: "Craniotomie", derivation: "Dérivation ventriculaire", rachis: "Chirurgie du rachis", hematome: "Évacuation d'hématome" },
    complications: { infection: "Infection", fuite_lcr: "Fuite de liquide cérébrospinal", hematome: "Hématome postopératoire", deficit: "Déficit neurologique nouveau", deces: "Décès" },
    outcome: { label: "Score de Rankin à 3 mois", unit: "0 à 6", delayDays: 90, bands: RANKIN } },
  // ---------------------------------------------------------------- ORL, stomatologie, urologie
  { kind: "suivi", key: "surdite", title: "Surdité", summary: "Perte auditive moyenne de chaque oreille (audiogramme)", months: 6,
    metrics: [{ key: "od", label: "Oreille droite", unit: "dB", goal: "max", source: { form: "orl_audiometrie", path: "results.perte_moyenne_od_db" } }, { key: "og", label: "Oreille gauche", unit: "dB", goal: "max", source: { form: "orl_audiometrie", path: "results.perte_moyenne_og_db" } }] },
  { kind: "parcours", key: "amygdalectomie", title: "Amygdalectomie", summary: "Technique et hémorragies postopératoires", procedure: "Amygdalectomie",
    techniques: { dissection: "Dissection froide", bipolaire: "Bipolaire", radiofrequence: "Radiofréquence" },
    complications: { hemorragie_primaire: "Hémorragie primaire (< 24 h)", hemorragie_secondaire: "Hémorragie secondaire", douleur: "Douleur mal contrôlée", deshydratation: "Déshydratation" },
    outcome: { label: "Suites à quinze jours", delayDays: 15, choices: [{ value: "simples", label: "Suites simples", tone: "ok" }, { value: "hemorragie", label: "Hémorragie sans reprise", tone: "warn" }, { value: "reprise", label: "Reprise au bloc", tone: "danger" }] } },
  { kind: "parcours", key: "tympanoplastie", title: "Tympanoplastie", summary: "Fermeture du tympan et gain auditif à trois mois", procedure: "Tympanoplastie", sides: SIDES, pre: { label: "Perte auditive avant", unit: "dB" },
    techniques: { myringoplastie: "Myringoplastie", tympanoplastie: "Tympanoplastie", ossiculoplastie: "Avec ossiculoplastie" },
    complications: { perforation: "Perforation résiduelle", infection: "Infection", vertige: "Vertiges", surdite: "Aggravation de l'audition" },
    outcome: { label: "Gain auditif", unit: "dB", delayDays: 90, bands: [{ from: 10, label: "Gain de 10 dB ou plus", tone: "ok" }, { from: 0, upTo: 9.99, label: "Gain faible", tone: "warn" }, { upTo: -0.01, label: "Perte", tone: "danger" }] } },
  { kind: "depistage", key: "audition_neonatale", title: "Dépistage auditif du nouveau-né", summary: "Otoémissions acoustiques avant trois mois", months: null,
    population: { label: "Nourrissons de moins de 3 mois", maxAgeMonths: 3 }, evidence: { label: "Otoémissions acoustiques", forms: [{ form: "orl_oea" }] } },
  { kind: "depistage", key: "bucco_dentaire_enfant", title: "Bilan bucco-dentaire de l'enfant", summary: "Examen annuel de 6 à 12 ans (indice CAO)", months: 12,
    population: { label: "Enfants de 6 à 12 ans", minAge: 6, maxAge: 12 }, evidence: { label: "Indice CAO", forms: [{ form: "odonto_cao" }] } },
  { kind: "parcours", key: "extraction_dentaire", title: "Extraction dentaire", summary: "Complications et cicatrisation à une semaine", procedure: "Extraction",
    techniques: { simple: "Simple", chirurgicale: "Chirurgicale", dent_de_sagesse: "Dent de sagesse" },
    complications: { alveolite: "Alvéolite", hemorragie: "Hémorragie", communication: "Communication bucco-sinusienne", nerf: "Atteinte nerveuse" },
    outcome: { label: "Cicatrisation à une semaine", delayDays: 7, choices: [{ value: "normale", label: "Normale", tone: "ok" }, { value: "retardee", label: "Retardée", tone: "warn" }, { value: "complication", label: "Complication à traiter", tone: "danger" }] } },
  { kind: "suivi", key: "hbp", title: "Hypertrophie bénigne de la prostate", summary: "Symptômes urinaires (score IPSS)", months: 6,
    metrics: [{ key: "ipss", label: "IPSS", unit: "/35", goal: "max", source: { form: "uro_ipss", path: "results.ipss" } }] },
  { kind: "parcours", key: "prostate", title: "Chirurgie de la prostate", summary: "Technique, complications et symptômes à trois mois (IPSS)", procedure: "Chirurgie prostatique", pre: { label: "IPSS avant", unit: "/35" },
    techniques: { rtup: "Résection transurétrale (RTUP)", adenomectomie: "Adénomectomie voie haute", laser: "Laser" },
    complications: { transfusion: "Hémorragie transfusée", retention: "Rétention", incontinence: "Incontinence", stenose: "Sténose urétrale", turp: "Syndrome de résection", infection: "Infection urinaire" },
    outcome: { label: "IPSS à trois mois", unit: "/35", delayDays: 90, bands: [{ upTo: 7, label: "Symptômes légers (0 à 7)", tone: "ok" }, { from: 8, upTo: 19, label: "Modérés (8 à 19)", tone: "warn" }, { from: 20, label: "Sévères (20 à 35)", tone: "danger" }] } },
  // ---------------------------------------------------------------- femme, enfant
  { kind: "depistage", key: "col_uterus", title: "Dépistage du cancer du col de l'utérus", summary: "Femmes de 30 à 49 ans dépistées (IVA, frottis ou test HPV) tous les trois ans", months: 36,
    population: { label: "Femmes de 30 à 49 ans", sex: "F", minAge: 30, maxAge: 49 }, evidence: { label: "Dépistage du col", forms: [{ form: "gyneco_col" }] } },
  { kind: "depistage", key: "sein", title: "Examen clinique des seins", summary: "Femmes de 40 ans et plus examinées tous les deux ans", months: 24,
    population: { label: "Femmes de 40 ans et plus", sex: "F", minAge: 40 }, evidence: { label: "Examen des seins (BI-RADS)", forms: [{ form: "gyneco_sein" }], imaging: ["%mammo%"] } },
  { kind: "parcours", key: "chirurgie_gyneco", title: "Hystérectomie et myomectomie", summary: "Voie d'abord et complications à un mois", procedure: "Chirurgie gynécologique",
    techniques: { hyst_abdominale: "Hystérectomie abdominale", hyst_vaginale: "Hystérectomie vaginale", coelioscopie: "Cœlioscopie", myomectomie: "Myomectomie" },
    complications: { transfusion: "Hémorragie transfusée", vessie: "Plaie vésicale ou urétérale", infection: "Infection", tvp: "Thrombose veineuse" },
    outcome: { label: "Suites à un mois", delayDays: 30, choices: SIMPLE } },
  { kind: "parcours", key: "amp", title: "Assistance médicale à la procréation", summary: "Tentatives et grossesses cliniques", procedure: "Tentative",
    techniques: { iiu: "Insémination intra-utérine", fiv: "FIV", icsi: "ICSI" },
    complications: { hyperstimulation: "Hyperstimulation ovarienne", geu: "Grossesse extra-utérine", infection: "Infection" },
    outcome: { label: "Résultat", delayDays: 42, choices: [{ value: "grossesse", label: "Grossesse clinique", tone: "ok" }, { value: "negatif", label: "Pas de grossesse", tone: "neutral" }, { value: "fausse_couche", label: "Fausse couche précoce", tone: "warn" }] } },
  { kind: "suivi", key: "croissance_premature", title: "Croissance du prématuré", summary: "Poids et périmètre crânien jusqu'à la sortie et au-delà", months: 1,
    metrics: [{ key: "poids", label: "Poids", unit: "g", goal: "min" }, { key: "pc", label: "Périmètre crânien", unit: "cm", goal: "min" }] },
  { kind: "depistage", key: "rop", title: "Rétinopathie du prématuré", summary: "Fond d'œil des prématurés avant six mois", months: null,
    population: { label: "Prématurés de moins de 6 mois (P07)", icd: ["P07"], maxAgeMonths: 6 }, evidence: { label: "Examen ophtalmologique", forms: [{ form: "oph_pediatrique" }, { form: "oph_examen" }] } },
];

export const PROGRAMS: Record<string, Program> = Object.fromEntries(P.map((p) => [p.key, p]));

/** Programmes proposés dans l'espace de chaque service. */
export const SERVICE_PROGRAMS: Record<string, string[]> = {
  CEX: ["hta", "diabete", "obesite"], MI: ["hta", "diabete", "autonomie_geriatrie"],
  CAR: ["hta", "insuffisance_cardiaque", "fa_anticoagulation"], CIR: ["angioplastie"], KTC: ["angioplastie"],
  PNE: ["bpco", "asthme", "tb_vih"], EXP: ["bpco", "endoscopie"], GAS: ["cirrhose", "chc", "endoscopie"],
  NEP: ["mrc", "rein_diabete_hta", "fistule_dialyse"], TRE: ["greffe_rein", "fistule_dialyse"],
  NEU: ["epilepsie", "thrombolyse"], UNV: ["thrombolyse"], ENE: ["epilepsie"],
  END: ["diabete", "bilan_diabete", "obesite"], CEB: ["diabete", "bilan_diabete"], DIE: ["obesite", "diabete"],
  MIT: ["vih", "hepatite_b", "tb_vih"], CDT: ["vih", "tb_vih"], CTE: ["vih", "hepatite_b"],
  DER: ["psoriasis", "exerese_cutanee"], RHU: ["polyarthrite", "goutte"],
  HEM: ["drepanocytose", "doppler_transcranien"], PDS: ["drepanocytose", "doppler_transcranien", "mrc"],
  ONC: ["douleur_palliatif", "radiotherapie"], PAL: ["douleur_palliatif"], RTH: ["radiotherapie"], MNU: ["iode131"],
  ADD: ["alcool", "depression"], PSY: ["depression"], PDP: ["depression"], PSM: ["depression"],
  GER: ["autonomie_geriatrie", "ega_75"], ALL: ["anaphylaxie", "asthme"], MPR: ["readaptation"], KIN: ["readaptation"], ERG: ["readaptation"],
  CGD: ["hernie", "cholecystectomie"], UCA: ["hernie", "cholecystectomie"], CCA: ["hernie"], CPE: ["appendicectomie_enfant", "hernie"],
  ORT: ["prothese_hanche", "fracture"], APP: ["prothese_hanche", "fracture"],
  CPL: ["exerese_cutanee", "greffe_peau"], CGB: ["cicatrisation_brulure", "greffe_peau"],
  CCV: ["chirurgie_cardiaque"], CVA: ["aomi", "fistule_dialyse"], NCH: ["neurochirurgie"],
  ORL: ["surdite", "amygdalectomie", "tympanoplastie", "audition_neonatale"],
  ODO: ["bucco_dentaire_enfant", "extraction_dentaire"], SMF: ["extraction_dentaire"],
  URO: ["hbp", "prostate"],
  GYN: ["col_uterus", "sein", "chirurgie_gyneco"], GRS: ["col_uterus", "chirurgie_gyneco"], SEN: ["sein"], UGO: ["col_uterus"], SMI: ["col_uterus"], PMA: ["amp"],
  NEO: ["croissance_premature", "rop", "audition_neonatale"], RPN: ["croissance_premature", "rop"],
  PED: ["asthme", "drepanocytose", "doppler_transcranien", "audition_neonatale"],
};

export const KIND_LABEL: Record<Program["kind"], string> = { suivi: "Suivi", parcours: "Parcours", depistage: "Dépistage" };

/** Classe un résultat chiffré dans ses catégories. */
export function band(o: Outcome, v: number | null | undefined) {
  if (v == null || !o.bands) return null;
  return o.bands.find((b) => (b.from == null || v >= b.from) && (b.upTo == null || v <= b.upTo)) ?? null;
}

/** Lit une valeur dans un examen de spécialité (« data.pas », « results.ipss »). */
export function readPath(row: { data?: unknown; results?: unknown }, path: string): number | null {
  const [root, key] = path.split(".");
  const obj = (root === "results" ? row.results : row.data) as Record<string, unknown> | null | undefined;
  const v = obj?.[key];
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export const fmt = (v: number | null | undefined) => (v == null ? "—" : String(Math.round(v * 100) / 100).replace(".", ","));
