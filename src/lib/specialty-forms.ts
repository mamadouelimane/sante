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
    { key: "oph_pediatrique", label: "Dépistage visuel de l'enfant", ref: "AAP, Société française d'ophtalmologie pédiatrique", fields: [n("av_od", "Acuité OD (décimale)"), n("av_og", "Acuité OG (décimale)"), b("strabisme", "Strabisme"), b("leucocorie", "Reflet pupillaire blanc (leucocorie)")] },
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
    { key: "endo_thyroide", label: "Thyroïde : bilan et nodule", ref: "ETA, EU-TIRADS 2017", fields: [n("tsh", "TSH", "mUI/l"), n("t4l", "T4 libre", "pmol/l", false), b("grossesse", "Grossesse en cours"),
      s("eu_tirads", "Nodule (EU-TIRADS)", [["2", "2 · bénin"], ["3", "3 · faible risque"], ["4", "4 · risque intermédiaire"], ["5", "5 · haut risque"]], false), n("taille_nodule_mm", "Taille du nodule", "mm", false)] },
  ] },
  nephrologie: { label: "Néphrologie", summary: "Maladie rénale chronique : stades KDIGO, préparation à la suppléance", forms: [
    { key: "nephro_mrc", label: "Maladie rénale chronique", ref: "KDIGO 2024", fields: [n("dfg", "DFG", "ml/min/1,73 m²"), n("albuminurie", "Albuminurie (RAC)", "mg/g", false)] },
    { key: "nephro_ira", label: "Insuffisance rénale aiguë", ref: "KDIGO 2012", fields: [n("creat_base", "Créatinine de base", "µmol/l"), n("creat_actuelle", "Créatinine actuelle", "µmol/l"), n("diurese_ml_kg_h", "Diurèse", "ml/kg/h", false), b("oligurie_12h", "Oligurie depuis plus de 12 h"), n("kaliemie", "Kaliémie", "mmol/l", false), b("dialyse", "Dialyse débutée")] },
  ] },
  hematologie: { label: "Hématologie", summary: "Drépanocytose : doppler transcrânien, hydroxyurée, prophylaxie", forms: [
    { key: "hemato_drepanocytose", label: "Suivi de la drépanocytose", ref: "NHLBI 2014, essai STOP, OMS", fields: [
      s("genotype", "Génotype", [["ss", "SS"], ["sc", "SC"], ["sb0", "Sβ0-thalassémie"], ["sb_plus", "Sβ+-thalassémie"]]), n("hb", "Hémoglobine", "g/dl"),
      n("doppler_vmax", "Doppler transcrânien (vitesse max.)", "cm/s", false), n("crises_an", "Crises vaso-occlusives par an", undefined, false), b("hydroxyuree", "Sous hydroxyurée"), b("penicilline_prophylaxie", "Pénicilline prophylactique (enfant)")] },
    { key: "hemato_anemie", label: "Anémie", ref: "OMS 2024 (seuils d'hémoglobine)", fields: [n("hb", "Hémoglobine", "g/dl"), n("vgm", "VGM", "fl", false), b("grossesse", "Grossesse en cours"), b("mal_toleree", "Mal tolérée (dyspnée, tachycardie, angor)")] },
  ] },
  infectiologie: { label: "Infectiologie", summary: "VIH (charge virale, CD4), paludisme grave", forms: [
    { key: "infect_vih", label: "Suivi VIH", ref: "OMS 2021", fields: [n("charge_virale", "Charge virale", "copies/ml", false), n("cd4", "CD4", "/mm³", false), t("arv", "Schéma ARV", true)] },
    { key: "infect_paludisme", label: "Paludisme : critères de gravité", ref: "OMS 2023", fields: [
      s("tdr", "TDR ou goutte épaisse", [["positif", "Positif"], ["negatif", "Négatif"]]), b("troubles_conscience", "Troubles de la conscience"), b("convulsions", "Convulsions répétées"),
      b("prostration", "Prostration"), b("detresse_respiratoire", "Détresse respiratoire"), b("ictere", "Ictère"), b("hemoglobinurie", "Urines foncées"), n("hb", "Hémoglobine", "g/dl", false), n("glycemie", "Glycémie", "g/l", false)] },
    { key: "infect_hepatite_b", label: "Hépatite B", ref: "OMS 2024", fields: [s("aghbs", "AgHBs", [["positif", "Positif"], ["negatif", "Négatif"]]), n("adn_vhb", "ADN du VHB", "UI/ml", false), n("alat", "ALAT", "UI/l", false), n("apri", "Score APRI", undefined, false), b("cirrhose", "Cirrhose clinique ou échographique"), b("grossesse", "Grossesse en cours"), b("sous_traitement", "Déjà sous ténofovir")] },
  ] },
  dermatologie: { label: "Dermatologie et brûlés", summary: "Brûlures (formule de Parkland), lésions pigmentées (ABCDE)", forms: [
    { key: "derm_brulure", label: "Brûlure", ref: "Formule de Parkland, ABA", fields: [n("scb_pct", "Surface brûlée (2e et 3e degrés)", "%"), n("poids", "Poids", "kg"), b("zones_fonctionnelles", "Visage, mains, périnée, plis"), b("inhalation", "Inhalation de fumées")] },
    { key: "derm_abcde", label: "Lésion pigmentée (ABCDE)", ref: "ABCDE du mélanome", fields: [b("asymetrie", "Asymétrie"), b("bords", "Bords irréguliers"), b("couleur", "Couleur hétérogène"), b("diametre_6mm", "Diamètre > 6 mm"), b("evolution", "Évolution récente")] },
  ] },
  rhumatologie: { label: "Rhumatologie", summary: "Activité de la polyarthrite rhumatoïde (DAS28-CRP)", forms: [
    { key: "rhumato_das28", label: "DAS28-CRP", ref: "EULAR", fields: [n("douloureuses", "Articulations douloureuses (sur 28)"), n("gonflees", "Articulations gonflées (sur 28)"), n("crp", "CRP", "mg/l"), n("appreciation_patient", "Appréciation globale du patient (0 à 100)")] },
    { key: "rhumato_goutte", label: "Goutte", ref: "EULAR 2016, ACR 2020", fields: [n("uricemie", "Uricémie", "µmol/l"), b("tophus", "Tophus"), b("crise_aigue", "Crise articulaire en cours"), b("fievre", "Fièvre")] },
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
    { key: "gyneco_sein", label: "Sénologie (BI-RADS)", ref: "ACR BI-RADS 5e édition", fields: [s("birads", "Classification BI-RADS", [["0", "0 · incomplet"], ["1", "1 · normal"], ["2", "2 · bénin"], ["3", "3 · probablement bénin"], ["4", "4 · suspect"], ["5", "5 · très suspect"], ["6", "6 · cancer prouvé"]]), b("ecoulement_sanglant", "Écoulement mamelonnaire sanglant")] },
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
  neonatologie: { label: "Néonatologie", summary: "Apgar, ictère et seuils de photothérapie, prématurité et faible poids de naissance", forms: [
    { key: "neonat_apgar", label: "Score d'Apgar", ref: "AAP, ILCOR 2020", fields: [n("apgar_1", "Apgar à 1 min"), n("apgar_5", "Apgar à 5 min"), n("apgar_10", "Apgar à 10 min", undefined, false), b("ventilation", "Ventilation au masque"), b("pediatre_present", "Pédiatre présent")] },
    { key: "neonat_ictere", label: "Ictère néonatal", ref: "NICE CG98", fields: [n("age_heures", "Âge", "heures"), n("bilirubine", "Bilirubine totale", "µmol/l"), n("terme_sa", "Terme de naissance", "SA"), b("facteur_risque", "Facteur de risque (hémolyse, G6PD, sepsis)"), b("signes_neuro", "Signes neurologiques")] },
    { key: "neonat_poids", label: "Prématurité et faible poids", ref: "OMS 2022 (soins du nouveau-né prématuré)", fields: [n("poids_g", "Poids de naissance", "g"), n("terme_sa", "Terme", "SA"), b("kangourou", "Méthode mère kangourou débutée"), b("vitamine_k", "Vitamine K administrée")] },
  ] },
  chirurgie_viscerale: { label: "Chirurgie viscérale et digestive", summary: "Appendicite (Alvarado), pancréatite aiguë (BISAP)", forms: [
    { key: "visc_alvarado", label: "Douleur de la fosse iliaque droite (Alvarado)", ref: "Alvarado 1986, WSES 2020", fields: [b("migration_fid", "Douleur migrant vers la FID"), b("anorexie", "Anorexie"), b("nausees", "Nausées, vomissements"), b("defense_fid", "Défense en FID"), b("rebond", "Douleur à la décompression"), b("fievre", "Température ≥ 37,3 °C"), b("leucocytose", "Leucocytes > 10 000"), b("polynucleose", "Polynucléose > 75 %"), b("peritonite", "Défense généralisée")] },
    { key: "visc_bisap", label: "Pancréatite aiguë (BISAP)", ref: "Wu 2008, Atlanta révisée", fields: [n("uree", "Urée", "mmol/l"), b("troubles_conscience", "Troubles de la conscience"), b("sirs", "SIRS (≥ 2 critères)"), b("epanchement_pleural", "Épanchement pleural")] },
  ] },
  neurochirurgie: { label: "Neurochirurgie", summary: "Traumatisme crânien (Glasgow, règle canadienne), hémorragie méningée (WFNS)", forms: [
    { key: "nch_glasgow", label: "Traumatisme crânien", ref: "Glasgow, Canadian CT Head Rule", fields: [n("yeux", "Ouverture des yeux (1 à 4)"), n("verbal", "Réponse verbale (1 à 5)"), n("moteur", "Réponse motrice (1 à 6)"),
      s("pupilles", "Pupilles", [["normales", "Égales et réactives"], ["anisocorie", "Anisocorie"], ["areactives", "Aréactives"]]), b("deux_heures", "Glasgow < 15 à 2 h"), b("fracture_ouverte", "Suspicion de fracture ouverte ou embarrure"), b("fracture_base", "Signe de fracture de la base"), b("vomissements", "Au moins 2 vomissements"), b("anticoagule", "Sous anticoagulant")] },
    { key: "nch_wfns", label: "Hémorragie méningée (WFNS)", ref: "WFNS, AHA 2023", fields: [n("glasgow", "Glasgow (3 à 15)"), b("deficit_moteur", "Déficit moteur")] },
  ] },
  cardiologie_interventionnelle: { label: "Cardiologie interventionnelle", summary: "Infarctus avec sus-décalage : délais de reperfusion, Killip", forms: [
    { key: "ci_stemi", label: "Infarctus ST+ (STEMI)", ref: "ESC 2023 (syndromes coronaires aigus)", fields: [n("delai_symptomes_h", "Délai depuis les symptômes", "h"), n("porte_ballon_min", "Délai porte-ballon", "min", false),
      s("killip", "Classe de Killip", [["1", "I · pas d'insuffisance cardiaque"], ["2", "II · crépitants, B3"], ["3", "III · œdème pulmonaire"], ["4", "IV · choc cardiogénique"]]), b("thrombolyse", "Thrombolyse faite"), b("double_antiagregation", "Double antiagrégation donnée")] },
  ] },
  allergologie: { label: "Allergologie", summary: "Anaphylaxie : critères, adrénaline, éducation", forms: [
    { key: "allergo_anaphylaxie", label: "Réaction allergique aiguë", ref: "World Allergy Organization 2020", fields: [b("cutaneo_muqueux", "Urticaire, œdème cutanéo-muqueux"), b("respiratoire", "Dyspnée, bronchospasme, stridor"), b("hypotension", "Hypotension, malaise"), b("digestif", "Douleurs abdominales, vomissements"), b("adrenaline_im", "Adrénaline IM administrée"), t("allergene", "Allergène suspect")] },
  ] },
  medecine_interne: { label: "Médecine interne et maladie thrombo-embolique", summary: "Embolie pulmonaire (Wells, D-dimères ajustés à l'âge), thrombose veineuse (Wells)", forms: [
    { key: "mi_wells_ep", label: "Suspicion d'embolie pulmonaire", ref: "Wells, ESC 2019", fields: [b("signes_tvp", "Signes de TVP"), b("ep_plus_probable", "EP diagnostic le plus probable"), b("fc_100", "Fréquence cardiaque > 100"), b("immobilisation", "Immobilisation ou chirurgie récente"), b("antecedent_mte", "Antécédent de TVP ou d'EP"), b("hemoptysie", "Hémoptysie"), b("cancer", "Cancer actif"), n("d_dimeres", "D-dimères", "µg/l", false)] },
    { key: "mi_wells_tvp", label: "Suspicion de thrombose veineuse", ref: "Wells 2003", fields: [b("cancer", "Cancer actif"), b("paralysie", "Paralysie ou plâtre"), b("alitement", "Alitement > 3 j ou chirurgie"), b("douleur_trajet", "Douleur sur un trajet veineux"), b("oedeme_jambe", "Œdème de toute la jambe"), b("mollet_3cm", "Mollet > 3 cm du côté sain"), b("godet", "Œdème prenant le godet"), b("veines_collaterales", "Veines superficielles collatérales"), b("antecedent_tvp", "Antécédent de TVP"), b("autre_diagnostic", "Autre diagnostic au moins aussi probable")] },
  ] },
  chirurgie_vasculaire: { label: "Chirurgie vasculaire", summary: "Artériopathie des membres inférieurs (index de pression systolique)", forms: [
    { key: "vasc_ips", label: "Index de pression systolique", ref: "ESC/ESVS 2024", fields: [n("pas_bras", "PAS humérale", "mmHg"), n("pas_cheville_d", "PAS cheville droite", "mmHg"), n("pas_cheville_g", "PAS cheville gauche", "mmHg"), b("douleur_repos", "Douleur de décubitus"), b("trouble_trophique", "Ulcère ou gangrène")] },
  ] },
  addictologie: { label: "Addictologie", summary: "Alcool (AUDIT-C, sevrage), tabac (dépendance HSI)", forms: [
    { key: "addicto_auditc", label: "Alcool (AUDIT-C)", ref: "OMS AUDIT", fields: [n("frequence", "Fréquence de consommation (0 à 4)"), n("quantite", "Verres un jour typique (0 à 4)"), n("six_verres", "Six verres ou plus en une occasion (0 à 4)"), b("sevrage", "Signes de sevrage")] },
    { key: "addicto_tabac", label: "Tabac", ref: "Heaviness of Smoking Index, OMS 5 A", fields: [n("cigarettes_jour", "Cigarettes par jour"), s("premiere_cigarette", "Première cigarette après le réveil", [["moins_5", "Dans les 5 min"], ["6_30", "6 à 30 min"], ["31_60", "31 à 60 min"], ["plus_60", "Après 60 min"]])] },
  ] },
  algologie: { label: "Douleur chronique (algologie)", summary: "Douleur neuropathique (DN4), intensité", forms: [
    { key: "douleur_dn4", label: "Questionnaire DN4", ref: "Bouhassira 2005", fields: [n("intensite", "Intensité (EN 0 à 10)"), b("brulure", "Brûlure"), b("froid_douloureux", "Sensation de froid douloureux"), b("decharges", "Décharges électriques"), b("fourmillements", "Fourmillements"), b("picotements", "Picotements"), b("engourdissement", "Engourdissement"), b("demangeaisons", "Démangeaisons"), b("hypoesthesie_tact", "Hypoesthésie au tact"), b("hypoesthesie_piqure", "Hypoesthésie à la piqûre"), b("allodynie", "Douleur au frottement")] },
  ] },
  chirurgie_pediatrique: { label: "Chirurgie pédiatrique", summary: "Appendicite de l'enfant, invagination, torsion du testicule, apports périopératoires", forms: [
    { key: "chirped_appendicite", label: "Appendicite de l'enfant (PAS)", ref: "Pediatric Appendicitis Score (Samuel 2002)", fields: [b("douleur_toux_saut", "Douleur FID à la toux, à la percussion ou au saut"), b("anorexie", "Anorexie"), b("fievre_38", "Fièvre ≥ 38 °C"), b("nausees_vomissements", "Nausées, vomissements"), b("douleur_fid", "Douleur en fosse iliaque droite"), b("leucocytes_10000", "Leucocytes > 10 000"), b("pnn_7500", "Polynucléaires > 7 500"), b("migration", "Migration de la douleur")] },
    { key: "chirped_invagination", label: "Invagination intestinale aiguë", ref: "ESPR, SFCP", fields: [n("age_mois", "Âge", "mois"), b("crises_douloureuses", "Crises douloureuses paroxystiques"), b("vomissements", "Vomissements"), b("rectorragies", "Rectorragies"), b("boudin", "Boudin palpable"), s("echographie", "Échographie", [["non_faite", "Non faite"], ["negative", "Négative"], ["positive", "Positive (image en cocarde)"]], false), b("choc", "État de choc"), b("peritonite", "Péritonite")] },
    { key: "chirped_testicule", label: "Bourse aiguë (TWIST)", ref: "Score TWIST (Barbosa 2013)", fields: [n("heures_depuis_debut", "Délai depuis le début", "h"), b("oedeme_testiculaire", "Œdème testiculaire"), b("testicule_dur", "Testicule dur"), b("reflexe_cremasterien_absent", "Réflexe crémastérien absent"), b("nausees_vomissements", "Nausées, vomissements"), b("testicule_ascensionne", "Testicule ascensionné")] },
    { key: "chirped_hydratation", label: "Apports hydriques périopératoires", ref: "Holliday-Segar (4-2-1), ESAIC 2022", fields: [n("poids", "Poids", "kg"), n("jeune_liquides_h", "Jeûne des liquides", "h"), b("solute_hypotonique", "Soluté hypotonique prévu")] },
  ] },
  medecine_nucleaire: { label: "Médecine nucléaire", summary: "Iode 131 (radioprotection), scintigraphies et TEP (activités de référence, glycémie, grossesse)", forms: [
    { key: "nm_iode131", label: "Traitement par iode 131", ref: "EANM, Autorité de radioprotection", fields: [t("indication", "Indication (Basedow, nodule toxique, cancer différencié)", true), n("activite_mbq", "Activité", "MBq"), s("test_grossesse", "Test de grossesse < 72 h", [["negatif", "Négatif"], ["non_concernee", "Non concernée"]], false), b("allaitement", "Allaitement en cours"), n("debit_1m_usv_h", "Débit de dose à 1 m (avant sortie)", "µSv/h", false)] },
    { key: "nm_scintigraphie", label: "Scintigraphie ou TEP", ref: "EANM (activités de référence, indicatives)", fields: [s("examen", "Examen", [["osseuse", "Scintigraphie osseuse"], ["thyroide", "Scintigraphie thyroïdienne"], ["myocardique", "Perfusion myocardique"], ["renale", "Scintigraphie rénale"], ["pulmonaire", "Scintigraphie pulmonaire"], ["tep_fdg", "TEP-FDG"]]), n("poids", "Poids", "kg"), n("activite_mbq", "Activité injectée", "MBq"), n("glycemie", "Glycémie (TEP-FDG)", "g/l", false), b("grossesse", "Grossesse"), b("allaitement", "Allaitement"), t("justification", "Justification si grossesse")] },
  ] },
  genetique: { label: "Génétique médicale", summary: "Drépanocytose dans le couple, oncogénétique, dépistage de la trisomie 21", forms: [
    { key: "gen_drepanocytose_couple", label: "Conseil génétique : drépanocytose", ref: "OMS (prévention des hémoglobinopathies)", fields: [s("genotype_mere", "Génotype de la mère", [["AA", "AA"], ["AS", "AS (porteuse)"], ["AC", "AC"], ["SS", "SS"], ["SC", "SC"]]), s("genotype_pere", "Génotype du père", [["AA", "AA"], ["AS", "AS (porteur)"], ["AC", "AC"], ["SS", "SS"], ["SC", "SC"]]), b("consentement", "Consentement écrit recueilli"), b("conseil_fait", "Conseil génétique délivré au couple")] },
    { key: "gen_oncogenetique", label: "Orientation en oncogénétique", ref: "NCCN 2024, critères d'Amsterdam II", fields: [b("sein_avant_45", "Cancer du sein avant 45 ans"), b("ovaire", "Cancer de l'ovaire"), b("sein_homme", "Cancer du sein chez l'homme"), b("triple_negatif_avant_60", "Sein triple négatif avant 60 ans"), b("deux_apparentes_sein_ovaire", "Deux apparentés ou plus sein/ovaire"), b("pancreas_prostate_metastatique", "Pancréas ou prostate métastatique"), b("trois_apparentes_lynch", "Trois apparentés avec cancer du spectre de Lynch"), b("deux_generations", "Sur deux générations successives"), b("un_avant_50", "Au moins un avant 50 ans"), b("oriente", "Patient orienté")] },
    { key: "gen_trisomie21", label: "Dépistage de la trisomie 21", ref: "CNGOF, ISUOG", fields: [n("risque_1_sur", "Risque combiné (1 sur …)"), n("clarte_nucale_mm", "Clarté nucale", "mm", false)] },
  ] },
  medecine_sport: { label: "Médecine du sport", summary: "Visite de non-contre-indication (cœur du sportif), commotion cérébrale", forms: [
    { key: "sport_preparticipation", label: "Visite de non-contre-indication", ref: "ESC 2020 (cardiologie du sport), critères ECG internationaux 2017", fields: [b("syncope_effort", "Syncope à l'effort"), b("douleur_thoracique_effort", "Douleur thoracique à l'effort"), b("dyspnee_inhabituelle", "Essoufflement inhabituel"), b("palpitations", "Palpitations"), b("mort_subite_familiale", "Mort subite familiale avant 50 ans"), b("cardiomyopathie_familiale", "Cardiomyopathie familiale"), b("souffle", "Souffle cardiaque"), n("pas", "PA systolique", "mmHg", false), s("ecg", "ECG de repos", [["normal", "Normal ou adaptations du sportif"], ["limite", "Anomalies limites isolées"], ["anormal", "Anormal"], ["non_fait", "Non fait"]])] },
    { key: "sport_commotion", label: "Commotion cérébrale du sportif", ref: "Consensus d'Amsterdam 2022 (SCAT6)", fields: [n("nb_symptomes", "Nombre de symptômes (0 à 22)"), n("severite_symptomes", "Score de sévérité (0 à 132)", undefined, false), b("perte_connaissance", "Perte de connaissance"), b("convulsion", "Convulsion"), b("aggravation", "Aggravation des symptômes"), b("douleur_cervicale", "Douleur cervicale"), b("vomissements_repetes", "Vomissements répétés"), b("deficit", "Déficit moteur ou sensitif"), b("confusion", "Confusion, agitation")] },
  ] },
  grands_brules: { label: "Centre des grands brûlés", summary: "Évaluation initiale (Parkland, Baux, transfert), réanimation guidée par la diurèse, sepsis du brûlé", forms: [
    { key: "brule_evaluation", label: "Évaluation initiale du brûlé", ref: "Parkland, ABA (critères de transfert), Baux révisé", fields: [n("scb_pct", "Surface brûlée 2e et 3e degrés", "%"), n("scb_3e_pct", "Dont 3e degré", "%", false), n("poids", "Poids", "kg"), b("zones_fonctionnelles", "Visage, mains, pieds, périnée, articulations"), b("inhalation", "Inhalation de fumées"), b("electrique", "Brûlure électrique"), b("chimique", "Brûlure chimique"), b("circonferentielle", "Brûlure circonférentielle"), b("comorbidites", "Comorbidités ou traumatisme associé")] },
    { key: "brule_reanimation", label: "Réanimation horaire", ref: "ABA, ISBI 2016", fields: [n("poids", "Poids", "kg"), n("diurese_ml_h", "Diurèse de la dernière heure", "ml/h"), n("volume_perfuse_24h_ml", "Volume perfusé depuis la brûlure", "ml", false), n("scb_pct", "Surface brûlée", "%", false), b("myoglobinurie", "Myoglobinurie (électrisation)")] },
    { key: "brule_sepsis", label: "Sepsis du brûlé", ref: "Critères ABA 2007", fields: [b("temperature_anormale", "Température > 39 °C ou < 36,5 °C"), b("tachycardie_110", "Fréquence cardiaque > 110"), b("tachypnee_25", "Fréquence respiratoire > 25"), b("thrombopenie", "Thrombopénie < 100 000"), b("hyperglycemie", "Hyperglycémie non expliquée"), b("intolerance_alimentaire", "Intolérance de la nutrition entérale"), b("plaie_modifiee", "Modification de l'aspect de la plaie")] },
  ] },
  chirurgie_cardiothoracique: { label: "Chirurgie thoracique et cardiovasculaire", summary: "EuroSCORE II, opérabilité avant résection pulmonaire, drainage thoracique postopératoire", forms: [
    { key: "ctc_euroscore", label: "EuroSCORE II", ref: "Nashef 2012 (EuroSCORE II)", fields: [s("nyha", "Classe NYHA", [["1", "I"], ["2", "II"], ["3", "III"], ["4", "IV"]]), s("fevg", "Fonction ventriculaire gauche", [["bonne", "Bonne (> 50 %)"], ["moderee", "Modérée (31–50 %)"], ["alteree", "Altérée (21–30 %)"], ["tres_alteree", "Très altérée (≤ 20 %)"]]),
      n("clairance", "Clairance de la créatinine (Cockcroft)", "ml/min", false), b("dialyse", "Dialyse"), b("arteriopathie", "Artériopathie extracardiaque"), b("mobilite_reduite", "Mobilité réduite"), b("chirurgie_cardiaque_anterieure", "Chirurgie cardiaque antérieure"), b("bpco", "Bronchopneumopathie chronique"), b("endocardite_active", "Endocardite active"), b("etat_critique", "État préopératoire critique"), b("diabete_insuline", "Diabète sous insuline"), b("angor_ccs4", "Angor CCS 4"), b("infarctus_recent", "Infarctus < 90 jours"),
      s("paps", "Pression artérielle pulmonaire systolique", [["inf_31", "< 31 mmHg"], ["31_55", "31–55 mmHg"], ["sup_55", "≥ 55 mmHg"]], false), s("urgence", "Urgence", [["programme", "Programmée"], ["urgent", "Urgente"], ["emergence", "En extrême urgence"], ["sauvetage", "De sauvetage"]], false),
      s("poids_intervention", "Intervention", [["pontage_seul", "Pontage isolé"], ["un_geste", "Un geste autre que pontage"], ["deux_gestes", "Deux gestes"], ["trois_gestes", "Trois gestes ou plus"]], false), b("aorte_thoracique", "Chirurgie de l'aorte thoracique")] },
    { key: "ctc_operabilite_pulmonaire", label: "Opérabilité avant résection pulmonaire", ref: "ERS/ESTS 2009, BTS", fields: [n("vems_pct", "VEMS préopératoire", "% théorique"), n("dlco_pct", "DLCO préopératoire", "% théorique"), n("segments_reseques", "Segments fonctionnels réséqués (sur 19)"), n("vo2max", "VO2 max", "ml/kg/min", false)] },
    { key: "ctc_drainage", label: "Drainage thoracique postopératoire", ref: "STS, EACTS", fields: [n("saignement_h1", "Saignement de la 1re heure", "ml", false), n("saignement_moyen_ml_h", "Saignement horaire moyen", "ml/h"), n("heures_consecutives", "Sur combien d'heures consécutives", "h", false), b("signes_tamponnade", "Signes de tamponnade"), n("fuite_aerienne_jours", "Fuite aérienne depuis", "jours", false)] },
  ] },
  maxillo_faciale: { label: "Chirurgie maxillo-faciale", summary: "Traumatisme facial, cellulite d'origine dentaire, noma", forms: [
    { key: "mf_traumatisme", label: "Traumatisme facial", ref: "AO CMF, SFSCMFCO", fields: [b("voies_aeriennes_menacees", "Voies aériennes menacées"), b("limitation_oculomotrice", "Limitation oculomotrice, diplopie"), b("baisse_acuite", "Baisse d'acuité visuelle"), b("hematome_cloison", "Hématome de la cloison nasale"), b("rhinorrhee_claire", "Rhinorrhée claire"), b("trouble_articule", "Trouble de l'articulé dentaire"), b("fracture_ouverte", "Fracture ouverte"), b("anesthesie_v2", "Anesthésie sous-orbitaire")] },
    { key: "mf_cellulite", label: "Cellulite d'origine dentaire", ref: "SFCO, HAS", fields: [n("ouverture_buccale_mm", "Ouverture buccale", "mm", false), b("dysphagie", "Dysphagie, odynophagie"), b("dyspnee", "Dyspnée"), b("plancher_buccal", "Atteinte du plancher buccal"), b("extension_cervicale", "Extension cervicale"), b("voix_etouffee", "Voix étouffée"), b("ains_pris", "Anti-inflammatoires pris"), b("terrain_fragile", "Diabète ou immunodépression")] },
    { key: "mf_noma", label: "Noma", ref: "OMS (maladie tropicale négligée, 2023)", fields: [s("stade", "Stade OMS", [["0", "0 · gingivite simple"], ["1", "1 · gingivite ulcéro-nécrotique"], ["2", "2 · œdème"], ["3", "3 · gangrène"], ["4", "4 · cicatrisation"], ["5", "5 · séquelles"]]), b("malnutrition", "Malnutrition associée"), b("declare", "Cas déclaré au district sanitaire")] },
  ] },
  medecine_hyperbare: { label: "Médecine hyperbare", summary: "Indications et contre-indications de l'oxygénothérapie hyperbare, suivi des séances", forms: [
    { key: "hbo_indication", label: "Indication d'oxygénothérapie hyperbare", ref: "ECHM 2016 (10e conférence européenne de consensus)", fields: [s("indication", "Indication", [["co", "Intoxication au monoxyde de carbone"], ["accident_decompression", "Accident de décompression"], ["embolie_gazeuse", "Embolie gazeuse"], ["infection_necrosante", "Infection nécrosante des tissus mous"], ["ecrasement", "Écrasement, ischémie traumatique"], ["lesions_radiques", "Lésions radiques"], ["surdite_brusque", "Surdité brusque"], ["pied_diabetique", "Plaie du pied diabétique"], ["autre", "Autre"]]),
      n("hbco_pct", "HbCO", "%", false), b("perte_connaissance", "Perte de connaissance"), b("signes_neuro", "Signes neurologiques"), b("grossesse", "Grossesse"), b("pneumothorax_non_draine", "Pneumothorax non drainé"), b("oreilles_non_equilibrables", "Impossibilité d'équilibrer les oreilles"), b("epilepsie_non_controlee", "Épilepsie non contrôlée"), b("bleomycine", "Bléomycine reçue")] },
    { key: "hbo_seance", label: "Séance en caisson", ref: "ECHM, SMHEP", fields: [n("numero_seance", "Numéro de séance"), n("pression_ata", "Pression", "ATA"), n("duree_min", "Durée", "min"), b("diabetique", "Patient diabétique"), n("glycemie", "Glycémie avant séance", "g/l", false), b("douleur_oreille", "Otalgie"), b("convulsion", "Convulsion (crise hyperoxique)")] },
  ] },
  transplantation: { label: "Transplantation d'organes", summary: "Bilan du receveur, suivi de greffe rénale, score MELD-Na", forms: [
    { key: "tx_bilan_receveur", label: "Bilan prétransplantation du receveur", ref: "KDIGO 2020 (candidat à la greffe rénale)", fields: [b("groupe_abo", "Groupe ABO (deux déterminations)"), b("typage_hla", "Typage HLA et anticorps anti-HLA"), b("serologies_vih_vhb_vhc", "Sérologies VIH, VHB, VHC"), b("serologies_cmv_ebv", "Sérologies CMV, EBV, toxoplasmose"), b("bilan_dentaire", "Bilan dentaire"), b("depistage_cancers", "Dépistage des cancers"), b("vaccinations", "Vaccinations à jour"), b("bilan_cardiaque", "Bilan cardiovasculaire"), b("evaluation_psychosociale", "Évaluation psychosociale"),
      s("cross_match", "Cross-match avec le donneur", [["negatif", "Négatif"], ["positif", "Positif"], ["non_fait", "Non fait"]], false), b("greffe_programmee", "Greffe programmée")] },
    { key: "tx_suivi_rein", label: "Suivi de greffe rénale", ref: "KDIGO 2009 (soins du transplanté rénal)", fields: [n("mois_post_greffe", "Délai depuis la greffe", "mois"), n("creat_reference", "Créatinine de référence", "µmol/l"), n("creat_actuelle", "Créatinine actuelle", "µmol/l"), n("tacrolimus", "Tacrolimus résiduel", "ng/ml", false), b("dsa_positif", "Anticorps anti-HLA du donneur (DSA)"), n("bk_viremie", "Virémie BK", "copies/ml", false), b("cmv_positif", "Réplication CMV"), b("fievre", "Fièvre")] },
    { key: "tx_meld", label: "Score MELD-Na (greffe hépatique)", ref: "UNOS/OPTN 2016", fields: [n("bilirubine", "Bilirubine totale", "µmol/l"), n("inr", "INR"), n("creatinine", "Créatinine", "µmol/l"), n("natremie", "Natrémie", "mmol/l"), b("dialyse", "Dialyse (≥ 2 fois la dernière semaine)")] },
  ] },
};

export const LEVEL: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = { normal: { label: "Sans alerte", tone: "ok" }, attention: { label: "Attention", tone: "warn" }, urgent: { label: "Urgent", tone: "danger" } };
export const formOf = (code: string, key: string) => SPECIALTIES[code]?.forms.find((f) => f.key === key);

/** Spécialité et définition d'un formulaire à partir de sa seule clé. */
export function formByKey(form: string): { code: string; specialty: SpecialtyDef; def: FormDef } | null {
  for (const [code, specialty] of Object.entries(SPECIALTIES)) {
    const def = specialty.forms.find((f) => f.key === form);
    if (def) return { code, specialty, def };
  }
  return null;
}
