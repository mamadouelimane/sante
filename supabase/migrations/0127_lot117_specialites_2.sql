-- Lot 117 : spécialités complémentaires d'un hôpital de référence (second volet).
-- Nouvelles spécialités : néonatologie (Apgar, ictère et seuils de photothérapie, petit poids de naissance),
--   chirurgie viscérale (score d'Alvarado, BISAP), neurochirurgie (Glasgow et règle canadienne du scanner, WFNS),
--   cardiologie interventionnelle (STEMI : délais porte-ballon, Killip), allergologie (anaphylaxie OMA),
--   médecine interne et maladie thrombo-embolique (Wells EP et TVP, PERC), chirurgie vasculaire (index de pression
--   systolique), addictologie (AUDIT-C, indice de dépendance tabagique HSI), algologie (DN4).
-- Volets ajoutés aux spécialités existantes : ophtalmologie pédiatrique (amblyopie, leucocorie), thyroïde (TSH,
--   EU-TIRADS), anémie (seuils OMS, VGM), insuffisance rénale aiguë (KDIGO), hépatite B (OMS 2024, APRI),
--   goutte (cible d'uricémie), sein (BI-RADS).
-- Le moteur du lot 116 est conservé : specialty_compute devient un aiguillage vers specialty_compute_ext (nouveaux
-- examens) puis specialty_compute_base (examens du lot 116).

do $$ begin
  if not exists (select 1 from pg_proc where proname = 'specialty_compute_base') then
    alter function specialty_compute(text, jsonb, numeric, text) rename to specialty_compute_base;
  end if;
end $$;

create or replace function specialty_compute_ext(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'; a text[] := '{}'; lvl text := 'normal'; tm boolean; x numeric; y numeric; z numeric; w numeric; s int; t text; i int;
begin
  case p_form
  -- ---------------------------------------------------------------- néonatologie
  when 'neonat_apgar' then
    x := sx_num(p, 'apgar_1', 0, 10, true); y := sx_num(p, 'apgar_5', 0, 10, true); z := sx_num(p, 'apgar_10', 0, 10);
    r := jsonb_build_object('apgar_1', x, 'apgar_5', y, 'apgar_10', z, 'interpretation', case when y >= 7 then 'adaptation normale' when y >= 4 then 'dépression modérée' else 'dépression sévère' end);
    if y < 4 then a := a || text 'Apgar < 4 à 5 minutes : réanimation néonatale, transfert en néonatologie, surveiller une encéphalopathie (hypothermie thérapeutique si critères)'; lvl := 'urgent';
    elsif y < 7 then a := a || text 'Apgar < 7 à 5 minutes : surveillance rapprochée, refaire le score à 10 minutes'; lvl := 'attention'; end if;
    if y < 7 and z is null then a := a || text 'Score à 10 minutes non renseigné'; end if;
    if sx_bool(p, 'ventilation') and not sx_bool(p, 'pediatre_present') then a := a || text 'Ventilation au masque sans pédiatre présent : appeler le pédiatre de garde'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := y >= 7;
  when 'neonat_ictere' then
    x := sx_num(p, 'age_heures', 0, 720, true); y := sx_num(p, 'bilirubine', 10, 900, true); z := sx_num(p, 'terme_sa', 24, 43, true);
    -- seuils de photothérapie simplifiés (NICE CG98, nouveau-né ≥ 38 SA) ; abaissés de 50 µmol/l si < 38 SA ou facteur de risque
    w := case when x < 24 then 100 + x * 4.2 when x < 96 then 200 + (x - 24) * 2.1 else 350 end;
    if z < 38 or sx_bool(p, 'facteur_risque') then w := w - 50; end if;
    r := jsonb_build_object('seuil_phototherapie', round(w), 'seuil_exsanguino', round(w + 100), 'indication', case when y >= w + 100 then 'exsanguino-transfusion à discuter' when y >= w then 'photothérapie intensive' when y >= w - 50 then 'contrôle à 12–24 h' else 'surveillance' end);
    if x < 24 and y > 100 then a := a || text 'Ictère des 24 premières heures : hémolyse à rechercher (groupe, Coombs direct) en urgence'; lvl := 'urgent'; end if;
    if y >= w + 100 then a := a || format('Bilirubine %s µmol/l au-delà du seuil d''exsanguino-transfusion (%s) : appel du néonatologiste immédiat', y, round(w + 100)); lvl := 'urgent';
    elsif y >= w then a := a || format('Bilirubine %s µmol/l ≥ seuil de photothérapie (%s) : démarrer la photothérapie, contrôle à 4–6 h', y, round(w)); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'signes_neuro') then a := a || text 'Signes neurologiques (hypotonie, opisthotonos, cri aigu) : encéphalopathie bilirubinique, urgence absolue'; lvl := 'urgent'; end if;
    tm := y < w;
  when 'neonat_poids' then
    x := sx_num(p, 'poids_g', 300, 6500, true); z := sx_num(p, 'terme_sa', 22, 43, true);
    t := case when x < 1000 then 'extrêmement faible poids' when x < 1500 then 'très faible poids' when x < 2500 then 'faible poids' else 'poids normal' end;
    r := jsonb_build_object('categorie', t, 'prematurite', case when z < 28 then 'extrême' when z < 32 then 'grande' when z < 37 then 'modérée à tardive' else 'à terme' end);
    if x < 1500 or z < 32 then a := a || text 'Moins de 1 500 g ou moins de 32 SA : prise en charge en unité de néonatologie, prévention de l''hypothermie et de l''hypoglycémie'; lvl := 'urgent';
    elsif x < 2500 or z < 37 then a := a || text 'Faible poids ou prématurité : méthode mère kangourou (OMS 2022), allaitement précoce, surveillance glycémie et température'; lvl := 'attention'; end if;
    if x < 2000 and not sx_bool(p, 'kangourou') then a := a || text 'Méthode mère kangourou non débutée (recommandée dès la stabilisation sous 2 000 g)'; end if;
    if not sx_bool(p, 'vitamine_k') then a := a || text 'Vitamine K non administrée'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := x >= 2500 and z >= 37;
  -- ---------------------------------------------------------------- chirurgie viscérale
  when 'visc_alvarado' then
    s := (case when sx_bool(p, 'migration_fid') then 1 else 0 end) + (case when sx_bool(p, 'anorexie') then 1 else 0 end) + (case when sx_bool(p, 'nausees') then 1 else 0 end)
       + (case when sx_bool(p, 'defense_fid') then 2 else 0 end) + (case when sx_bool(p, 'rebond') then 1 else 0 end) + (case when sx_bool(p, 'fievre') then 1 else 0 end)
       + (case when sx_bool(p, 'leucocytose') then 2 else 0 end) + (case when sx_bool(p, 'polynucleose') then 1 else 0 end);
    r := jsonb_build_object('alvarado', s, 'probabilite', case when s >= 7 then 'appendicite probable' when s >= 5 then 'possible' else 'peu probable' end);
    if s >= 7 then a := a || format('Alvarado %s : avis chirurgical (appendicectomie), antibioprophylaxie', s); lvl := 'urgent';
    elsif s >= 5 then a := a || format('Alvarado %s : échographie ou scanner, réévaluation à 6–12 h', s); lvl := 'attention'; end if;
    if sx_bool(p, 'peritonite') then a := a || text 'Défense généralisée : péritonite, bloc opératoire en urgence'; lvl := 'urgent'; end if;
    tm := s < 5;
  when 'visc_bisap' then
    x := sx_num(p, 'uree', 0.5, 80, true);
    s := (case when x > 8.9 then 1 else 0 end) + (case when sx_bool(p, 'troubles_conscience') then 1 else 0 end) + (case when sx_bool(p, 'sirs') then 1 else 0 end)
       + (case when p_age > 60 then 1 else 0 end) + (case when sx_bool(p, 'epanchement_pleural') then 1 else 0 end);
    r := jsonb_build_object('bisap', s, 'risque', case when s >= 3 then 'pancréatite grave probable' else 'faible risque' end);
    if s >= 3 then a := a || format('BISAP %s : risque de pancréatite grave, surveillance en soins intensifs, remplissage guidé', s); lvl := 'urgent'; end if;
    tm := s < 3;
  -- ---------------------------------------------------------------- neurochirurgie
  when 'nch_glasgow' then
    x := sx_num(p, 'yeux', 1, 4, true); y := sx_num(p, 'verbal', 1, 5, true); z := sx_num(p, 'moteur', 1, 6, true); s := (x + y + z)::int;
    t := sx_txt(p, 'pupilles');
    i := (case when s < 15 and sx_bool(p, 'deux_heures') then 1 else 0 end) + (case when sx_bool(p, 'fracture_ouverte') then 1 else 0 end) + (case when sx_bool(p, 'fracture_base') then 1 else 0 end)
       + (case when sx_bool(p, 'vomissements') then 1 else 0 end) + (case when p_age >= 65 then 1 else 0 end);
    r := jsonb_build_object('glasgow', s, 'gravite', case when s <= 8 then 'grave' when s <= 12 then 'modéré' else 'léger' end, 'scanner', case when i > 0 or s < 13 or t = 'anisocorie' then 'indiqué' else 'non indiqué (règle canadienne)' end);
    if s <= 8 then a := a || format('Glasgow %s : protection des voies aériennes (intubation), scanner cérébral, avis neurochirurgical', s); lvl := 'urgent'; end if;
    if t = 'anisocorie' or t = 'areactives' then a := a || text 'Anomalie pupillaire : engagement possible, osmothérapie et neurochirurgie en urgence'; lvl := 'urgent'; end if;
    if s > 8 and (i > 0 or s < 13) then a := a || text 'Scanner cérébral indiqué'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'anticoagule') then a := a || text 'Patient anticoagulé : scanner systématique et antagonisation à discuter'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := s = 15 and lvl = 'normal';
  when 'nch_wfns' then
    s := sx_num(p, 'glasgow', 3, 15, true)::int;
    i := case when s = 15 and not sx_bool(p, 'deficit_moteur') then 1 when s >= 13 and not sx_bool(p, 'deficit_moteur') then 2 when s >= 13 then 3 when s >= 7 then 4 else 5 end;
    r := jsonb_build_object('wfns', i);
    a := a || format('Hémorragie méningée WFNS %s : nimodipine, sécurisation de l''anévrisme (artériographie) dans les 72 h, surveillance du vasospasme', i);
    lvl := case when i >= 3 then 'urgent' else 'attention' end;
    tm := i <= 2;
  -- ---------------------------------------------------------------- cardiologie interventionnelle
  when 'ci_stemi' then
    x := sx_num(p, 'delai_symptomes_h', 0, 240, true); y := sx_num(p, 'porte_ballon_min', 0, 2000); t := sx_txt(p, 'killip');
    if t is null then raise exception 'Classe de Killip obligatoire'; end if;
    r := jsonb_build_object('delai_symptomes_h', x, 'porte_ballon_min', y, 'killip', t,
      'strategie', case when x > 48 then 'pas de reperfusion systématique' when x > 12 then 'angioplastie si ischémie persistante' when y is null or y <= 120 then 'angioplastie primaire' else 'thrombolyse puis angioplastie à 2–24 h' end);
    if t in ('3', '4') then a := a || format('Killip %s : choc ou œdème pulmonaire, revascularisation en urgence et soins intensifs', t); lvl := 'urgent'; end if;
    if y is not null and y > 90 then a := a || format('Délai porte-ballon %s min > 90 min (objectif ESC)', y); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if x <= 12 and y is null and not sx_bool(p, 'thrombolyse') then a := a || text 'STEMI < 12 h sans reperfusion tracée : angioplastie primaire ou thrombolyse sans délai'; lvl := 'urgent'; end if;
    if not sx_bool(p, 'double_antiagregation') then a := a || text 'Double antiagrégation plaquettaire non tracée'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := y is not null and y <= 90;
  -- ---------------------------------------------------------------- allergologie
  when 'allergo_anaphylaxie' then
    s := (case when sx_bool(p, 'cutaneo_muqueux') then 1 else 0 end) + (case when sx_bool(p, 'respiratoire') then 1 else 0 end) + (case when sx_bool(p, 'hypotension') then 1 else 0 end) + (case when sx_bool(p, 'digestif') then 1 else 0 end);
    t := sx_txt(p, 'allergene');
    r := jsonb_build_object('anaphylaxie', s >= 2 or sx_bool(p, 'hypotension'), 'organes_atteints', s);
    if s >= 2 or sx_bool(p, 'hypotension') then
      if not sx_bool(p, 'adrenaline_im') then a := a || text 'Anaphylaxie sans adrénaline IM tracée : adrénaline 0,01 mg/kg IM (max 0,5 mg) immédiatement'; lvl := 'urgent';
      else a := a || text 'Anaphylaxie traitée : surveillance 6 à 24 h, prescription de stylos auto-injecteurs, consultation d''allergologie'; lvl := 'attention'; end if;
      if t is null then a := a || text 'Allergène suspect non renseigné : à inscrire dans le dossier'; end if;
    end if;
    tm := sx_bool(p, 'adrenaline_im') or not (s >= 2 or sx_bool(p, 'hypotension'));
  -- ---------------------------------------------------------------- médecine interne
  when 'mi_wells_ep' then
    w := (case when sx_bool(p, 'signes_tvp') then 3 else 0 end) + (case when sx_bool(p, 'ep_plus_probable') then 3 else 0 end) + (case when sx_bool(p, 'fc_100') then 1.5 else 0 end)
       + (case when sx_bool(p, 'immobilisation') then 1.5 else 0 end) + (case when sx_bool(p, 'antecedent_mte') then 1.5 else 0 end) + (case when sx_bool(p, 'hemoptysie') then 1 else 0 end)
       + (case when sx_bool(p, 'cancer') then 1 else 0 end);
    r := jsonb_build_object('wells', w, 'probabilite', case when w > 4 then 'EP probable' else 'EP peu probable' end, 'conduite', case when w > 4 then 'angioscanner' else 'D-dimères' end);
    if w > 4 then a := a || format('Wells %s : embolie pulmonaire probable, angioscanner et anticoagulation en attendant si pas de contre-indication', w); lvl := 'urgent';
    elsif sx_num(p, 'd_dimeres', 0, 50000) >= greatest(500, coalesce(p_age, 50) * 10) then a := a || text 'D-dimères au-dessus du seuil ajusté à l''âge : angioscanner'; lvl := 'attention'; end if;
    tm := w <= 4;
  when 'mi_wells_tvp' then
    s := (case when sx_bool(p, 'cancer') then 1 else 0 end) + (case when sx_bool(p, 'paralysie') then 1 else 0 end) + (case when sx_bool(p, 'alitement') then 1 else 0 end)
       + (case when sx_bool(p, 'douleur_trajet') then 1 else 0 end) + (case when sx_bool(p, 'oedeme_jambe') then 1 else 0 end) + (case when sx_bool(p, 'mollet_3cm') then 1 else 0 end)
       + (case when sx_bool(p, 'godet') then 1 else 0 end) + (case when sx_bool(p, 'veines_collaterales') then 1 else 0 end) + (case when sx_bool(p, 'antecedent_tvp') then 1 else 0 end)
       - (case when sx_bool(p, 'autre_diagnostic') then 2 else 0 end);
    r := jsonb_build_object('wells_tvp', s, 'probabilite', case when s >= 2 then 'TVP probable' else 'TVP peu probable' end);
    if s >= 2 then a := a || format('Wells TVP %s : écho-doppler veineux, anticoagulation si délai', s); lvl := 'attention'; end if;
    tm := s < 2;
  -- ---------------------------------------------------------------- chirurgie vasculaire
  when 'vasc_ips' then
    x := sx_num(p, 'pas_bras', 60, 260, true); y := sx_num(p, 'pas_cheville_d', 0, 350, true); z := sx_num(p, 'pas_cheville_g', 0, 350, true);
    w := least(y, z) / x;
    r := jsonb_build_object('ips_droit', round(y / x, 2), 'ips_gauche', round(z / x, 2),
      'interpretation', case when greatest(y, z) / x > 1.3 then 'artères incompressibles (médiacalcose)' when w < 0.5 then 'ischémie sévère' when w < 0.9 then 'artériopathie' else 'normal' end);
    if greatest(y, z) / x > 1.3 then a := a || text 'IPS > 1,3 : artères incompressibles (diabète, insuffisance rénale), mesurer l''index d''orteil'; lvl := 'attention'; end if;
    if w < 0.5 or sx_bool(p, 'douleur_repos') or sx_bool(p, 'trouble_trophique') then a := a || text 'Ischémie critique (IPS < 0,5, douleur de décubitus ou trouble trophique) : avis de chirurgie vasculaire sous 48 h, risque d''amputation'; lvl := 'urgent';
    elsif w < 0.9 then a := a || text 'Artériopathie des membres inférieurs : statine, antiagrégant, arrêt du tabac, marche supervisée'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := w >= 0.9 and greatest(y, z) / x <= 1.3;
  -- ---------------------------------------------------------------- addictologie
  when 'addicto_auditc' then
    s := sx_num(p, 'frequence', 0, 4, true)::int + sx_num(p, 'quantite', 0, 4, true)::int + sx_num(p, 'six_verres', 0, 4, true)::int;
    i := case when p_sex = 'F' then 3 else 4 end;
    r := jsonb_build_object('audit_c', s, 'seuil', i, 'interpretation', case when s >= 10 then 'dépendance probable' when s >= i then 'consommation à risque' else 'faible risque' end);
    if s >= i then a := a || format('AUDIT-C %s (seuil %s) : intervention brève, proposer un suivi en addictologie', s, i); lvl := 'attention'; end if;
    if sx_bool(p, 'sevrage') then a := a || text 'Signes de sevrage : score de Cushman, hydratation, vitamine B1 avant tout soluté glucosé, benzodiazépine si besoin'; lvl := 'urgent'; end if;
    tm := s < i;
  when 'addicto_tabac' then
    x := sx_num(p, 'cigarettes_jour', 0, 100, true); t := sx_txt(p, 'premiere_cigarette');
    if t is null then raise exception 'Délai de la première cigarette obligatoire'; end if;
    s := (case when x > 30 then 3 when x > 20 then 2 when x > 10 then 1 else 0 end) + (case t when 'moins_5' then 3 when '6_30' then 2 when '31_60' then 1 else 0 end);
    r := jsonb_build_object('hsi', s, 'dependance', case when s >= 5 then 'forte' when s >= 2 then 'moyenne' else 'faible' end);
    if x > 0 then a := a || text 'Fumeur : conseil d''arrêt (5 A de l''OMS), substituts nicotiniques adaptés au score'; lvl := 'attention'; end if;
    tm := x = 0;
  -- ---------------------------------------------------------------- algologie
  when 'douleur_dn4' then
    s := 0;
    foreach t in array array['brulure', 'froid_douloureux', 'decharges', 'fourmillements', 'picotements', 'engourdissement', 'demangeaisons', 'hypoesthesie_tact', 'hypoesthesie_piqure', 'allodynie'] loop
      if sx_bool(p, t) then s := s + 1; end if;
    end loop;
    x := sx_num(p, 'intensite', 0, 10, true);
    r := jsonb_build_object('dn4', s, 'neuropathique', s >= 4, 'intensite', x);
    if s >= 4 then a := a || format('DN4 %s/10 : douleur neuropathique probable, préférer amitriptyline, gabapentinoïde ou duloxétine aux antalgiques classiques', s); lvl := 'attention'; end if;
    if x >= 7 then a := a || text 'Douleur intense (EN ≥ 7) : réévaluer le traitement dans l''heure'; lvl := 'attention'; end if;
    tm := x < 4;
  -- ---------------------------------------------------------------- volets ajoutés aux spécialités existantes
  when 'oph_pediatrique' then
    x := sx_num(p, 'av_od', 0, 2, true); y := sx_num(p, 'av_og', 0, 2, true);
    r := jsonb_build_object('ecart_lignes', round(abs(log(greatest(x, 0.05)) - log(greatest(y, 0.05))) * 10), 'amblyopie_suspectee', abs(log(greatest(x, 0.05)) - log(greatest(y, 0.05))) >= 0.2 or least(x, y) < 0.5);
    if sx_bool(p, 'leucocorie') then a := a || text 'Leucocorie (reflet blanc) : rétinoblastome à éliminer, consultation d''ophtalmologie sous 72 h'; lvl := 'urgent'; end if;
    if abs(log(greatest(x, 0.05)) - log(greatest(y, 0.05))) >= 0.2 or least(x, y) < 0.5 or sx_bool(p, 'strabisme') then
      a := a || text 'Amblyopie suspectée (écart de 2 lignes ou plus, acuité < 5/10, strabisme) : réfraction sous cycloplégie et occlusion avant 7 ans'; if lvl = 'normal' then lvl := 'attention'; end if;
    end if;
    tm := lvl = 'normal';
  when 'endo_thyroide' then
    x := sx_num(p, 'tsh', 0, 200, true); y := sx_num(p, 't4l', 1, 100); t := sx_txt(p, 'eu_tirads');
    r := jsonb_build_object('statut', case when x < 0.1 then 'hyperthyroïdie' when x < 0.4 then 'hyperthyroïdie infraclinique possible' when x > 10 then 'hypothyroïdie' when x > 4 then 'hypothyroïdie infraclinique' else 'euthyroïdie' end);
    if x < 0.1 and coalesce(y, 0) > 40 then a := a || text 'Thyrotoxicose marquée : bêtabloquant, antithyroïdien de synthèse, rechercher une crise aiguë (fièvre, agitation, FA)'; lvl := 'urgent';
    elsif x < 0.1 or x > 10 then a := a || text 'Dysthyroïdie franche : traitement et contrôle à 6–8 semaines'; lvl := 'attention'; end if;
    if x > 4 and sx_bool(p, 'grossesse') then a := a || text 'TSH élevée pendant la grossesse : lévothyroxine (cible TSH < 2,5)'; lvl := 'attention'; end if;
    if t in ('4', '5') and coalesce(sx_num(p, 'taille_nodule_mm', 1, 150), 0) >= (case t when '5' then 10 else 15 end) then a := a || format('Nodule EU-TIRADS %s au-dessus du seuil : cytoponction', t); lvl := 'attention'; end if;
    tm := x between 0.4 and 4;
  when 'hemato_anemie' then
    x := sx_num(p, 'hb', 1, 22, true); y := sx_num(p, 'vgm', 50, 140);
    z := case when p_age < 5 then 11 when p_age < 12 then 11.5 when p_age < 15 then 12 when sx_bool(p, 'grossesse') then 11 when p_sex = 'F' then 12 else 13 end;
    r := jsonb_build_object('seuil_oms', z, 'anemie', x < z, 'severite', case when x >= z then 'absente' when x >= z - 1 then 'légère' when x >= 8 then 'modérée' else 'sévère' end,
      'type', case when y is null then null when y < 80 then 'microcytaire' when y > 100 then 'macrocytaire' else 'normocytaire' end);
    if x < 7 or (x < 8 and sx_bool(p, 'mal_toleree')) then a := a || format('Hb %s g/dl : anémie sévère, transfusion à discuter selon la tolérance', x); lvl := 'urgent';
    elsif x < z then a := a || case when y is not null and y < 80 then text 'Anémie microcytaire : ferritine, fer, déparasitage, rechercher un saignement digestif ou gynécologique' when y is not null and y > 100 then text 'Anémie macrocytaire : B12, folates, TSH, alcool' else text 'Anémie : réticulocytes et bilan étiologique' end; lvl := 'attention'; end if;
    tm := x >= z;
  when 'nephro_ira' then
    x := sx_num(p, 'creat_base', 20, 1500, true); y := sx_num(p, 'creat_actuelle', 20, 3000, true); z := sx_num(p, 'diurese_ml_kg_h', 0, 10);
    w := y / x;
    i := case when w >= 3 or y >= 354 or sx_bool(p, 'dialyse') or (z is not null and z < 0.3) then 3 when w >= 2 or (z is not null and z < 0.5 and sx_bool(p, 'oligurie_12h')) then 2 when w >= 1.5 or y - x >= 26.5 or (z is not null and z < 0.5) then 1 else 0 end;
    r := jsonb_build_object('rapport', round(w, 2), 'stade_kdigo', i);
    if i >= 1 then a := a || format('IRA KDIGO %s : arrêt des néphrotoxiques (AINS, aminosides, produits de contraste), adaptation des doses, bilan volémique', i); lvl := case when i >= 2 then 'urgent' else 'attention' end; end if;
    if coalesce(sx_num(p, 'kaliemie', 1.5, 10), 4) >= 6.5 then a := a || text 'Kaliémie ≥ 6,5 mmol/l : ECG, gluconate de calcium, insuline-glucose, avis de dialyse'; lvl := 'urgent'; end if;
    tm := i = 0;
  when 'infect_hepatite_b' then
    t := sx_txt(p, 'aghbs'); if t is null then raise exception 'Résultat de l''AgHBs obligatoire'; end if;
    x := sx_num(p, 'adn_vhb', 0, 1e10); y := sx_num(p, 'alat', 1, 5000); z := sx_num(p, 'apri', 0, 20);
    r := jsonb_build_object('aghbs', t, 'traitement', case when t = 'negatif' then 'non concerné'
      when coalesce(z, 0) > 0.5 or sx_bool(p, 'cirrhose') or coalesce(x, 0) > 2000 or coalesce(y, 0) > 40 or sx_bool(p, 'grossesse') then 'indiqué (OMS 2024)' else 'surveillance annuelle' end);
    if t = 'positif' then
      if coalesce(z, 0) > 0.5 or sx_bool(p, 'cirrhose') or coalesce(x, 0) > 2000 or coalesce(y, 0) > 40 then a := a || text 'Hépatite B : critères de traitement (OMS 2024) remplis, ténofovir'; lvl := 'attention'; end if;
      if sx_bool(p, 'grossesse') then a := a || text 'Grossesse AgHBs+ : ténofovir à partir de 24 SA, sérovaccination du nouveau-né dans les 24 h'; lvl := 'attention'; end if;
      if sx_bool(p, 'cirrhose') then a := a || text 'Cirrhose : échographie et alphafœtoprotéine tous les 6 mois (carcinome hépatocellulaire)'; end if;
      a := a || text 'Dépistage et vaccination de l''entourage';
    end if;
    tm := t = 'negatif' or sx_bool(p, 'sous_traitement');
  when 'rhumato_goutte' then
    x := sx_num(p, 'uricemie', 50, 1500, true);
    r := jsonb_build_object('uricemie', x, 'cible', case when sx_bool(p, 'tophus') then 300 else 360 end);
    if x >= (case when sx_bool(p, 'tophus') then 300 else 360 end) then a := a || format('Uricémie %s µmol/l au-dessus de la cible : allopurinol à dose progressive, colchicine de couverture 6 mois', x); lvl := 'attention'; end if;
    if sx_bool(p, 'crise_aigue') and sx_bool(p, 'fievre') then a := a || text 'Monoarthrite fébrile : arthrite septique à éliminer par ponction articulaire'; lvl := 'urgent'; end if;
    tm := x < case when sx_bool(p, 'tophus') then 300 else 360 end;
  when 'gyneco_sein' then
    t := sx_txt(p, 'birads'); if t is null then raise exception 'Classification BI-RADS obligatoire'; end if;
    r := jsonb_build_object('birads', t, 'conduite', case t when '0' then 'imagerie complémentaire' when '1' then 'dépistage habituel' when '2' then 'dépistage habituel' when '3' then 'contrôle à 6 mois' else 'biopsie' end);
    if t in ('4', '5', '6') then a := a || format('BI-RADS %s : biopsie (microbiopsie échoguidée) et réunion de concertation pluridisciplinaire', t); lvl := 'urgent';
    elsif t in ('0', '3') then a := a || text 'Bilan complémentaire ou surveillance rapprochée à programmer'; lvl := 'attention'; end if;
    if sx_bool(p, 'ecoulement_sanglant') then a := a || text 'Écoulement mamelonnaire sanglant : bilan sénologique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := t in ('1', '2');
  else
    return null;
  end case;
  return jsonb_build_object('results', r, 'alerts', to_jsonb(a), 'level', lvl, 'target_met', tm);
end $$;

create or replace function specialty_compute(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language sql immutable as $$ select coalesce(specialty_compute_ext(p_form, p, p_age, p_sex), specialty_compute_base(p_form, p, p_age, p_sex)) $$;

grant execute on function specialty_compute(text, jsonb, numeric, text), specialty_compute_ext(text, jsonb, numeric, text), specialty_compute_base(text, jsonb, numeric, text) to authenticated, service_role;
