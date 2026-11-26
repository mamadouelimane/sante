-- Lot 119 : spécialités complémentaires (quatrième volet).
--   Chirurgie thoracique et cardiovasculaire : EuroSCORE II (mortalité opératoire prédite), opérabilité avant résection
--     pulmonaire (VEMS et DLCO prédits postopératoires, VO2 max, ERS/ESTS), drainage thoracique postopératoire
--     (saignement, tamponnade, fuite aérienne prolongée).
--   Chirurgie maxillo-faciale : traumatisme facial (voies aériennes, incarcération musculaire, hématome de cloison,
--     brèche ostéoméningée), cellulite d'origine dentaire (signes de gravité), noma (stades OMS, maladie tropicale
--     négligée, prise en charge et déclaration).
--   Médecine hyperbare : indication et contre-indications de l'oxygénothérapie hyperbare (pneumothorax non drainé
--     bloquant), suivi de séance (barotraumatisme, crise hyperoxique, glycémie du diabétique).
--   Transplantation : bilan prétransplantation du receveur (cross-match bloquant), suivi de greffe rénale (créatinine,
--     tacrolimus selon le délai, anticorps anti-HLA du donneur, BK virus, CMV), score MELD-Na (liste hépatique).

create or replace function specialty_compute_ext3(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'; a text[] := '{}'; lvl text := 'normal'; tm boolean; x numeric; y numeric; z numeric; w numeric; v numeric; s int; t text; u text; i int; miss text[] := '{}';
begin
  case p_form
  -- ---------------------------------------------------------------- chirurgie thoracique et cardiovasculaire
  when 'ctc_euroscore' then
    x := sx_num(p, 'clairance', 0, 250); t := sx_txt(p, 'nyha'); u := sx_txt(p, 'fevg');
    if t is null or u is null then raise exception 'Classe NYHA et fonction ventriculaire gauche obligatoires'; end if;
    y := -5.324537 + 0.0285181 * (case when p_age <= 60 then 1 else p_age - 59 end)
       + (case when p_sex = 'F' then 0.2196434 else 0 end)
       + (case when sx_bool(p, 'dialyse') then 0.6421508 when x is null or x > 85 then 0 when x >= 50 then 0.303553 else 0.8592256 end)
       + (case when sx_bool(p, 'arteriopathie') then 0.5360268 else 0 end) + (case when sx_bool(p, 'mobilite_reduite') then 0.2407181 else 0 end)
       + (case when sx_bool(p, 'chirurgie_cardiaque_anterieure') then 1.118599 else 0 end) + (case when sx_bool(p, 'bpco') then 0.1886564 else 0 end)
       + (case when sx_bool(p, 'endocardite_active') then 0.6194522 else 0 end) + (case when sx_bool(p, 'etat_critique') then 1.086517 else 0 end)
       + (case when sx_bool(p, 'diabete_insuline') then 0.3542749 else 0 end)
       + (case t when '2' then 0.1070545 when '3' then 0.2958358 when '4' then 0.5597929 else 0 end)
       + (case when sx_bool(p, 'angor_ccs4') then 0.2226147 else 0 end)
       + (case u when 'moderee' then 0.3150652 when 'alteree' then 0.8084096 when 'tres_alteree' then 0.9346919 else 0 end)
       + (case when sx_bool(p, 'infarctus_recent') then 0.1528943 else 0 end)
       + (case sx_txt(p, 'paps') when '31_55' then 0.1788899 when 'sup_55' then 0.3491475 else 0 end)
       + (case sx_txt(p, 'urgence') when 'urgent' then 0.3174673 when 'emergence' then 0.7039121 when 'sauvetage' then 1.362947 else 0 end)
       + (case sx_txt(p, 'poids_intervention') when 'pontage_seul' then 0 when 'un_geste' then 0.0062118 when 'deux_gestes' then 0.5521478 when 'trois_gestes' then 0.9724533 else 0 end)
       + (case when sx_bool(p, 'aorte_thoracique') then 0.6527205 else 0 end);
    z := round(100 * exp(y) / (1 + exp(y)), 2);
    r := jsonb_build_object('euroscore_ii_pct', z, 'risque', case when z >= 10 then 'très élevé' when z >= 5 then 'élevé' when z >= 2 then 'intermédiaire' else 'faible' end);
    if z >= 10 then a := a || format('EuroSCORE II %s %% : décision en Heart Team (alternatives percutanées : TAVI, angioplastie), information éclairée du patient', z); lvl := 'urgent';
    elsif z >= 5 then a := a || format('EuroSCORE II %s %% : discussion en Heart Team recommandée', z); lvl := 'attention'; end if;
    if sx_bool(p, 'endocardite_active') then a := a || text 'Endocardite active : indication et délai opératoire discutés en équipe endocardite'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := z < 5;
  when 'ctc_operabilite_pulmonaire' then
    x := sx_num(p, 'vems_pct', 5, 150, true); y := sx_num(p, 'dlco_pct', 5, 150, true); s := sx_num(p, 'segments_reseques', 0, 19, true)::int; v := sx_num(p, 'vo2max', 3, 60);
    z := round(x * (1 - s / 19.0)); w := round(y * (1 - s / 19.0));
    r := jsonb_build_object('vems_ppo_pct', z, 'dlco_ppo_pct', w,
      'risque', case when v is not null and v < 10 then 'très élevé' when z >= 60 and w >= 60 then 'faible' when z < 30 or w < 30 then 'élevé' else 'intermédiaire' end);
    if v is not null and v < 10 then a := a || format('VO2 max %s ml/kg/min < 10 : résection majeure contre-indiquée, discuter résection limitée ou radiothérapie stéréotaxique', v); lvl := 'urgent';
    elsif z < 30 or w < 30 then a := a || text 'VEMS ou DLCO prédit < 30 % : épreuve d''effort cardio-respiratoire (VO2 max) obligatoire avant décision'; lvl := 'attention';
    elsif z < 60 or w < 60 then a := a || text 'VEMS ou DLCO prédit entre 30 et 60 % : test d''effort simple (escaliers, navette) puis VO2 max si insuffisant'; lvl := 'attention'; end if;
    if v is not null and v between 10 and 20 and lvl = 'normal' then a := a || text 'VO2 max entre 10 et 20 : risque modéré, réhabilitation préopératoire'; lvl := 'attention'; end if;
    tm := lvl = 'normal';
  when 'ctc_drainage' then
    x := sx_num(p, 'saignement_h1', 0, 5000); y := sx_num(p, 'saignement_moyen_ml_h', 0, 3000, true); z := sx_num(p, 'heures_consecutives', 0, 72); v := sx_num(p, 'fuite_aerienne_jours', 0, 60);
    r := jsonb_build_object('saignement_moyen_ml_h', y);
    if sx_bool(p, 'signes_tamponnade') then a := a || text 'Signes de tamponnade (hypotension, PVC élevée, chute du débit des drains) : échographie et reprise chirurgicale immédiate'; lvl := 'urgent'; end if;
    if coalesce(x, 0) > 400 or (y > 200 and coalesce(z, 0) >= 2) or (y > 100 and coalesce(z, 0) >= 4) then
      a := a || text 'Saignement au-delà des seuils de reprise (> 400 ml la 1re heure, > 200 ml/h sur 2 h ou > 100 ml/h sur 4 h) : bilan d''hémostase, correction, reprise chirurgicale'; lvl := 'urgent';
    elsif y > 100 then a := a || text 'Saignement > 100 ml/h : bilan d''hémostase (TCA, fibrinogène, plaquettes), contrôle horaire'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if coalesce(v, 0) > 5 then a := a || format('Fuite aérienne depuis %s jours : fuite prolongée, discuter valve unidirectionnelle, symphyse ou réintervention', v); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := lvl = 'normal';
  -- ---------------------------------------------------------------- chirurgie maxillo-faciale
  when 'mf_traumatisme' then
    if sx_bool(p, 'voies_aeriennes_menacees') then a := a || text 'Voies aériennes menacées (fracas, glossoptose, saignement) : position assise penchée en avant, intubation ou trachéotomie'; lvl := 'urgent'; end if;
    if sx_bool(p, 'limitation_oculomotrice') then
      a := a || text 'Limitation oculomotrice : incarcération musculaire possible (fracture du plancher), scanner et libération chirurgicale en urgence, surtout chez l''enfant'; lvl := 'urgent';
    end if;
    if sx_bool(p, 'baisse_acuite') then a := a || text 'Baisse d''acuité visuelle : neuropathie optique ou hématome rétrobulbaire, canthotomie latérale en urgence'; lvl := 'urgent'; end if;
    if sx_bool(p, 'hematome_cloison') then a := a || text 'Hématome de la cloison nasale : drainage dans les heures (risque de nécrose cartilagineuse)'; lvl := 'urgent'; end if;
    if sx_bool(p, 'rhinorrhee_claire') then a := a || text 'Rhinorrhée claire : brèche ostéoméningée suspectée, dosage de la bêta-2 transferrine, avis neurochirurgical'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'trouble_articule') then a := a || text 'Trouble de l''articulé dentaire : fracture mandibulaire ou maxillaire, ostéosynthèse programmée'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'fracture_ouverte') then a := a || text 'Fracture ouverte (mandibule) : antibioprophylaxie et vaccination antitétanique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'anesthesie_v2') then a := a || text 'Anesthésie du nerf infra-orbitaire : fracture du zygoma ou du plancher'; end if;
    r := jsonb_build_object('scanner', case when lvl = 'normal' then 'selon la clinique' else 'indiqué' end);
    tm := lvl = 'normal';
  when 'mf_cellulite' then
    x := sx_num(p, 'ouverture_buccale_mm', 0, 60);
    s := (case when x is not null and x < 20 then 1 else 0 end) + (case when sx_bool(p, 'dysphagie') then 1 else 0 end) + (case when sx_bool(p, 'dyspnee') then 1 else 0 end)
       + (case when sx_bool(p, 'plancher_buccal') then 1 else 0 end) + (case when sx_bool(p, 'extension_cervicale') then 1 else 0 end) + (case when sx_bool(p, 'voix_etouffee') then 1 else 0 end);
    r := jsonb_build_object('signes_gravite', s);
    if s > 0 then a := a || format('%s signe(s) de gravité : hospitalisation, scanner cervico-facial injecté, drainage chirurgical et avulsion de la dent causale, antibiothérapie IV (amoxicilline-acide clavulanique)', s); lvl := 'urgent'; end if;
    if sx_bool(p, 'dyspnee') or sx_bool(p, 'plancher_buccal') then a := a || text 'Angine de Ludwig ou atteinte des voies aériennes : intubation vigile ou trachéotomie, ne pas allonger le patient'; lvl := 'urgent'; end if;
    if sx_bool(p, 'ains_pris') then a := a || text 'Anti-inflammatoires non stéroïdiens pris : facteur d''aggravation, à arrêter'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'terrain_fragile') and lvl = 'normal' then a := a || text 'Diabète ou immunodépression : surveillance rapprochée, seuil d''hospitalisation abaissé'; lvl := 'attention'; end if;
    tm := s = 0;
  when 'mf_noma' then
    t := sx_txt(p, 'stade'); if t is null then raise exception 'Stade OMS obligatoire'; end if;
    r := jsonb_build_object('stade', t, 'libelle', case t when '0' then 'gingivite simple' when '1' then 'gingivite ulcéro-nécrotique aiguë' when '2' then 'stade œdémateux' when '3' then 'stade gangréneux' when '4' then 'stade cicatriciel' else 'séquelles' end);
    if t in ('1', '2', '3') then
      a := a || text 'Noma aigu : urgence médicale, amoxicilline et métronidazole, bains de bouche (chlorhexidine), réhydratation et renutrition (dépistage de la malnutrition), déclaration au district sanitaire'; lvl := 'urgent';
      if not sx_bool(p, 'declare') then a := a || text 'Cas non encore déclaré (maladie tropicale négligée OMS 2023)'; end if;
    elsif t = '0' then a := a || text 'Gingivite : hygiène bucco-dentaire, contrôle nutritionnel, revoir sous 7 jours'; lvl := 'attention';
    else a := a || text 'Séquelles : orientation vers la chirurgie reconstructrice et le soutien psychosocial'; lvl := 'attention'; end if;
    if sx_bool(p, 'malnutrition') then a := a || text 'Malnutrition associée : prise en charge PCIMA'; end if;
    tm := t in ('4', '5') or (t <> '0' and sx_bool(p, 'declare'));
  -- ---------------------------------------------------------------- médecine hyperbare
  when 'hbo_indication' then
    t := sx_txt(p, 'indication'); if t is null then raise exception 'Indication obligatoire'; end if;
    if sx_bool(p, 'pneumothorax_non_draine') then raise exception 'Pneumothorax non drainé : oxygénothérapie hyperbare contre-indiquée (drainage préalable obligatoire)'; end if;
    r := jsonb_build_object('indication', t, 'table', case t when 'accident_decompression' then 'table thérapeutique US Navy 6 (2,8 ATA)' when 'embolie_gazeuse' then 'table US Navy 6 (2,8 ATA)'
      when 'co' then '2,5 à 3 ATA, 90 min' else '2,4 à 2,5 ATA, 90 min, séances quotidiennes' end,
      'urgence', t in ('co', 'accident_decompression', 'embolie_gazeuse', 'infection_necrosante', 'ecrasement'));
    if t in ('accident_decompression', 'embolie_gazeuse') then a := a || text 'Accident de plongée ou embolie gazeuse : oxygène normobare 100 % immédiat, hydratation, recompression sans délai'; lvl := 'urgent'; end if;
    if t = 'co' then
      x := sx_num(p, 'hbco_pct', 0, 80);
      if sx_bool(p, 'perte_connaissance') or sx_bool(p, 'signes_neuro') or sx_bool(p, 'grossesse') or coalesce(x, 0) >= 25 then
        a := a || text 'Intoxication au CO grave (perte de connaissance, signes neurologiques, grossesse ou HbCO ≥ 25 %) : caisson hyperbare en urgence'; lvl := 'urgent';
      else a := a || text 'Intoxication au CO sans signe de gravité : oxygène normobare 100 % au masque pendant 12 h'; lvl := 'attention'; end if;
    end if;
    if t in ('infection_necrosante', 'ecrasement') then a := a || text 'Indication urgente en complément de la chirurgie (débridement) et des antibiotiques'; lvl := 'urgent'; end if;
    if sx_bool(p, 'oreilles_non_equilibrables') then a := a || text 'Impossibilité d''équilibrer les oreilles : paracentèse ou aérateurs avant les séances'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'epilepsie_non_controlee') then a := a || text 'Épilepsie non contrôlée : risque de crise hyperoxique majoré, avis neurologique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'bleomycine') then a := a || text 'Bléomycine reçue : risque de toxicité pulmonaire à l''oxygène, indication à discuter'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := true;
  when 'hbo_seance' then
    x := sx_num(p, 'pression_ata', 1, 6, true); y := sx_num(p, 'duree_min', 10, 600, true); z := sx_num(p, 'glycemie', 0.2, 6); s := sx_num(p, 'numero_seance', 1, 200, true)::int;
    r := jsonb_build_object('pression_ata', x, 'duree_min', y, 'seance', s);
    if sx_bool(p, 'convulsion') then a := a || text 'Crise hyperoxique : arrêt de l''oxygène (air), ne pas décomprimer pendant la crise, déclaration d''événement indésirable'; lvl := 'urgent'; end if;
    if sx_bool(p, 'douleur_oreille') then a := a || text 'Otalgie : barotraumatisme de l''oreille moyenne, otoscopie avant la séance suivante'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'diabetique') and z is not null and z < 1 then a := a || format('Glycémie %s g/l < 1 avant séance chez un diabétique : resucrage avant d''entrer dans le caisson (l''oxygène hyperbare abaisse la glycémie)', z); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if x > 3 and y > 120 then a := a || text 'Exposition prolongée au-delà de 3 ATA : pauses à l''air obligatoires'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := lvl = 'normal';
  -- ---------------------------------------------------------------- transplantation
  when 'tx_bilan_receveur' then
    t := sx_txt(p, 'cross_match');
    foreach u in array array['groupe_abo', 'typage_hla', 'serologies_vih_vhb_vhc', 'serologies_cmv_ebv', 'bilan_dentaire', 'depistage_cancers', 'vaccinations', 'bilan_cardiaque', 'evaluation_psychosociale'] loop
      if not sx_bool(p, u) then miss := miss || u; end if;
    end loop;
    r := jsonb_build_object('elements_manquants', to_jsonb(miss), 'complet', cardinality(miss) = 0, 'cross_match', t);
    if t = 'positif' then
      if sx_bool(p, 'greffe_programmee') then raise exception 'Cross-match positif : greffe programmée impossible avec ce donneur'; end if;
      a := a || text 'Cross-match positif : contre-indication à la greffe avec ce donneur (rejet hyperaigu)'; lvl := 'urgent';
    end if;
    if cardinality(miss) > 0 then a := a || format('Bilan incomplet : %s élément(s) manquant(s)', cardinality(miss)); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'greffe_programmee') and (cardinality(miss) > 0 or t is distinct from 'negatif') then raise exception 'Greffe programmée : bilan complet et cross-match négatif obligatoires'; end if;
    tm := cardinality(miss) = 0 and t = 'negatif';
  when 'tx_suivi_rein' then
    x := sx_num(p, 'creat_reference', 20, 1500, true); y := sx_num(p, 'creat_actuelle', 20, 3000, true); w := sx_num(p, 'mois_post_greffe', 0, 600, true); v := sx_num(p, 'tacrolimus', 0, 60);
    z := case when w < 3 then 8 when w < 12 then 6 else 5 end;
    r := jsonb_build_object('variation_creat_pct', round((y - x) / x * 100), 'cible_tacrolimus', case when w < 3 then '8–12 ng/ml' when w < 12 then '6–10 ng/ml' else '5–8 ng/ml' end);
    if y >= x * 1.25 then a := a || format('Créatinine +%s %% : dysfonction du greffon, rechercher rejet (biopsie), obstacle, toxicité des anticalcineurines', round((y - x) / x * 100)); lvl := 'urgent'; end if;
    if v is not null and v < z then a := a || format('Tacrolimus %s ng/ml sous la cible : risque de rejet, vérifier l''observance et les interactions (rifampicine, antiépileptiques)', v); if lvl = 'normal' then lvl := 'attention'; end if;
    elsif v is not null and v > z + (case when w < 12 then 4 else 3 end) then a := a || format('Tacrolimus %s ng/ml au-dessus de la cible : néphrotoxicité, ajuster la dose', v); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'dsa_positif') then a := a || text 'Anticorps anti-HLA dirigés contre le donneur : risque de rejet humoral, biopsie et avis du centre'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if coalesce(sx_num(p, 'bk_viremie', 0, 1e10), 0) >= 10000 then a := a || text 'Virémie BK ≥ 10⁴ copies/ml : réduire l''immunosuppression (néphropathie à BK)'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'cmv_positif') then a := a || text 'Réplication CMV : valganciclovir selon le seuil du centre'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'fievre') then a := a || text 'Fièvre chez un greffé : bilan infectieux complet en urgence'; lvl := 'urgent'; end if;
    tm := lvl = 'normal';
  when 'tx_meld' then
    x := greatest(sx_num(p, 'bilirubine', 1, 1500, true) / 17.1, 1); y := greatest(sx_num(p, 'inr', 0.5, 20, true), 1);
    z := least(greatest(sx_num(p, 'creatinine', 10, 2000, true) / 88.4, 1), 4); if sx_bool(p, 'dialyse') then z := 4; end if;
    w := round(3.78 * ln(x) + 11.2 * ln(y) + 9.57 * ln(z) + 6.43);
    v := least(greatest(sx_num(p, 'natremie', 100, 170, true), 125), 137);
    if w > 11 then w := round(w + 1.32 * (137 - v) - 0.033 * w * (137 - v)); end if;
    w := least(greatest(w, 6), 40);
    r := jsonb_build_object('meld_na', w, 'mortalite_3_mois', case when w >= 40 then '≈ 71 %' when w >= 30 then '≈ 53 %' when w >= 20 then '≈ 20 %' when w >= 10 then '≈ 6 %' else '≈ 2 %' end);
    if w >= 15 then a := a || format('MELD-Na %s ≥ 15 : bénéfice de la transplantation hépatique, adresser au centre de greffe', w); lvl := case when w >= 30 then 'urgent' else 'attention' end; end if;
    tm := w < 15;
  else
    return null;
  end case;
  return jsonb_build_object('results', r, 'alerts', to_jsonb(a), 'level', lvl, 'target_met', tm);
end $$;

create or replace function specialty_compute(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language sql immutable as $$
  select coalesce(specialty_compute_ext3(p_form, p, p_age, p_sex), specialty_compute_ext2(p_form, p, p_age, p_sex), specialty_compute_ext(p_form, p, p_age, p_sex), specialty_compute_base(p_form, p, p_age, p_sex))
$$;

grant execute on function specialty_compute(text, jsonb, numeric, text), specialty_compute_ext3(text, jsonb, numeric, text) to authenticated, service_role;
