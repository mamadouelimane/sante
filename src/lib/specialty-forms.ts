// Lot 116 : définition des examens spécialisés (les calculs, verrous et alertes sont faits en base : specialty_compute).
export type FieldDef = { k: string; label: string; type: "num" | "bool" | "select" | "text"; unit?: string; options?: [string, string][]; required?: boolean };
export type FormDef = { key: string; label: string; ref: string; fields: FieldDef[] };
export type SpecialtyDef = { label: string; summary: string; forms: FormDef[] };

const n = (k: string, label: string, unit?: string, required = true): FieldDef => ({ k, label, type: "num", unit, required });
const b = (k: string, label: string): FieldDef => ({ k, label, type: "bool" });
const s = (k: string, label: string, options: [string, string][], required = true): FieldDef => ({ k, label, type: "select", options, required });
const t = (k: string, label: string, required = false): FieldDef => ({ k, label, type: "text", required });
const likert = (prefix: string, count: number, lo: number, hi: number) => Array.from({ length: count }, (_, i) => n(`${prefix}${i + 1}`, `Question ${i + 1} (${lo} à ${hi})`));

export const SPECIALTIES: Record<string, SpecialtyDef> = {
  ophtalmologie: { label: "Ophtalmologie", summary: "Acuité visuelle, tonus oculaire, rétinopathie diabétique, biométrie avant cataracte", forms: [
    { key: "oph_examen", label: "Examen ophtalmologique", ref: "OMS (déficience visuelle), Société européenne du glaucome", fields: [
      n("av_od", "Acuité OD (décimale, 0 à 1)"), n("av_og", "Acuité OG (décimale)"), n("pio_od", "Tonus OD", "mmHg", false), n("pio_og", "Tonus OG", "mmHg", false),
      s("retinopathie", "Rétinopathie diabétique", [["aucune", "Aucune"], ["legere", "Non proliférante légère"], ["moderee", "Modérée"], ["severe", "Sévère"], ["proliferante", "Proliférante"], ["oedeme_maculaire", "Œdème maculaire"]], false),
      t("fond_oeil", "Fond d'œil, segment antérieur")] },
    { key: "oph_biometrie", label: "Biométrie et calcul d'implant", ref: "Formule SRK II", fields: [
      n("longueur_axiale", "Longueur axiale", "mm"), n("k1", "Kératométrie K1", "D"), n("k2", "Kératométrie K2", "D"), n("constante_a", "Constante A de l'implant")] },
  ] },
  orl: { label: "ORL et chirurgie cervico-faciale", summary: "Audiométrie tonale, surdité brusque, dépistage auditif du nouveau-né", forms: [
    { key: "orl_audiometrie", label: "Audiométrie tonale", ref: "Classification BIAP", fields: [
      n("od_500", "OD 500 Hz", "dB"), n("od_1000", "OD 1 000 Hz", "dB"), n("od_2000", "OD 2 000 Hz", "dB"), n("od_4000", "OD 4 000 Hz", "dB"),
      n("og_500", "OG 500 Hz", "dB"), n("og_1000", "OG 1 000 Hz", "dB"), n("og_2000", "OG 2 000 Hz", "dB"), n("og_4000", "OG 4 000 Hz", "dB"), b("brusque", "Surdité d'apparition brutale")] },
    { key: "orl_oea", label: "Oto-émissions acoustiques (nouveau-né)", ref: "Joint Committee on Infant Hearing", fields: [s("resultat", "Résultat", [["passe", "Présentes des deux côtés"], ["a_revoir", "Absentes (à revoir)"]])] },
  ] },
  neurologie: { label: "Neurologie", summary: "Céphalées et signaux d'alarme, handicap après AVC, épilepsie", forms: [
    { key: "neuro_cephalee", label: "Céphalée : signaux d'alarme", ref: "SNOOP4", fields: [
      b("coup_tonnerre", "Début brutal (coup de tonnerre)"), b("fievre_raideur", "Fièvre, raideur de nuque"), b("deficit", "Déficit neurologique, confusion"), b("apres_50_ans", "Première céphalée après 50 ans"),
      b("oedeme_papillaire", "Œdème papillaire"), b("immunodepression", "Immunodépression, cancer"), b("aggravation_progressive", "Aggravation progressive, positionnelle")] },
    { key: "neuro_rankin", label: "Échelle de Rankin modifiée", ref: "mRS", fields: [s("mrs", "Niveau", [["0", "0 · aucun symptôme"], ["1", "1 · pas d'incapacité significative"], ["2", "2 · handicap léger"], ["3", "3 · handicap modéré"], ["4", "4 · modérément sévère"], ["5", "5 · sévère"], ["6", "6 · décès"]])] },
    { key: "neuro_epilepsie", label: "Suivi de l'épilepsie", ref: "ILAE, OMS mhGAP", fields: [n("crises_par_mois", "Crises par mois"), t("traitement", "Traitement antiépileptique", true), b("observance_bonne", "Traitement bien pris"), b("crise_plus_5_min", "Crise de plus de 5 minutes")] },
  ] },
  cardiologie: { label: "Cardiologie", summary: "Fibrillation atriale (CHA2DS2-VASc, HAS-BLED), échocardiographie, hypertension", forms: [
    { key: "cardio_fa", label: "Fibrillation atriale : risque embolique et hémorragique", ref: "ESC 2024", fields: [
      b("insuffisance_cardiaque", "Insuffisance cardiaque"), b("hta", "Hypertension"), b("diabete", "Diabète"), b("avc_ait", "AVC, AIT ou embolie"), b("vasculaire", "Maladie vasculaire (infarctus, artériopathie)"),
      b("hta_non_controlee", "HTA non contrôlée (PAS > 160)"), b("insuffisance_renale_hepatique", "Insuffisance rénale ou hépatique"), b("saignement", "Antécédent de saignement"), b("inr_instable", "INR instable"),
      b("alcool_ains", "Alcool, antiagrégant ou AINS"), b("anticoagule", "Anticoagulant déjà prescrit")] },
    { key: "cardio_echo", label: "Échocardiographie", ref: "ESC 2021 (insuffisance cardiaque)", fields: [n("fevg", "FEVG", "%"), t("conclusion", "Conclusion")] },
    { key: "cardio_hta", label: "Hypertension artérielle", ref: "ESC 2023", fields: [n("pas", "PA systolique", "mmHg"), n("pad", "PA diastolique", "mmHg"), b("atteinte_organe", "Signe d'atteinte d'organe (céphalée, douleur thoracique, déficit)")] },
  ] },
  pneumologie: { label: "Pneumologie", summary: "Spirométrie et BPCO, contrôle de l'asthme, tuberculose", forms: [
    { key: "pneumo_spirometrie", label: "Spirométrie", ref: "GOLD 2024", fields: [n("vems", "VEMS", "l"), n("cvf", "CVF", "l"), n("vems_pct_theorique", "VEMS en % de la théorique", "%")] },
    { key: "pneumo_act", label: "Test de contrôle de l'asthme (ACT)", ref: "GINA 2024", fields: likert("q", 5, 1, 5) },
    { key: "pneumo_tb", label: "Tuberculose : GeneXpert", ref: "OMS, Programme national de lutte contre la tuberculose", fields: [s("genexpert", "Résultat", [["negatif", "MTB non détecté"], ["mtb_rif_s", "MTB détecté, rifampicine sensible"], ["mtb_rif_r", "MTB détecté, rifampicine RÉSISTANTE"], ["non_fait", "Non fait"]])] },
  ] },
  gastro: { label: "Gastro-entérologie et hépatologie", summary: "Gravité de la cirrhose (Child-Pugh, MELD), endoscopie digestive", forms: [
    { key: "gastro_child_pugh", label: "Cirrhose : Child-Pugh et MELD", ref: "Child-Pugh-Turcotte, MELD (UNOS)", fields: [
      n("bilirubine", "Bilirubine", "µmol/l"), n("albumine", "Albumine", "g/l"), n("inr", "INR"), n("creatinine", "Créatinine", "µmol/l", false),
      s("ascite", "Ascite", [["absente", "Absente"], ["moderee", "Modérée"], ["importante", "Importante"]]), s("encephalopathie", "Encéphalopathie", [["absente", "Absente"], ["grade_1_2", "Grade 1–2"], ["grade_3_4", "Grade 3–4"]])] },
    { key: "gastro_endoscopie", label: "Endoscopie digestive", ref: "ESGE", fields: [t("conclusion", "Conclusion", true), b("saignement_actif", "Saignement actif"), b("lesion_suspecte", "Lésion suspecte"), b("biopsies", "Biopsies faites")] },
  ] },
  endocrinologie: { label: "Endocrinologie et diabétologie", summary: "Suivi du diabète : HbA1c, pied diabétique, bilan annuel", forms: [
    { key: "diabete_suivi", label: "Consultation de diabétologie", ref: "ADA 2024, IWGDF 2023", fields: [
      n("hba1c", "HbA1c", "%"), b("monofilament_anormal", "Monofilament anormal"), b("arteriopathie", "Artériopathie (pouls absents)"), b("deformation", "Déformation du pied"),
      b("ulcere", "Plaie ou ulcère du pied"), b("amputation_anterieure", "Antécédent d'ulcère ou d'amputation"), b("hypoglycemies_severes", "Hypoglycémies sévères"),
      b("fond_oeil_fait", "Fond d'œil de l'année fait"), b("microalb_faite", "Microalbuminurie de l'année faite"), b("lipides_faits", "Bilan lipidique de l'année fait")] },
  ] },
  nephrologie: { label: "Néphrologie", summary: "Maladie rénale chronique : stades KDIGO, préparation à la suppléance", forms: [
    { key: "nephro_mrc", label: "Maladie rénale chronique", ref: "KDIGO 2024", fields: [n("dfg", "DFG", "ml/min/1,73 m²"), n("albuminurie", "Albuminurie (RAC)", "mg/g", false)] },
  ] },
  hematologie: { label: "Hématologie", summary: "Drépanocytose : doppler transcrânien, hydroxyurée, prophylaxie", forms: [
    { key: "hemato_drepanocytose", label: "Suivi de la drépanocytose", ref: "NHLBI 2014, essai STOP, OMS", fields: [
      s("genotype", "Génotype", [["ss", "SS"], ["sc", "SC"], ["sb0", "Sβ0-thalassémie"], ["sb_plus", "Sβ+-thalassémie"]]), n("hb", "Hémoglobine", "g/dl"),
      n("doppler_vmax", "Doppler transcrânien (vitesse max.)", "cm/s", false), n("crises_an", "Crises vaso-occlusives par an", undefined, false), b("hydroxyuree", "Sous hydroxyurée"), b("penicilline_prophylaxie", "Pénicilline prophylactique (enfant)")] },
  ] },
  infectiologie: { label: "Infectiologie", summary: "VIH (charge virale, CD4), paludisme grave", forms: [
    { key: "infect_vih", label: "Suivi VIH", ref: "OMS 2021", fields: [n("charge_virale", "Charge virale", "copies/ml", false), n("cd4", "CD4", "/mm³", false), t("arv", "Schéma ARV", true)] },
    { key: "infect_paludisme", label: "Paludisme : critères de gravité", ref: "OMS 2023", fields: [
      s("tdr", "TDR ou goutte épaisse", [["positif", "Positif"], ["negatif", "Négatif"]]), b("troubles_conscience", "Troubles de la conscience"), b("convulsions", "Convulsions répétées"),
      b("prostration", "Prostration"), b("detresse_respiratoire", "Détresse respiratoire"), b("ictere", "Ictère"), b("hemoglobinurie", "Urines foncées"), n("hb", "Hémoglobine", "g/dl", false), n("glycemie", "Glycémie", "g/l", false)] },
  ] },
  dermatologie: { label: "Dermatologie et brûlés", summary: "Brûlures (formule de Parkland), lésions pigmentées (ABCDE)", forms: [
    { key: "derm_brulure", label: "Brûlure", ref: "Formule de Parkland, ABA", fields: [n("scb_pct", "Surface brûlée (2e et 3e degrés)", "%"), n("poids", "Poids", "kg"), b("zones_fonctionnelles", "Visage, mains, périnée, plis"), b("inhalation", "Inhalation de fumées")] },
    { key: "derm_abcde", label: "Lésion pigmentée (ABCDE)", ref: "ABCDE du mélanome", fields: [b("asymetrie", "Asymétrie"), b("bords", "Bords irréguliers"), b("couleur", "Couleur hétérogène"), b("diametre_6mm", "Diamètre > 6 mm"), b("evolution", "Évolution récente")] },
  ] },
  rhumatologie: { label: "Rhumatologie", summary: "Activité de la polyarthrite rhumatoïde (DAS28-CRP)", forms: [
    { key: "rhumato_das28", label: "DAS28-CRP", ref: "EULAR", fields: [n("douloureuses", "Articulations douloureuses (sur 28)"), n("gonflees", "Articulations gonflées (sur 28)"), n("crp", "CRP", "mg/l"), n("appreciation_patient", "Appréciation globale du patient (0 à 100)")] },
  ] },
  urologie: { label: "Urologie", summary: "Symptômes prostatiques (IPSS), PSA, rétention", forms: [
    { key: "uro_ipss", label: "Score IPSS et PSA", ref: "AUA, EAU", fields: [...likert("q", 7, 0, 5), n("psa", "PSA", "ng/ml", false), b("retention", "Rétention aiguë d'urine")] },
  ] },
  orthopedie: { label: "Orthopédie et traumatologie", summary: "Fractures ouvertes (Gustilo), règles d'Ottawa", forms: [
    { key: "ortho_fracture", label: "Fracture", ref: "Gustilo-Anderson, BOAST", fields: [
      t("site", "Siège", true), s("ouverte", "Type", [["fermee", "Fermée"], ["gustilo_1", "Ouverte Gustilo I"], ["gustilo_2", "Ouverte Gustilo II"], ["gustilo_3", "Ouverte Gustilo III"]]),
      b("antibiotique_fait", "Antibiotique administré"), b("deficit_vasculo_nerveux", "Déficit vasculaire ou nerveux"), b("syndrome_loges", "Suspicion de syndrome des loges")] },
    { key: "ortho_ottawa", label: "Traumatisme de la cheville (Ottawa)", ref: "Règles d'Ottawa", fields: [b("douleur_malleole_posterieure", "Douleur au bord postérieur d'une malléole"), b("douleur_base_5e_metatarse", "Douleur à la base du 5e métatarsien"), b("douleur_naviculaire", "Douleur de l'os naviculaire"), b("appui_impossible", "Appui impossible (4 pas)")] },
  ] },
  gynecologie: { label: "Gynécologie", summary: "Dépistage du cancer du col (IVA, HPV) « dépister et traiter »", forms: [
    { key: "gyneco_col", label: "Dépistage du cancer du col", ref: "OMS 2021", fields: [s("methode", "Méthode", [["iva", "IVA / IVL"], ["hpv", "Test HPV"], ["frottis", "Frottis"]]), s("resultat", "Résultat", [["negatif", "Négatif"], ["positif", "Positif"]]), b("traitee_meme_jour", "Traitée le jour même (thermo-ablation)"), b("suspicion_cancer", "Lésion suspecte de cancer")] },
  ] },
  geriatrie: { label: "Gériatrie", summary: "Évaluation gériatrique : autonomie, cognition, nutrition, chutes, polymédication", forms: [
    { key: "geriatrie_ega", label: "Évaluation gériatrique", ref: "Katz, MMSE, MNA, STOPP/START", fields: [n("katz", "Autonomie (Katz, 0 à 6)"), n("mmse", "MMSE (0 à 30)", undefined, false), n("mna", "MNA dépistage (0 à 14)", undefined, false), n("medicaments", "Nombre de médicaments", undefined, false), b("chutes", "Chutes dans l'année")] },
  ] },
  odontologie: { label: "Odontologie et stomatologie", summary: "Indice CAO, infections d'origine dentaire", forms: [
    { key: "odonto_cao", label: "Bilan bucco-dentaire", ref: "OMS (indice CAO)", fields: [n("cariees", "Dents cariées"), n("absentes", "Dents absentes"), n("obturees", "Dents obturées"), b("cellulite", "Cellulite d'origine dentaire")] },
  ] },
  palliatifs: { label: "Soins palliatifs", summary: "Évaluation des symptômes (ESAS), performance (PPS)", forms: [
    { key: "pallia_esas", label: "Échelle d'Edmonton (ESAS) et PPS", ref: "ESAS-r, PPS v2", fields: [
      n("douleur", "Douleur (0 à 10)"), n("fatigue", "Fatigue"), n("nausees", "Nausées"), n("depression", "Tristesse"), n("anxiete", "Anxiété"), n("somnolence", "Somnolence"),
      n("appetit", "Manque d'appétit"), n("bien_etre", "Mal-être"), n("dyspnee", "Essoufflement"), n("pps", "PPS (%)", "%", false)] },
  ] },
  anesthesie: { label: "Anesthésie", summary: "Risque d'apnées du sommeil (STOP-BANG) avant anesthésie", forms: [
    { key: "anesth_stopbang", label: "STOP-BANG", ref: "Chung 2008", fields: [b("ronflement", "Ronflement"), b("fatigue", "Fatigue diurne"), b("apnees_observees", "Apnées observées"), b("hta", "Hypertension"), n("imc", "IMC", "kg/m²", false), n("tour_cou", "Tour de cou", "cm", false)] },
  ] },
  travail: { label: "Médecine du travail", summary: "Visites d'aptitude, restrictions et reclassement", forms: [
    { key: "travail_aptitude", label: "Visite d'aptitude", ref: "Code du travail du Sénégal", fields: [t("poste", "Poste et risques", true), s("decision", "Décision", [["apte", "Apte"], ["apte_restrictions", "Apte avec restrictions"], ["inapte", "Inapte temporaire ou définitif"]]), t("motif", "Motif et aménagements")] },
  ] },
};

export const LEVEL: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { normal: { label: "Sans alerte", tone: "ok" }, attention: { label: "Attention", tone: "warn" }, urgent: { label: "Urgent", tone: "danger" } };
export const formOf = (code: string, key: string) => SPECIALTIES[code]?.forms.find((f) => f.key === key);
