-- Lot 118 : spécialités complémentaires (troisième volet).
--   Chirurgie pédiatrique : score d'appendicite pédiatrique (PAS de Samuel), invagination intestinale aiguë,
--     torsion du testicule (score TWIST, délai d'ischémie), apports hydriques périopératoires (règle 4-2-1, jeûne).
--   Médecine nucléaire : radiothérapie interne vectorisée à l'iode 131 (grossesse bloquante, chambre radioprotégée,
--     débit de dose de sortie), scintigraphies et TEP (activité de référence par kg, glycémie avant TEP-FDG,
--     grossesse et allaitement).
--   Génétique : conseil génétique et drépanocytose dans le couple (risque pour l'enfant, consentement bloquant),
--     orientation en oncogénétique (critères BRCA et Amsterdam II), dépistage de la trisomie 21 (risque combiné, clarté
--     nucale).
--   Médecine du sport : visite de non-contre-indication (signaux d'alarme cardiaques, ECG selon les critères
--     internationaux 2017), commotion cérébrale (signaux d'alarme, retour progressif au jeu).
--   Centre des grands brûlés : évaluation initiale (Parkland et débit des 8 premières heures, entretien de l'enfant,
--     Baux révisé, critères de transfert ABA, escarrotomie), réanimation horaire guidée par la diurèse (sous- et
--     sur-remplissage, indice d'Ivy), sepsis du brûlé (critères ABA).

create or replace function specialty_compute_ext2(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'; a text[] := '{}'; lvl text := 'normal'; tm boolean; x numeric; y numeric; z numeric; w numeric; v numeric; s int; t text; u text; i int; child boolean;
begin
  case p_form
  -- ---------------------------------------------------------------- chirurgie pédiatrique
  when 'chirped_appendicite' then
    s := (case when sx_bool(p, 'douleur_toux_saut') then 2 else 0 end) + (case when sx_bool(p, 'anorexie') then 1 else 0 end) + (case when sx_bool(p, 'fievre_38') then 1 else 0 end)
       + (case when sx_bool(p, 'nausees_vomissements') then 1 else 0 end) + (case when sx_bool(p, 'douleur_fid') then 2 else 0 end) + (case when sx_bool(p, 'leucocytes_10000') then 1 else 0 end)
       + (case when sx_bool(p, 'pnn_7500') then 1 else 0 end) + (case when sx_bool(p, 'migration') then 1 else 0 end);
    r := jsonb_build_object('pas', s, 'probabilite', case when s >= 7 then 'élevée' when s >= 4 then 'intermédiaire' else 'faible' end);
    if s >= 7 then a := a || format('Score pédiatrique d''appendicite %s : avis du chirurgien pédiatre, à jeun, antalgie, antibioprophylaxie', s); lvl := 'urgent';
    elsif s >= 4 then a := a || format('Score %s : échographie abdominale et réévaluation clinique à 6 h', s); lvl := 'attention';
    else a := a || text 'Score faible : retour à domicile possible avec consignes de reconsultation'; end if;
    tm := s < 4;
  when 'chirped_invagination' then
    x := sx_num(p, 'age_mois', 0, 216, true);
    s := (case when sx_bool(p, 'crises_douloureuses') then 1 else 0 end) + (case when sx_bool(p, 'vomissements') then 1 else 0 end)
       + (case when sx_bool(p, 'rectorragies') then 1 else 0 end) + (case when sx_bool(p, 'boudin') then 1 else 0 end);
    r := jsonb_build_object('signes', s, 'echographie', sx_txt(p, 'echographie'));
    if sx_bool(p, 'choc') or sx_bool(p, 'peritonite') then a := a || text 'Choc ou péritonite : réanimation et laparotomie en urgence, lavement contre-indiqué'; lvl := 'urgent';
    elsif sx_txt(p, 'echographie') = 'positive' then a := a || text 'Invagination confirmée : réduction par lavement sous contrôle échographique ou radiologique, chirurgien prévenu'; lvl := 'urgent';
    elsif s >= 2 then a := a || text 'Tableau évocateur : échographie abdominale en urgence'; lvl := 'attention'; end if;
    if x > 36 and sx_txt(p, 'echographie') = 'positive' then a := a || text 'Après 3 ans : rechercher une cause organique (diverticule de Meckel, lymphome, purpura rhumatoïde)'; end if;
    tm := lvl = 'normal';
  when 'chirped_testicule' then
    x := sx_num(p, 'heures_depuis_debut', 0, 240, true);
    s := (case when sx_bool(p, 'oedeme_testiculaire') then 2 else 0 end) + (case when sx_bool(p, 'testicule_dur') then 2 else 0 end) + (case when sx_bool(p, 'reflexe_cremasterien_absent') then 1 else 0 end)
       + (case when sx_bool(p, 'nausees_vomissements') then 1 else 0 end) + (case when sx_bool(p, 'testicule_ascensionne') then 1 else 0 end);
    r := jsonb_build_object('twist', s, 'risque', case when s >= 5 then 'élevé' when s >= 3 then 'intermédiaire' else 'faible' end,
      'viabilite', case when x <= 6 then 'excellente (> 90 %)' when x <= 12 then 'diminuée' when x <= 24 then 'faible' else 'très faible' end);
    if s >= 5 then a := a || format('TWIST %s : exploration chirurgicale immédiate, sans attendre l''échographie (chaque heure compte)', s); lvl := 'urgent';
    elsif s >= 3 then a := a || format('TWIST %s : échographie-doppler en urgence, chirurgien prévenu', s); lvl := 'urgent';
    else a := a || text 'Risque faible : rechercher une torsion d''hydatide ou une orchi-épididymite'; lvl := 'attention'; end if;
    if s >= 3 and x > 6 then a := a || format('Douleur depuis %s h : au-delà de 6 h la viabilité du testicule chute', x); end if;
    tm := s < 3;
  when 'chirped_hydratation' then
    x := sx_num(p, 'poids', 0.5, 120, true); y := sx_num(p, 'jeune_liquides_h', 0, 72, true);
    z := case when x <= 10 then 4 * x when x <= 20 then 40 + 2 * (x - 10) else 60 + (x - 20) end;
    r := jsonb_build_object('entretien_ml_h', round(z), 'entretien_ml_24h', round(z * 24), 'soluté', 'isotonique (Ringer lactate ou NaCl 0,9 % + glucose 1 à 2,5 %)');
    if y > 6 then a := a || format('Jeûne des liquides de %s h : liquides clairs autorisés jusqu''à 1 h avant l''induction (ESAIC 2022), risque d''hypoglycémie et de déshydratation', y); lvl := 'attention'; end if;
    if x < 10 and y > 4 then a := a || text 'Nourrisson : contrôler la glycémie avant l''induction'; lvl := 'attention'; end if;
    if sx_bool(p, 'solute_hypotonique') then a := a || text 'Soluté hypotonique en entretien : risque d''hyponatrémie, préférer un soluté isotonique'; lvl := 'attention'; end if;
    tm := y <= 6 and not sx_bool(p, 'solute_hypotonique');
  -- ---------------------------------------------------------------- médecine nucléaire
  when 'nm_iode131' then
    x := sx_num(p, 'activite_mbq', 100, 15000, true); t := sx_txt(p, 'indication');
    if t is null then raise exception 'Indication obligatoire'; end if;
    if p_sex = 'F' and p_age between 10 and 55 and sx_txt(p, 'test_grossesse') is distinct from 'negatif' then
      raise exception 'Iode 131 chez une femme en âge de procréer : test de grossesse négatif de moins de 72 h obligatoire';
    end if;
    if sx_bool(p, 'allaitement') then raise exception 'Allaitement en cours : arrêt définitif de l''allaitement obligatoire avant l''iode 131'; end if;
    y := sx_num(p, 'debit_1m_usv_h', 0, 500);
    r := jsonb_build_object('activite_mbq', x, 'indication', t, 'chambre_radioprotegee', x > 740,
      'sortie', case when y is null then 'débit de dose à mesurer' when y <= 20 then 'autorisée' else 'différée' end);
    if x > 740 then a := a || text 'Activité > 740 MBq : hospitalisation en chambre radioprotégée, effluents collectés'; lvl := 'attention'; end if;
    if y is not null and y > 20 then a := a || format('Débit de dose à 1 m de %s µSv/h > 20 : sortie différée', y); lvl := 'attention'; end if;
    a := a || text 'Consignes de radioprotection remises (distance avec enfants et femmes enceintes, contraception 6 à 12 mois)';
    tm := y is not null and y <= 20;
  when 'nm_scintigraphie' then
    t := sx_txt(p, 'examen'); if t is null then raise exception 'Type d''examen obligatoire'; end if;
    x := sx_num(p, 'poids', 2, 250, true); y := sx_num(p, 'activite_mbq', 1, 2000, true);
    w := case t when 'osseuse' then 8 when 'thyroide' then 1.2 when 'myocardique' then 5 when 'renale' then 1.5 when 'pulmonaire' then 2 when 'tep_fdg' then 3 else 3 end;
    z := round(least(w * x, case t when 'osseuse' then 740 when 'thyroide' then 110 when 'myocardique' then 400 when 'renale' then 150 when 'pulmonaire' then 200 else 370 end));
    r := jsonb_build_object('activite_reference_mbq', z, 'activite_mbq', y, 'ecart_pct', round((y - z) / z * 100));
    if p_sex = 'F' and sx_bool(p, 'grossesse') and coalesce(length(sx_txt(p, 'justification')), 0) < 10 then
      raise exception 'Grossesse : examen à justifier par écrit (bénéfice attendu, alternative non irradiante écartée)';
    end if;
    if y > z * 1.2 then a := a || format('Activité %s MBq supérieure de plus de 20 %% à la référence (%s MBq) : justifier (principe ALARA)', y, z); lvl := 'attention'; end if;
    if t = 'tep_fdg' then
      v := sx_num(p, 'glycemie', 0.3, 6, true);
      if v > 2 then a := a || format('Glycémie %s g/l > 2 avant TEP-FDG : qualité dégradée, examen à reporter après équilibration', v); lvl := 'attention'; end if;
      r := r || jsonb_build_object('glycemie', v);
    end if;
    if sx_bool(p, 'allaitement') then a := a || text 'Allaitement : suspension selon le radiopharmaceutique (12 h à 24 h pour le technétium, 3 semaines pour l''iode 131), lait tiré et jeté'; lvl := 'attention'; end if;
    tm := y <= z * 1.2;
  -- ---------------------------------------------------------------- génétique
  when 'gen_drepanocytose_couple' then
    t := sx_txt(p, 'genotype_mere'); u := sx_txt(p, 'genotype_pere');
    if t is null or u is null then raise exception 'Génotypes des deux parents obligatoires (électrophorèse de l''hémoglobine)'; end if;
    if not sx_bool(p, 'consentement') then raise exception 'Consentement écrit au conseil génétique obligatoire'; end if;
    -- probabilité qu'un enfant soit porteur de deux allèles anormaux (SS ou SC) par grossesse
    x := (case when t in ('SS', 'SC') then 1 when t in ('AS', 'AC') then 0.5 else 0 end) * (case when u in ('SS', 'SC') then 1 when u in ('AS', 'AC') then 0.5 else 0 end);
    y := (case when t = 'AS' then 0.5 when t = 'SS' then 1 when t = 'SC' then 0.5 else 0 end) * (case when u = 'AS' then 0.5 when u = 'SS' then 1 when u = 'SC' then 0.5 else 0 end);
    r := jsonb_build_object('risque_syndrome_drepanocytaire_pct', round(x * 100), 'risque_ss_pct', round(y * 100));
    if x > 0 then a := a || format('Risque de %s %% par grossesse d''un enfant atteint de syndrome drépanocytaire majeur : information du couple, diagnostic prénatal possible, dépistage néonatal systématique', round(x * 100)); lvl := 'attention'; end if;
    if x = 0 and (t in ('AS', 'AC') or u in ('AS', 'AC')) then a := a || text 'Un parent porteur sain : enfants non malades, 50 % porteurs sains'; end if;
    tm := sx_bool(p, 'conseil_fait');
  when 'gen_oncogenetique' then
    s := (case when sx_bool(p, 'sein_avant_45') then 1 else 0 end) + (case when sx_bool(p, 'ovaire') then 1 else 0 end) + (case when sx_bool(p, 'sein_homme') then 1 else 0 end)
       + (case when sx_bool(p, 'triple_negatif_avant_60') then 1 else 0 end) + (case when sx_bool(p, 'deux_apparentes_sein_ovaire') then 1 else 0 end) + (case when sx_bool(p, 'pancreas_prostate_metastatique') then 1 else 0 end);
    i := (case when sx_bool(p, 'trois_apparentes_lynch') then 1 else 0 end) + (case when sx_bool(p, 'deux_generations') then 1 else 0 end) + (case when sx_bool(p, 'un_avant_50') then 1 else 0 end);
    r := jsonb_build_object('criteres_brca', s, 'amsterdam_ii', i = 3, 'orientation', case when s > 0 or i = 3 then 'consultation d''oncogénétique' else 'non indiquée' end);
    if s > 0 then a := a || format('%s critère(s) de prédisposition sein-ovaire : consultation d''oncogénétique (BRCA1/2, PALB2)', s); lvl := 'attention'; end if;
    if i = 3 then a := a || text 'Critères d''Amsterdam II remplis : syndrome de Lynch suspecté, coloscopie tous les 1 à 2 ans dès 25 ans'; lvl := 'attention'; end if;
    tm := lvl = 'normal' or sx_bool(p, 'oriente');
  when 'gen_trisomie21' then
    x := sx_num(p, 'risque_1_sur', 2, 100000, true); y := sx_num(p, 'clarte_nucale_mm', 0.5, 15);
    r := jsonb_build_object('risque', '1/' || x, 'conduite', case when x <= 50 or coalesce(y, 0) >= 3.5 then 'caryotype fœtal (choriocentèse ou amniocentèse)' when x <= 1000 then 'ADN fœtal libre circulant (DPNI)' else 'pas d''examen complémentaire' end);
    if x <= 50 or coalesce(y, 0) >= 3.5 then a := a || text 'Risque élevé ou clarté nucale ≥ 3,5 mm : conseil génétique et prélèvement invasif proposé, échographie morphologique de référence'; lvl := 'attention';
    elsif x <= 1000 then a := a || text 'Risque intermédiaire : DPNI proposé'; lvl := 'attention'; end if;
    tm := x > 1000 and coalesce(y, 0) < 3.5;
  -- ---------------------------------------------------------------- médecine du sport
  when 'sport_preparticipation' then
    s := (case when sx_bool(p, 'syncope_effort') then 1 else 0 end) + (case when sx_bool(p, 'douleur_thoracique_effort') then 1 else 0 end) + (case when sx_bool(p, 'dyspnee_inhabituelle') then 1 else 0 end)
       + (case when sx_bool(p, 'palpitations') then 1 else 0 end) + (case when sx_bool(p, 'mort_subite_familiale') then 1 else 0 end) + (case when sx_bool(p, 'cardiomyopathie_familiale') then 1 else 0 end)
       + (case when sx_bool(p, 'souffle') then 1 else 0 end);
    t := sx_txt(p, 'ecg'); if t is null then raise exception 'Résultat de l''ECG de repos obligatoire (ou « non fait »)'; end if;
    x := sx_num(p, 'pas', 70, 250);
    r := jsonb_build_object('signaux_alarme', s, 'ecg', t, 'decision', case when s > 0 or t = 'anormal' or coalesce(x, 0) >= 160 then 'certificat différé' else 'pas de contre-indication' end);
    if sx_bool(p, 'syncope_effort') or sx_bool(p, 'douleur_thoracique_effort') then a := a || text 'Syncope ou douleur thoracique à l''effort : arrêt du sport, échocardiographie et épreuve d''effort avant toute reprise'; lvl := 'urgent'; end if;
    if t = 'anormal' then a := a || text 'ECG anormal selon les critères internationaux 2017 (onde T négative, onde Q, préexcitation, QT long, Brugada) : avis cardiologique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if s > 0 and lvl = 'normal' then a := a || format('%s signal(aux) d''alarme : bilan cardiologique avant certificat', s); lvl := 'attention'; end if;
    if coalesce(x, 0) >= 160 then a := a || text 'PAS ≥ 160 mmHg : bilan d''hypertension avant les sports à forte composante statique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if t = 'non_fait' and p_age between 12 and 35 then a := a || text 'ECG de repos recommandé chez le sportif de compétition de 12 à 35 ans'; end if;
    tm := lvl = 'normal';
  when 'sport_commotion' then
    x := sx_num(p, 'nb_symptomes', 0, 22, true); y := sx_num(p, 'severite_symptomes', 0, 132);
    s := (case when sx_bool(p, 'perte_connaissance') then 1 else 0 end) + (case when sx_bool(p, 'convulsion') then 1 else 0 end) + (case when sx_bool(p, 'aggravation') then 1 else 0 end)
       + (case when sx_bool(p, 'douleur_cervicale') then 1 else 0 end) + (case when sx_bool(p, 'vomissements_repetes') then 1 else 0 end) + (case when sx_bool(p, 'deficit') then 1 else 0 end)
       + (case when sx_bool(p, 'confusion') then 1 else 0 end);
    r := jsonb_build_object('symptomes', x, 'severite', y, 'signaux_alarme', s,
      'retour_au_jeu', case when s > 0 then 'aucun avant bilan hospitalier' when x > 0 then 'repos relatif 24–48 h puis reprise progressive en 6 étapes' else 'reprise progressive en 6 étapes (24 h par étape minimum)' end);
    if s > 0 then a := a || text 'Signal d''alarme (perte de connaissance, convulsion, aggravation, cervicalgie, vomissements, déficit, confusion) : immobilisation du rachis et transfert aux urgences, scanner'; lvl := 'urgent';
    else a := a || text 'Commotion : retrait du jeu le jour même, pas de retour sans avis médical (consensus d''Amsterdam 2022)'; lvl := 'attention'; end if;
    if p_age < 18 then a := a || text 'Enfant ou adolescent : retour à l''école avant le retour au sport, reprise plus prudente'; end if;
    tm := x = 0 and s = 0;
  -- ---------------------------------------------------------------- centre des grands brûlés
  when 'brule_evaluation' then
    x := sx_num(p, 'scb_pct', 0, 100, true); y := sx_num(p, 'poids', 0.5, 300, true); z := sx_num(p, 'scb_3e_pct', 0, 100);
    if coalesce(z, 0) > x then raise exception 'La surface en 3e degré ne peut dépasser la surface brûlée totale'; end if;
    child := y < 30;
    w := (case when child then 3 else 4 end) * y * x;
    v := case when y <= 10 then 4 * y when y <= 20 then 40 + 2 * (y - 10) else 60 + (y - 20) end;
    i := (p_age + x + case when sx_bool(p, 'inhalation') then 17 else 0 end)::int;
    s := (case when x > 10 then 1 else 0 end) + (case when coalesce(z, 0) > 0 then 1 else 0 end) + (case when sx_bool(p, 'zones_fonctionnelles') then 1 else 0 end)
       + (case when sx_bool(p, 'inhalation') then 1 else 0 end) + (case when sx_bool(p, 'electrique') then 1 else 0 end) + (case when sx_bool(p, 'chimique') then 1 else 0 end)
       + (case when sx_bool(p, 'circonferentielle') then 1 else 0 end) + (case when sx_bool(p, 'comorbidites') then 1 else 0 end);
    r := jsonb_build_object('volume_24h_ml', round(w), 'debit_8_premieres_h_ml_h', round(w / 2 / 8), 'debit_16_suivantes_ml_h', round(w / 2 / 16),
      'entretien_enfant_ml_h', case when child then round(v) else null end, 'formule', case when child then 'Parkland pédiatrique 3 ml/kg/% + entretien glucosé' else 'Parkland 4 ml/kg/% (Ringer lactate)' end,
      'baux_revise', i, 'criteres_transfert', s, 'diurese_cible_ml_h', round(y * case when child then 1 else 0.5 end));
    if x < 15 and not child then r := r || jsonb_build_object('remarque', 'Remplissage oral possible sous 15 % chez l''adulte'); end if;
    if x >= (case when child then 10 else 20 end) then a := a || format('SCB %s %% : réanimation hydroélectrolytique (2 voies veineuses, sonde urinaire), débit initial %s ml/h', x, round(w / 2 / 8)); lvl := 'urgent'; end if;
    if s > 0 then a := a || format('%s critère(s) de transfert en centre de brûlés (ABA)', s); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'inhalation') then a := a || text 'Inhalation de fumées : intubation précoce si stridor, voix rauque ou brûlure de la face ; dosage de la carboxyhémoglobine, hydroxocobalamine si suspicion de cyanure'; lvl := 'urgent'; end if;
    if sx_bool(p, 'circonferentielle') then a := a || text 'Brûlure circonférentielle profonde : surveiller pouls distaux et ampliation, escarrotomie'; lvl := 'urgent'; end if;
    if sx_bool(p, 'electrique') then a := a || text 'Électrisation : ECG et monitorage, CPK et myoglobinurie (diurèse cible 1 à 1,5 ml/kg/h)'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if i >= 130 then a := a || format('Baux révisé %s : pronostic très réservé, discussion collégiale du niveau de soins', i); end if;
    a := a || text 'Prévention de l''hypothermie, antalgie titrée, vaccination antitétanique vérifiée, pas d''antibioprophylaxie systématique';
    tm := s = 0;
  when 'brule_reanimation' then
    x := sx_num(p, 'poids', 0.5, 300, true); y := sx_num(p, 'diurese_ml_h', 0, 2000, true); z := sx_num(p, 'volume_perfuse_24h_ml', 0, 100000); w := sx_num(p, 'scb_pct', 1, 100);
    child := x < 30;
    v := y / x;
    r := jsonb_build_object('diurese_ml_kg_h', round(v, 2), 'cible', case when sx_bool(p, 'myoglobinurie') then '1 à 1,5 ml/kg/h' when child then '1 ml/kg/h' else '0,5 ml/kg/h' end,
      'ratio_parkland', case when z is null or w is null then null else round(z / (x * w), 1) end, 'indice_ivy_ml_kg', case when z is null then null else round(z / x) end);
    if v < (case when sx_bool(p, 'myoglobinurie') then 1 when child then 1 else 0.5 end) then
      a := a || format('Diurèse %s ml/kg/h sous la cible : augmenter le débit de perfusion de 20 %% et réévaluer dans 1 h', round(v, 2)); lvl := 'attention';
      if v < 0.3 then lvl := 'urgent'; end if;
    elsif v > (case when child then 2 else 1 end) and not sx_bool(p, 'myoglobinurie') then
      a := a || text 'Diurèse au-dessus de la cible : diminuer le débit de 20 % (risque de sur-remplissage, « fluid creep »)'; lvl := 'attention';
    end if;
    if z is not null and w is not null and z / (x * w) > 6 then a := a || format('Apports à %s ml/kg/%% (> 6) : sur-remplissage, discuter l''albumine', round(z / (x * w), 1)); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if z is not null and z / x > 250 then a := a || text 'Indice d''Ivy > 250 ml/kg : mesurer la pression intra-vésicale (syndrome du compartiment abdominal)'; lvl := 'urgent'; end if;
    tm := lvl = 'normal';
  when 'brule_sepsis' then
    s := (case when sx_bool(p, 'temperature_anormale') then 1 else 0 end) + (case when sx_bool(p, 'tachycardie_110') then 1 else 0 end) + (case when sx_bool(p, 'tachypnee_25') then 1 else 0 end)
       + (case when sx_bool(p, 'thrombopenie') then 1 else 0 end) + (case when sx_bool(p, 'hyperglycemie') then 1 else 0 end) + (case when sx_bool(p, 'intolerance_alimentaire') then 1 else 0 end);
    r := jsonb_build_object('criteres_aba', s, 'sepsis_suspecte', s >= 3);
    if s >= 3 then a := a || format('%s critères ABA : sepsis du brûlé suspecté, hémocultures, prélèvements de plaie, antibiothérapie probabiliste dans l''heure', s); lvl := 'urgent'; end if;
    if sx_bool(p, 'plaie_modifiee') then a := a || text 'Modification de l''aspect de la plaie (décoloration, nécrose, décollement de greffe) : biopsie quantitative, excision chirurgicale'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := s < 3;
  else
    return null;
  end case;
  return jsonb_build_object('results', r, 'alerts', to_jsonb(a), 'level', lvl, 'target_met', tm);
end $$;

create or replace function specialty_compute(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language sql immutable as $$
  select coalesce(specialty_compute_ext2(p_form, p, p_age, p_sex), specialty_compute_ext(p_form, p, p_age, p_sex), specialty_compute_base(p_form, p, p_age, p_sex))
$$;

grant execute on function specialty_compute(text, jsonb, numeric, text), specialty_compute_ext2(text, jsonb, numeric, text) to authenticated, service_role;
