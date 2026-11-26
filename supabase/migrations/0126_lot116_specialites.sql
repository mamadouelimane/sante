-- Lot 116 : spécialités médicales et chirurgicales d'un hôpital de référence.
-- Moteur commun d'examens spécialisés : chaque examen est validé, ses scores sont calculés en base (référentiels
-- internationaux), les situations à risque déclenchent une alerte, et chaque spécialité a ses indicateurs.
--   Ophtalmologie (acuité, tonus oculaire, rétinopathie diabétique ; calcul d'implant SRK II), ORL (audiométrie BIAP,
--   asymétrie, oto-émissions du nouveau-né), neurologie (céphalée et signaux d'alarme, Rankin, épilepsie),
--   cardiologie (CHA2DS2-VASc et HAS-BLED, FEVG, grade de l'HTA ESC), pneumologie (spirométrie et GOLD, ACT,
--   tuberculose GeneXpert), gastro-hépatologie (Child-Pugh, MELD), diabétologie (HbA1c, gradation du pied IWGDF,
--   bilan annuel), néphrologie (KDIGO G/A), hématologie (drépanocytose, doppler transcrânien STOP), infectiologie
--   (VIH OMS : charge virale, CD4 ; paludisme grave), dermatologie (brûlures et formule de Parkland, ABCDE),
--   rhumatologie (DAS28-CRP), urologie (IPSS, PSA), orthopédie (fracture ouverte de Gustilo, règles d'Ottawa),
--   gynécologie (dépistage du col IVA/HPV « dépister et traiter »), gériatrie (Katz, MMSE, MNA, polymédication),
--   odontologie (indice CAO, cellulite), soins palliatifs (ESAS, PPS), anesthésie (STOP-BANG),
--   médecine du travail (aptitude).

create table if not exists specialty_exams (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete set null,
  specialty text not null,
  form text not null,
  data jsonb not null,
  results jsonb not null default '{}',
  alerts text[] not null default '{}',
  level text not null default 'normal' check (level in ('normal', 'attention', 'urgent')),
  target_met boolean,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists specialty_exams_patient on specialty_exams(patient_id, created_at desc);
create index if not exists specialty_exams_form on specialty_exams(clinic_id, specialty, form, created_at desc);
select apply_tenant_policies('specialty_exams', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on specialty_exams from authenticated;

-- lecture d'un nombre ; contrôle de bornes
create or replace function sx_num(p jsonb, k text, lo numeric default null, hi numeric default null, req boolean default false) returns numeric
language plpgsql immutable as $$
declare v numeric;
begin
  if coalesce(trim(p ->> k), '') = '' then
    if req then raise exception 'Champ obligatoire : %', k; end if;
    return null;
  end if;
  begin v := replace(trim(p ->> k), ',', '.')::numeric; exception when others then raise exception 'Valeur numérique attendue pour %', k; end;
  if (lo is not null and v < lo) or (hi is not null and v > hi) then raise exception 'Valeur hors limites pour % (% à %)', k, lo, hi; end if;
  return v;
end $$;
create or replace function sx_bool(p jsonb, k text) returns boolean language sql immutable as $$ select coalesce(p ->> k, '') in ('true', 'oui', 'on', '1') $$;
create or replace function sx_txt(p jsonb, k text) returns text language sql immutable as $$ select nullif(trim(p ->> k), '') $$;

-- calcul par formulaire : renvoie { results, alerts, level, target_met }
create or replace function specialty_compute(p_form text, p jsonb, p_age numeric, p_sex text) returns jsonb
language plpgsql immutable as $$
declare r jsonb := '{}'; a text[] := '{}'; lvl text := 'normal'; tm boolean; x numeric; y numeric; z numeric; s int; t text; i int;
  od numeric; og numeric; k1 numeric; k2 numeric;
begin
  case p_form
  -- ---------------------------------------------------------------- ophtalmologie
  when 'oph_examen' then
    od := sx_num(p, 'av_od', 0, 2, true); og := sx_num(p, 'av_og', 0, 2, true);
    x := sx_num(p, 'pio_od', 3, 80); y := sx_num(p, 'pio_og', 3, 80);
    r := jsonb_build_object('meilleur_oeil', greatest(od, og), 'vision', case when greatest(od, og) < 0.05 then 'cécité (OMS)' when greatest(od, og) < 0.3 then 'malvoyance (OMS)' else 'vision fonctionnelle' end);
    if greatest(od, og) < 0.3 then a := a || text 'Acuité du meilleur œil < 3/10 : basse vision, rechercher une cataracte ou un glaucome'; lvl := 'attention'; end if;
    if greatest(coalesce(x, 0), coalesce(y, 0)) > 21 then a := a || format('Tonus oculaire %s mmHg (> 21) : suspicion de glaucome, champ visuel et OCT', greatest(coalesce(x, 0), coalesce(y, 0))); lvl := 'attention'; end if;
    if greatest(coalesce(x, 0), coalesce(y, 0)) >= 35 then a := a || text 'Tonus ≥ 35 mmHg : hypotonisant en urgence (crise de glaucome possible)'; lvl := 'urgent'; end if;
    t := sx_txt(p, 'retinopathie');
    if t in ('severe', 'proliferante', 'oedeme_maculaire') then a := a || text 'Rétinopathie diabétique menaçante : photocoagulation laser ou anti-VEGF sans délai'; lvl := 'urgent'; end if;
    tm := greatest(coalesce(x, 0), coalesce(y, 0)) <= 21 and coalesce(t, 'aucune') in ('aucune', 'legere');
  when 'oph_biometrie' then
    x := sx_num(p, 'longueur_axiale', 18, 35, true); k1 := sx_num(p, 'k1', 35, 55, true); k2 := sx_num(p, 'k2', 35, 55, true); y := sx_num(p, 'constante_a', 110, 122, true);
    if x < 20 or x > 28 then a := a || text 'Longueur axiale atypique : contrôler la mesure et préférer une formule de 3e génération (SRK/T, Haigis)'; lvl := 'attention'; end if;
    z := y - 2.5 * x - 0.9 * ((k1 + k2) / 2);
    z := z + case when z < 14 then 3 when z < 16 then 2 when z < 20 then 1 when z > 27 then -0.5 else 0 end;   -- correction SRK II
    r := jsonb_build_object('implant_emmetropie_d', round(z * 2) / 2, 'k_moyen', round((k1 + k2) / 2, 2), 'astigmatisme_d', round(abs(k1 - k2), 2));
    if abs(k1 - k2) > 1.5 then a := a || text 'Astigmatisme cornéen > 1,5 D : discuter un implant torique'; end if;
  -- ---------------------------------------------------------------- ORL
  when 'orl_audiometrie' then
    od := (sx_num(p, 'od_500', -10, 120, true) + sx_num(p, 'od_1000', -10, 120, true) + sx_num(p, 'od_2000', -10, 120, true) + sx_num(p, 'od_4000', -10, 120, true)) / 4;
    og := (sx_num(p, 'og_500', -10, 120, true) + sx_num(p, 'og_1000', -10, 120, true) + sx_num(p, 'og_2000', -10, 120, true) + sx_num(p, 'og_4000', -10, 120, true)) / 4;
    r := jsonb_build_object('perte_moyenne_od_db', round(od), 'perte_moyenne_og_db', round(og),
      'classification_od', case when od <= 20 then 'normale' when od <= 40 then 'légère' when od <= 70 then 'moyenne' when od <= 90 then 'sévère' else 'profonde' end,
      'classification_og', case when og <= 20 then 'normale' when og <= 40 then 'légère' when og <= 70 then 'moyenne' when og <= 90 then 'sévère' else 'profonde' end);
    if abs(od - og) >= 15 then a := a || format('Asymétrie de %s dB : IRM des conduits auditifs internes (neurinome de l''acoustique)', round(abs(od - og))); lvl := 'attention'; end if;
    if least(od, og) > 40 then a := a || text 'Surdité bilatérale > 40 dB : appareillage auditif'; lvl := 'attention'; end if;
    if sx_bool(p, 'brusque') then a := a || text 'Surdité brusque : corticothérapie dans les 72 h, urgence ORL'; lvl := 'urgent'; end if;
    tm := greatest(od, og) <= 20;
  when 'orl_oea' then
    t := sx_txt(p, 'resultat');
    if t is null then raise exception 'Résultat des oto-émissions obligatoire'; end if;
    if t = 'a_revoir' then a := a || text 'Oto-émissions absentes : contrôle à 1 mois puis potentiels évoqués auditifs automatisés (PEAA)'; lvl := 'attention'; end if;
    tm := t = 'passe';
  -- ---------------------------------------------------------------- neurologie
  when 'neuro_cephalee' then
    s := (case when sx_bool(p, 'coup_tonnerre') then 1 else 0 end) + (case when sx_bool(p, 'fievre_raideur') then 1 else 0 end) + (case when sx_bool(p, 'deficit') then 1 else 0 end)
       + (case when sx_bool(p, 'apres_50_ans') then 1 else 0 end) + (case when sx_bool(p, 'oedeme_papillaire') then 1 else 0 end) + (case when sx_bool(p, 'immunodepression') then 1 else 0 end)
       + (case when sx_bool(p, 'aggravation_progressive') then 1 else 0 end);
    r := jsonb_build_object('signaux_alarme', s);
    if s > 0 then a := a || format('%s signal(aux) d''alarme (SNOOP) : imagerie cérébrale en urgence ± ponction lombaire', s); lvl := 'urgent'; end if;
    tm := s = 0;
  when 'neuro_rankin' then
    x := sx_num(p, 'mrs', 0, 6, true);
    r := jsonb_build_object('mrs', x, 'interpretation', case x::int when 0 then 'aucun symptôme' when 1 then 'pas d''incapacité significative' when 2 then 'handicap léger' when 3 then 'handicap modéré' when 4 then 'handicap modérément sévère' when 5 then 'handicap sévère' else 'décès' end);
    tm := x <= 2;
  when 'neuro_epilepsie' then
    x := sx_num(p, 'crises_par_mois', 0, 500, true);
    if sx_bool(p, 'crise_plus_5_min') then a := a || text 'Crise de plus de 5 minutes : état de mal, benzodiazépine immédiate'; lvl := 'urgent'; end if;
    if x >= 1 and sx_bool(p, 'observance_bonne') then a := a || text 'Épilepsie non contrôlée malgré un traitement bien pris : avis neurologique, EEG'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if p_sex = 'F' and coalesce(p ->> 'traitement', '') ~* 'valpro' and p_age between 12 and 50 then a := a || text 'Valproate chez une femme en âge de procréer : contraception efficace et information sur le risque tératogène'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    r := jsonb_build_object('crises_par_mois', x); tm := x = 0;
  -- ---------------------------------------------------------------- cardiologie
  when 'cardio_fa' then
    s := (case when sx_bool(p, 'insuffisance_cardiaque') then 1 else 0 end) + (case when sx_bool(p, 'hta') then 1 else 0 end) + (case when p_age >= 75 then 2 when p_age >= 65 then 1 else 0 end)
       + (case when sx_bool(p, 'diabete') then 1 else 0 end) + (case when sx_bool(p, 'avc_ait') then 2 else 0 end) + (case when sx_bool(p, 'vasculaire') then 1 else 0 end) + (case when p_sex = 'F' then 1 else 0 end);
    i := (case when sx_bool(p, 'hta_non_controlee') then 1 else 0 end) + (case when sx_bool(p, 'insuffisance_renale_hepatique') then 1 else 0 end) + (case when sx_bool(p, 'avc_ait') then 1 else 0 end)
       + (case when sx_bool(p, 'saignement') then 1 else 0 end) + (case when sx_bool(p, 'inr_instable') then 1 else 0 end) + (case when p_age > 65 then 1 else 0 end) + (case when sx_bool(p, 'alcool_ains') then 1 else 0 end);
    r := jsonb_build_object('cha2ds2_vasc', s, 'has_bled', i, 'anticoagulation', case when s - (case when p_sex = 'F' then 1 else 0 end) >= 2 then 'recommandée' when s - (case when p_sex = 'F' then 1 else 0 end) = 1 then 'à discuter' else 'non indiquée' end);
    if s - (case when p_sex = 'F' then 1 else 0 end) >= 2 and not sx_bool(p, 'anticoagule') then a := a || format('CHA2DS2-VASc %s : anticoagulation recommandée et non prescrite', s); lvl := 'attention'; end if;
    if i >= 3 then a := a || format('HAS-BLED %s : risque hémorragique élevé, corriger les facteurs modifiables (ne contre-indique pas l''anticoagulation)', i); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := not (s - (case when p_sex = 'F' then 1 else 0 end) >= 2 and not sx_bool(p, 'anticoagule'));
  when 'cardio_echo' then
    x := sx_num(p, 'fevg', 5, 85, true);
    r := jsonb_build_object('fevg', x, 'classe', case when x < 40 then 'insuffisance cardiaque à FE réduite' when x < 50 then 'FE légèrement réduite' else 'FE préservée' end);
    if x < 40 then a := a || text 'FEVG < 40 % : quadrithérapie (IEC/ARNI, bêtabloquant, antagoniste minéralocorticoïde, gliflozine)'; lvl := 'attention'; end if;
    if x < 25 then lvl := 'urgent'; end if;
    tm := x >= 50;
  when 'cardio_hta' then
    x := sx_num(p, 'pas', 60, 300, true); y := sx_num(p, 'pad', 30, 200, true);
    t := case when x >= 180 or y >= 110 then 'grade 3' when x >= 160 or y >= 100 then 'grade 2' when x >= 140 or y >= 90 then 'grade 1' when x >= 130 or y >= 85 then 'normale haute' else 'normale' end;
    r := jsonb_build_object('grade_esc', t);
    if x >= 180 or y >= 110 then a := a || text 'PA ≥ 180/110 : rechercher une atteinte d''organe (urgence hypertensive si céphalée, douleur thoracique, déficit)'; lvl := case when sx_bool(p, 'atteinte_organe') then 'urgent' else 'attention' end; end if;
    tm := x < 140 and y < 90;
  -- ---------------------------------------------------------------- pneumologie
  when 'pneumo_spirometrie' then
    x := sx_num(p, 'vems', 0.2, 8, true); y := sx_num(p, 'cvf', 0.3, 9, true); z := sx_num(p, 'vems_pct_theorique', 5, 160, true);
    r := jsonb_build_object('rapport', round(x / y, 2), 'obstruction', x / y < 0.7, 'gold', case when x / y >= 0.7 then null when z >= 80 then 'GOLD 1' when z >= 50 then 'GOLD 2' when z >= 30 then 'GOLD 3' else 'GOLD 4' end);
    if x / y < 0.7 and z < 50 then a := a || text 'BPCO sévère (VEMS < 50 %) : réadaptation respiratoire, bronchodilatateurs de longue durée, vaccination'; lvl := 'attention'; end if;
    tm := x / y >= 0.7;
  when 'pneumo_act' then
    s := 0; for i in 1..5 loop s := s + sx_num(p, 'q' || i, 1, 5, true)::int; end loop;
    r := jsonb_build_object('act', s, 'controle', case when s >= 20 then 'asthme contrôlé' when s >= 16 then 'partiellement contrôlé' else 'non contrôlé' end);
    if s < 16 then a := a || format('ACT %s : asthme non contrôlé, vérifier la technique d''inhalation et majorer le traitement de fond', s); lvl := 'attention'; end if;
    tm := s >= 20;
  when 'pneumo_tb' then
    t := sx_txt(p, 'genexpert');
    if t is null then raise exception 'Résultat GeneXpert obligatoire (ou « non fait »)'; end if;
    if t = 'mtb_rif_r' then a := a || text 'Tuberculose résistante à la rifampicine : déclaration au PNT, schéma de deuxième ligne, isolement respiratoire'; lvl := 'urgent';
    elsif t = 'mtb_rif_s' then a := a || text 'Tuberculose sensible : traitement 2RHZE/4RH, déclaration au PNT, dépistage VIH et de l''entourage'; lvl := 'attention'; end if;
    r := jsonb_build_object('genexpert', t); tm := t in ('negatif', 'mtb_rif_s');
  -- ---------------------------------------------------------------- gastro-entérologie et hépatologie
  when 'gastro_child_pugh' then
    x := sx_num(p, 'bilirubine', 1, 1000, true); y := sx_num(p, 'albumine', 5, 60, true); z := sx_num(p, 'inr', 0.8, 10, true);
    s := (case when x < 34 then 1 when x <= 50 then 2 else 3 end) + (case when y > 35 then 1 when y >= 28 then 2 else 3 end) + (case when z < 1.7 then 1 when z <= 2.3 then 2 else 3 end)
       + (case coalesce(sx_txt(p, 'ascite'), 'absente') when 'absente' then 1 when 'moderee' then 2 else 3 end) + (case coalesce(sx_txt(p, 'encephalopathie'), 'absente') when 'absente' then 1 when 'grade_1_2' then 2 else 3 end);
    i := null;
    if sx_num(p, 'creatinine', 10, 2000) is not null then
      i := round(10 * (0.957 * ln(greatest(sx_num(p, 'creatinine') / 88.4, 1)) + 0.378 * ln(greatest(x / 17.1, 1)) + 1.12 * ln(greatest(z, 1)) + 0.643))::int;
    end if;
    r := jsonb_build_object('child_pugh', s, 'classe', case when s <= 6 then 'A' when s <= 9 then 'B' else 'C' end, 'meld', i);
    if s >= 10 or coalesce(i, 0) >= 15 then a := a || text 'Cirrhose grave (Child C ou MELD ≥ 15) : discuter une évaluation pour transplantation, prévention des complications'; lvl := 'attention'; end if;
    tm := s <= 6;
  when 'gastro_endoscopie' then
    if sx_txt(p, 'conclusion') is null then raise exception 'Conclusion de l''endoscopie obligatoire'; end if;
    if sx_bool(p, 'saignement_actif') then a := a || text 'Saignement actif (Forrest Ia/Ib) : hémostase endoscopique, inhibiteur de la pompe à protons IV'; lvl := 'urgent'; end if;
    if sx_bool(p, 'lesion_suspecte') and not sx_bool(p, 'biopsies') then raise exception 'Lésion suspecte : des biopsies sont attendues (ou motivez dans la conclusion)'; end if;
    if sx_bool(p, 'lesion_suspecte') then a := a || text 'Lésion suspecte biopsiée : suivi du résultat anatomopathologique et RCP'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := not sx_bool(p, 'lesion_suspecte');
  -- ---------------------------------------------------------------- endocrinologie et diabétologie
  when 'diabete_suivi' then
    x := sx_num(p, 'hba1c', 3, 20, true);
    i := case when sx_bool(p, 'ulcere') or sx_bool(p, 'amputation_anterieure') then 3 when sx_bool(p, 'arteriopathie') or sx_bool(p, 'deformation') then 2 when sx_bool(p, 'monofilament_anormal') then 1 else 0 end;
    r := jsonb_build_object('hba1c', x, 'objectif_atteint', x < 7, 'risque_pied_iwgdf', i,
      'bilan_annuel', jsonb_build_object('fond_oeil', sx_bool(p, 'fond_oeil_fait'), 'pied', true, 'microalbuminurie', sx_bool(p, 'microalb_faite'), 'lipides', sx_bool(p, 'lipides_faits')));
    if x >= 9 then a := a || format('HbA1c %s %% : déséquilibre majeur, intensifier (insuline basale), éducation thérapeutique', x); lvl := 'attention'; end if;
    if i >= 2 then a := a || format('Pied à risque de grade %s : podologue, chaussage, examen à chaque consultation', i); lvl := 'attention'; end if;
    if sx_bool(p, 'ulcere') then a := a || text 'Plaie du pied diabétique : décharge, recherche d''infection et d''ischémie dans les 24 h'; lvl := 'urgent'; end if;
    if not sx_bool(p, 'fond_oeil_fait') then a := a || text 'Fond d''œil annuel non fait : orienter en ophtalmologie'; end if;
    if sx_bool(p, 'hypoglycemies_severes') then a := a || text 'Hypoglycémies sévères : réduire sulfamides/insuline, glucagon au domicile'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := x < 7;
  -- ---------------------------------------------------------------- néphrologie
  when 'nephro_mrc' then
    x := sx_num(p, 'dfg', 1, 200, true); y := sx_num(p, 'albuminurie', 0, 10000);
    t := case when x >= 90 then 'G1' when x >= 60 then 'G2' when x >= 45 then 'G3a' when x >= 30 then 'G3b' when x >= 15 then 'G4' else 'G5' end;
    r := jsonb_build_object('stade_g', t, 'stade_a', case when y is null then null when y < 30 then 'A1' when y <= 300 then 'A2' else 'A3' end);
    if x < 30 then a := a || text 'DFG < 30 : préparer la suppléance (information, fistule artério-veineuse, vaccination hépatite B), adapter tous les médicaments'; lvl := 'attention'; end if;
    if x < 15 then a := a || text 'Insuffisance rénale terminale : discuter la mise en dialyse'; lvl := 'urgent'; end if;
    if coalesce(y, 0) > 30 then a := a || text 'Albuminurie : bloqueur du système rénine-angiotensine et gliflozine si diabète'; end if;
    tm := x >= 60 and coalesce(y, 0) < 30;
  -- ---------------------------------------------------------------- hématologie
  when 'hemato_drepanocytose' then
    x := sx_num(p, 'hb', 2, 18, true); y := sx_num(p, 'doppler_vmax', 30, 400); z := sx_num(p, 'crises_an', 0, 100);
    r := jsonb_build_object('hb', x, 'doppler', case when y is null then null when y >= 200 then 'anormal' when y >= 170 then 'conditionnel' else 'normal' end);
    if y >= 200 then a := a || format('Doppler transcrânien %s cm/s (≥ 200) : risque élevé d''AVC (STOP), programme transfusionnel ou hydroxyurée, contrôle rapproché', y); lvl := 'urgent';
    elsif y >= 170 then a := a || text 'Doppler conditionnel (170–199 cm/s) : contrôle dans 3 mois'; lvl := 'attention'; end if;
    if coalesce(z, 0) >= 3 and not sx_bool(p, 'hydroxyuree') then a := a || format('%s crises par an sans hydroxyurée : l''introduire (recommandation OMS et NHLBI)', z); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if x < 5 then a := a || text 'Hb < 5 g/dl : aggravation de l''anémie (séquestration splénique, érythroblastopénie) : transfusion à discuter'; lvl := 'urgent'; end if;
    if p_age < 5 and not sx_bool(p, 'penicilline_prophylaxie') then a := a || text 'Enfant de moins de 5 ans sans pénicilline prophylactique'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := coalesce(y, 0) < 170 and coalesce(z, 0) < 3;
  -- ---------------------------------------------------------------- infectiologie
  when 'infect_vih' then
    x := sx_num(p, 'charge_virale', 0, 100000000); y := sx_num(p, 'cd4', 0, 3000);
    if x is null and y is null then raise exception 'Saisissez la charge virale et/ou les CD4'; end if;
    r := jsonb_build_object('suppression', case when x is null then null else x < 1000 end, 'stade_avance', coalesce(y < 200, false));
    if x >= 1000 then a := a || text 'Charge virale ≥ 1 000 copies/ml : renforcer l''observance et recontrôler à 3 mois ; deux mesures successives = échec virologique (changement de ligne)'; lvl := 'attention'; end if;
    if y < 200 then a := a || text 'CD4 < 200 : maladie avancée, cotrimoxazole, dépistage de l''antigène cryptococcique et de la tuberculose (TB-LAM)'; lvl := 'attention'; end if;
    tm := coalesce(x < 1000, true);
  when 'infect_paludisme' then
    s := (case when sx_bool(p, 'troubles_conscience') then 1 else 0 end) + (case when sx_bool(p, 'convulsions') then 1 else 0 end) + (case when sx_bool(p, 'prostration') then 1 else 0 end)
       + (case when sx_bool(p, 'detresse_respiratoire') then 1 else 0 end) + (case when sx_bool(p, 'ictere') then 1 else 0 end) + (case when sx_bool(p, 'hemoglobinurie') then 1 else 0 end)
       + (case when coalesce(sx_num(p, 'hb', 1, 20), 10) < 5 then 1 else 0 end) + (case when coalesce(sx_num(p, 'glycemie', 0.1, 5), 1) < 0.4 then 1 else 0 end);
    r := jsonb_build_object('criteres_gravite', s, 'tdr', sx_txt(p, 'tdr'));
    if s > 0 then a := a || format('Paludisme grave (%s critère(s) OMS) : artésunate IV ou IM sans délai, puis relais par CTA', s); lvl := 'urgent';
    elsif sx_txt(p, 'tdr') = 'positif' then a := a || text 'Paludisme simple : CTA (artéméther-luméfantrine) 3 jours'; end if;
    tm := s = 0;
  -- ---------------------------------------------------------------- dermatologie
  when 'derm_brulure' then
    x := sx_num(p, 'scb_pct', 0.1, 100, true); y := sx_num(p, 'poids', 1, 250, true);
    z := 4 * y * x;
    r := jsonb_build_object('parkland_24h_ml', round(z), 'premieres_8h_ml', round(z / 2));
    if (p_age >= 15 and x > 20) or (p_age < 15 and x > 10) or sx_bool(p, 'zones_fonctionnelles') or sx_bool(p, 'inhalation') then
      a := a || format('Brûlure grave (%s %% de la surface) : réanimation liquidienne (%s ml en 24 h dont la moitié en 8 h), centre des brûlés', x, round(z)); lvl := 'urgent';
    end if;
    if sx_bool(p, 'inhalation') then a := a || text 'Inhalation de fumées : intubation précoce à discuter (œdème des voies aériennes)'; end if;
    tm := lvl = 'normal';
  when 'derm_abcde' then
    s := (case when sx_bool(p, 'asymetrie') then 1 else 0 end) + (case when sx_bool(p, 'bords') then 1 else 0 end) + (case when sx_bool(p, 'couleur') then 1 else 0 end)
       + (case when sx_bool(p, 'diametre_6mm') then 1 else 0 end) + (case when sx_bool(p, 'evolution') then 1 else 0 end);
    r := jsonb_build_object('abcde', s);
    if s >= 2 then a := a || format('%s critère(s) ABCDE : exérèse et analyse histologique (mélanome à éliminer)', s); lvl := 'attention'; end if;
    tm := s < 2;
  -- ---------------------------------------------------------------- rhumatologie
  when 'rhumato_das28' then
    x := sx_num(p, 'douloureuses', 0, 28, true); y := sx_num(p, 'gonflees', 0, 28, true); z := sx_num(p, 'crp', 0, 300, true);
    od := sx_num(p, 'appreciation_patient', 0, 100, true);
    og := round((0.56 * sqrt(x) + 0.28 * sqrt(y) + 0.36 * ln(z + 1) + 0.014 * od + 0.96)::numeric, 2);
    r := jsonb_build_object('das28_crp', og, 'activite', case when og < 2.6 then 'rémission' when og <= 3.2 then 'faible' when og <= 5.1 then 'modérée' else 'forte' end);
    if og > 3.2 then a := a || format('DAS28 %s : polyarthrite active, adapter le traitement de fond (stratégie « treat to target »)', og); lvl := 'attention'; end if;
    tm := og < 2.6;
  -- ---------------------------------------------------------------- urologie
  when 'uro_ipss' then
    s := 0; for i in 1..7 loop s := s + sx_num(p, 'q' || i, 0, 5, true)::int; end loop;
    x := sx_num(p, 'psa', 0, 10000);
    r := jsonb_build_object('ipss', s, 'severite', case when s <= 7 then 'légère' when s <= 19 then 'modérée' else 'sévère' end);
    if s >= 20 then a := a || text 'Symptômes sévères : traitement médical ou chirurgical de l''hypertrophie prostatique'; lvl := 'attention'; end if;
    if x > 4 then a := a || format('PSA %s ng/ml : toucher rectal, IRM prostatique et discussion de biopsies', x); lvl := 'attention'; end if;
    if sx_bool(p, 'retention') then a := a || text 'Rétention aiguë d''urine : sondage ou cathéter sus-pubien'; lvl := 'urgent'; end if;
    tm := s <= 7;
  -- ---------------------------------------------------------------- orthopédie et traumatologie
  when 'ortho_fracture' then
    t := sx_txt(p, 'ouverte');
    if t is null then raise exception 'Précisez si la fracture est fermée ou ouverte (Gustilo I, II, III)'; end if;
    if t <> 'fermee' then
      a := a || format('Fracture ouverte (%s) : antibiotique IV dans l''heure, vaccination et sérum antitétaniques, parage chirurgical sous 24 h', t); lvl := 'urgent';
      if not sx_bool(p, 'antibiotique_fait') then a := a || text 'Antibioprophylaxie non tracée'; end if;
    end if;
    if sx_bool(p, 'deficit_vasculo_nerveux') then a := a || text 'Déficit vasculaire ou nerveux distal : réduction et avis chirurgical immédiats'; lvl := 'urgent'; end if;
    if sx_bool(p, 'syndrome_loges') then a := a || text 'Suspicion de syndrome des loges : aponévrotomie en urgence'; lvl := 'urgent'; end if;
    r := jsonb_build_object('type', t); tm := lvl = 'normal';
  when 'ortho_ottawa' then
    s := (case when sx_bool(p, 'douleur_malleole_posterieure') then 1 else 0 end) + (case when sx_bool(p, 'douleur_base_5e_metatarse') then 1 else 0 end)
       + (case when sx_bool(p, 'douleur_naviculaire') then 1 else 0 end) + (case when sx_bool(p, 'appui_impossible') then 1 else 0 end);
    r := jsonb_build_object('radiographie', s > 0);
    if s > 0 then a := a || text 'Règles d''Ottawa positives : radiographie de la cheville ou du pied'; else a := a || text 'Règles d''Ottawa négatives : radiographie inutile (entorse probable)'; end if;
    tm := true;
  -- ---------------------------------------------------------------- gynécologie
  when 'gyneco_col' then
    t := sx_txt(p, 'methode'); i := null;
    if t is null or sx_txt(p, 'resultat') is null then raise exception 'Précisez la méthode (IVA, HPV, frottis) et le résultat'; end if;
    if sx_txt(p, 'resultat') = 'positif' then
      if sx_bool(p, 'suspicion_cancer') then a := a || text 'Lésion suspecte de cancer : biopsie, ne pas traiter par ablation, RCP'; lvl := 'urgent';
      elsif sx_bool(p, 'traitee_meme_jour') then a := a || text 'Dépistage positif traité le jour même (thermo-ablation ou cryothérapie) : contrôle à 12 mois';
      else a := a || text 'Dépistage positif : traiter (stratégie OMS « dépister et traiter ») dans les meilleurs délais'; lvl := 'attention'; end if;
    end if;
    r := jsonb_build_object('methode', t, 'resultat', sx_txt(p, 'resultat'), 'prochain_depistage_ans', case when sx_txt(p, 'resultat') = 'negatif' then case when t = 'hpv' then 5 else 3 end else 1 end);
    tm := sx_txt(p, 'resultat') = 'negatif' or sx_bool(p, 'traitee_meme_jour');
  -- ---------------------------------------------------------------- gériatrie
  when 'geriatrie_ega' then
    x := sx_num(p, 'katz', 0, 6, true); y := sx_num(p, 'mmse', 0, 30); z := sx_num(p, 'mna', 0, 14); i := coalesce(sx_num(p, 'medicaments', 0, 50)::int, 0);
    r := jsonb_build_object('katz', x, 'mmse', y, 'mna', z, 'medicaments', i, 'fragilite', case when x <= 4 or coalesce(y, 30) < 24 or coalesce(z, 14) < 8 or sx_bool(p, 'chutes') then 'fragile' else 'robuste' end);
    if coalesce(y, 30) < 24 then a := a || format('MMSE %s/30 : troubles cognitifs, bilan étiologique et consultation mémoire', y); lvl := 'attention'; end if;
    if coalesce(z, 14) < 8 then a := a || text 'MNA < 8 : dénutrition, plan nutritionnel'; lvl := 'attention'; end if;
    if i >= 5 then a := a || format('%s médicaments : révision de l''ordonnance (critères STOPP/START)', i); if lvl = 'normal' then lvl := 'attention'; end if; end if;
    if sx_bool(p, 'chutes') then a := a || text 'Chutes répétées : évaluation de l''équilibre, ostéoporose, adaptation du domicile'; if lvl = 'normal' then lvl := 'attention'; end if; end if;
    tm := r ->> 'fragilite' = 'robuste';
  -- ---------------------------------------------------------------- odontologie
  when 'odonto_cao' then
    x := sx_num(p, 'cariees', 0, 32, true); y := sx_num(p, 'absentes', 0, 32, true); z := sx_num(p, 'obturees', 0, 32, true);
    if x + y + z > 32 then raise exception 'Plus de 32 dents au total'; end if;
    r := jsonb_build_object('cao', x + y + z);
    if sx_bool(p, 'cellulite') then a := a || text 'Cellulite d''origine dentaire : antibiothérapie, drainage ; urgence si trismus, dysphagie ou extension cervicale'; lvl := 'urgent'; end if;
    if x > 0 then a := a || format('%s dent(s) cariée(s) à soigner', x); end if;
    tm := x = 0;
  -- ---------------------------------------------------------------- soins palliatifs
  when 'pallia_esas' then
    s := 0; i := 0;
    foreach t in array array['douleur', 'fatigue', 'nausees', 'depression', 'anxiete', 'somnolence', 'appetit', 'bien_etre', 'dyspnee'] loop
      x := sx_num(p, t, 0, 10, true); s := s + x::int;
      if x >= 7 then a := a || format('Symptôme intense (%s : %s/10) : adapter le traitement symptomatique dans la journée', replace(t, '_', '-'), x); i := i + 1; end if;
    end loop;
    y := sx_num(p, 'pps', 0, 100);
    r := jsonb_build_object('esas_total', s, 'symptomes_intenses', i, 'pps', y);
    if i > 0 then lvl := 'attention'; end if;
    if coalesce(y, 100) <= 30 then a := a || text 'PPS ≤ 30 % : fin de vie probable, projet de soins anticipé, accompagnement de la famille'; end if;
    tm := i = 0;
  -- ---------------------------------------------------------------- anesthésie
  when 'anesth_stopbang' then
    s := 0;
    foreach t in array array['ronflement', 'fatigue', 'apnees_observees', 'hta'] loop if sx_bool(p, t) then s := s + 1; end if; end loop;
    if coalesce(sx_num(p, 'imc', 10, 80), 0) > 35 then s := s + 1; end if;
    if p_age > 50 then s := s + 1; end if;
    if coalesce(sx_num(p, 'tour_cou', 20, 70), 0) > 40 then s := s + 1; end if;
    if p_sex = 'M' then s := s + 1; end if;
    r := jsonb_build_object('stop_bang', s, 'risque_saos', case when s >= 5 then 'élevé' when s >= 3 then 'intermédiaire' else 'faible' end);
    if s >= 5 then a := a || format('STOP-BANG %s : risque élevé d''apnées du sommeil, intubation difficile possible, surveillance postopératoire prolongée', s); lvl := 'attention'; end if;
    tm := s < 3;
  -- ---------------------------------------------------------------- médecine du travail
  when 'travail_aptitude' then
    t := sx_txt(p, 'decision');
    if t is null or sx_txt(p, 'poste') is null then raise exception 'Poste et décision d''aptitude obligatoires'; end if;
    if t in ('apte_restrictions', 'inapte') and coalesce(length(sx_txt(p, 'motif')), 0) < 10 then raise exception 'Restrictions ou inaptitude : motivez la décision et proposez un aménagement de poste'; end if;
    if t = 'inapte' then a := a || text 'Inaptitude : étude de poste et reclassement à proposer à l''employeur'; lvl := 'attention'; end if;
    r := jsonb_build_object('decision', t); tm := t = 'apte';
  else
    raise exception 'Examen spécialisé inconnu : %', p_form;
  end case;
  return jsonb_build_object('results', r, 'alerts', to_jsonb(a), 'level', lvl, 'target_met', tm);
end $$;

create or replace function specialty_exam_save(p_patient uuid, p_visit uuid, p_specialty text, p_form text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pt patients; c jsonb; v uuid; age numeric; al text[];
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into pt from patients where id = p_patient and clinic_id = current_clinic_id();
  if pt.id is null then raise exception 'Patient introuvable'; end if;
  if p_visit is not null and not exists (select 1 from opd_visits where id = p_visit and patient_id = p_patient) then raise exception 'Consultation introuvable pour ce patient'; end if;
  age := case when pt.birth_date is null then 40 else extract(year from age(pt.birth_date)) end;
  c := specialty_compute(p_form, coalesce(p, '{}'), age, pt.sex);
  select coalesce(array_agg(x), '{}') into al from jsonb_array_elements_text(c -> 'alerts') x;
  insert into specialty_exams(clinic_id, patient_id, visit_id, specialty, form, data, results, alerts, level, target_met)
    values (pt.clinic_id, pt.id, p_visit, p_specialty, p_form, coalesce(p, '{}'), c -> 'results', al, c ->> 'level', (c ->> 'target_met')::boolean)
    returning id into v;
  perform log_access(pt.id, 'specialite', v::text);
  if c ->> 'level' = 'urgent' then
    perform notify_staff(pt.clinic_id, array['medecin']::staff_role[], 'critical', 'Examen spécialisé : situation urgente', al[1], '/specialites/' || p_specialty || '/' || v, pt.id);
  end if;
  return c || jsonb_build_object('id', v);
end $$;

create or replace function specialty_indicators(p_specialty text, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(form, jsonb_build_object('exams', n, 'patients', np, 'urgent', u, 'attention', w, 'target', tg, 'target_met', tm)), '{}')
  from (select form, count(*) n, count(distinct patient_id) np, count(*) filter (where level = 'urgent') u, count(*) filter (where level = 'attention') w,
               count(*) filter (where target_met is not null) tg, count(*) filter (where target_met) tm
        from specialty_exams where clinic_id = current_clinic_id() and specialty = p_specialty and created_at >= p_from and created_at < p_to + 1 group by form) x
$$;

grant select on specialty_exams to authenticated;
grant all on specialty_exams to service_role;
drop trigger if exists specialty_exams_audit on specialty_exams;
create trigger specialty_exams_audit after insert or update or delete on specialty_exams for each row execute function trg_audit();
revoke all on function specialty_exam_save(uuid, uuid, text, text, jsonb), specialty_indicators(text, date, date) from public, anon;
grant execute on function specialty_exam_save(uuid, uuid, text, text, jsonb), specialty_indicators(text, date, date) to authenticated, service_role;
grant execute on function specialty_compute(text, jsonb, numeric, text), sx_num(jsonb, text, numeric, numeric, boolean), sx_bool(jsonb, text), sx_txt(jsonb, text) to authenticated, service_role;
