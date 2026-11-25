-- Lot 113 : réanimation, pédiatrie (malnutrition aiguë) et nutrition clinique.
--  * Réanimation : fiche quotidienne avec score SOFA calculé (Vincent 1996), paquet de prévention des pneumopathies
--    sous ventilation (IHI), paquet ABCDEF de la SCCM (douleur, réveil quotidien, épreuve de ventilation spontanée,
--    délirium CAM-ICU, mobilisation précoce, famille), pertinence quotidienne des cathéters et sondes ;
--    verrous : un patient ventilé doit avoir une épreuve de ventilation spontanée tracée (ou la raison de ne pas la
--    faire) ; alertes : délirium, SOFA en hausse de 2 points ou plus.
--  * Pédiatrie : prise en charge intégrée de la malnutrition aiguë (OMS 2013, protocole PCIMA du Sénégal) :
--    classification MAS compliquée (URENI) / MAS (URENAS) / MAM, suivi pondéral, critères de sortie vérifiés,
--    indicateurs de performance comparés aux normes Sphère (guérison > 75 %, décès < 10 %, abandon < 15 %).
--  * Nutrition : dépistage dans les 48 h de l'admission, alerte en cas de risque élevé, indicateurs.

-- ================================================================ réanimation
create table if not exists icu_days (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  day date not null,
  pf_ratio numeric, platelets int, bilirubin numeric, cardio int check (cardio between 0 and 4), gcs int check (gcs between 3 and 15), creatinine numeric, urine_ml int,
  sofa_resp int, sofa_coag int, sofa_liver int, sofa_cns int, sofa_renal int, sofa int,
  ventilated boolean not null default false,
  hob boolean not null default false, sat boolean not null default false, oral_care boolean not null default false, cuff boolean not null default false,
  pud boolean not null default false, dvt boolean not null default false,
  sbt_result text check (sbt_result in ('reussie', 'echec', 'non_faite')), sbt_reason text,
  pain_assessed boolean not null default false, cam_icu text check (cam_icu in ('negatif', 'positif', 'non_evaluable')),
  mobility int check (mobility between 0 and 10),           -- échelle de mobilité en réanimation (IMS 0-10)
  family boolean not null default false,
  cvc_needed boolean, urinary_needed boolean,
  goals text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  recorded_at timestamptz not null default now(),
  unique (admission_id, day)
);
select apply_tenant_policies('icu_days', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on icu_days from authenticated;

create or replace function icu_day_save(p_admission uuid, p_day date, p jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare a admissions; r int; c int; l int; n int; k int; total int; prev int; pf numeric; vent boolean; pl int; bili numeric; g int; cr numeric; ur int; card int;
  b boolean := false;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de réanimation'; end if;
  select * into a from admissions where id = p_admission and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Séjour introuvable'; end if;
  if p_day > current_date then raise exception 'Fiche d''un jour futur'; end if;
  pf := nullif(p ->> 'pf_ratio', '')::numeric; vent := coalesce((p ->> 'ventilated')::boolean, false);
  pl := nullif(p ->> 'platelets', '')::int; bili := nullif(p ->> 'bilirubin', '')::numeric; g := nullif(p ->> 'gcs', '')::int;
  cr := nullif(p ->> 'creatinine', '')::numeric; ur := nullif(p ->> 'urine_ml', '')::int; card := nullif(p ->> 'cardio', '')::int;
  r := case when pf is null then null when pf < 100 and vent then 4 when pf < 200 and vent then 3 when pf < 300 then 2 when pf < 400 then 1 else 0 end;
  c := case when pl is null then null when pl < 20 then 4 when pl < 50 then 3 when pl < 100 then 2 when pl < 150 then 1 else 0 end;
  l := case when bili is null then null when bili > 204 then 4 when bili >= 102 then 3 when bili >= 33 then 2 when bili >= 20 then 1 else 0 end;
  n := case when g is null then null when g < 6 then 4 when g <= 9 then 3 when g <= 12 then 2 when g <= 14 then 1 else 0 end;
  k := case when cr is null and ur is null then null
            when coalesce(cr, 0) > 440 or (ur is not null and ur < 200) then 4 when coalesce(cr, 0) >= 300 or (ur is not null and ur < 500) then 3
            when coalesce(cr, 0) >= 171 then 2 when coalesce(cr, 0) >= 110 then 1 else 0 end;
  total := coalesce(r, 0) + coalesce(c, 0) + coalesce(l, 0) + coalesce(card, 0) + coalesce(n, 0) + coalesce(k, 0);
  -- libération de la ventilation : épreuve de ventilation spontanée tracée chaque jour chez le patient ventilé
  if vent and coalesce(p ->> 'sbt_result', '') = '' then raise exception 'Patient ventilé : tracez l''épreuve de ventilation spontanée (réussie, échec ou non faite avec la raison)'; end if;
  if p ->> 'sbt_result' = 'non_faite' and coalesce(trim(p ->> 'sbt_reason'), '') = '' then raise exception 'Épreuve non faite : indiquez la raison (FiO2 > 50 %%, PEP > 8, instabilité, sédation profonde indispensable)'; end if;
  if coalesce(p ->> 'cam_icu', '') = '' then raise exception 'Évaluez le délirium (CAM-ICU), ou « non évaluable » si RASS ≤ −4'; end if;
  insert into icu_days(clinic_id, admission_id, day, pf_ratio, platelets, bilirubin, cardio, gcs, creatinine, urine_ml, sofa_resp, sofa_coag, sofa_liver, sofa_cns, sofa_renal, sofa,
      ventilated, hob, sat, oral_care, cuff, pud, dvt, sbt_result, sbt_reason, pain_assessed, cam_icu, mobility, family, cvc_needed, urinary_needed, goals)
    values (a.clinic_id, a.id, p_day, pf, pl, bili, card, g, cr, ur, r, c, l, n, k, total, vent,
      coalesce((p ->> 'hob')::boolean, b), coalesce((p ->> 'sat')::boolean, b), coalesce((p ->> 'oral_care')::boolean, b), coalesce((p ->> 'cuff')::boolean, b),
      coalesce((p ->> 'pud')::boolean, b), coalesce((p ->> 'dvt')::boolean, b), nullif(p ->> 'sbt_result', ''), nullif(trim(p ->> 'sbt_reason'), ''),
      coalesce((p ->> 'pain_assessed')::boolean, b), p ->> 'cam_icu', nullif(p ->> 'mobility', '')::int, coalesce((p ->> 'family')::boolean, b),
      (p ->> 'cvc_needed')::boolean, (p ->> 'urinary_needed')::boolean, nullif(trim(p ->> 'goals'), ''))
    on conflict (admission_id, day) do update set pf_ratio = excluded.pf_ratio, platelets = excluded.platelets, bilirubin = excluded.bilirubin, cardio = excluded.cardio,
      gcs = excluded.gcs, creatinine = excluded.creatinine, urine_ml = excluded.urine_ml, sofa_resp = excluded.sofa_resp, sofa_coag = excluded.sofa_coag,
      sofa_liver = excluded.sofa_liver, sofa_cns = excluded.sofa_cns, sofa_renal = excluded.sofa_renal, sofa = excluded.sofa, ventilated = excluded.ventilated,
      hob = excluded.hob, sat = excluded.sat, oral_care = excluded.oral_care, cuff = excluded.cuff, pud = excluded.pud, dvt = excluded.dvt,
      sbt_result = excluded.sbt_result, sbt_reason = excluded.sbt_reason, pain_assessed = excluded.pain_assessed, cam_icu = excluded.cam_icu,
      mobility = excluded.mobility, family = excluded.family, cvc_needed = excluded.cvc_needed, urinary_needed = excluded.urinary_needed, goals = excluded.goals,
      recorded_by = auth.uid(), recorded_at = now();
  select sofa into prev from icu_days where admission_id = a.id and day < p_day order by day desc limit 1;
  if prev is not null and total - prev >= 2 then
    perform notify_staff(a.clinic_id, array['medecin']::staff_role[], 'critical', 'Réanimation : SOFA en hausse', 'SOFA ' || prev || ' → ' || total || ' : défaillance nouvelle, rechercher un sepsis.', '/admissions/' || a.id || '/reanimation', a.patient_id);
  end if;
  if p ->> 'cam_icu' = 'positif' then
    perform notify_staff(a.clinic_id, array['medecin']::staff_role[], 'warn', 'Réanimation : délirium (CAM-ICU positif)', 'Rechercher une cause, limiter benzodiazépines et contentions, réorienter.', '/admissions/' || a.id || '/reanimation', a.patient_id);
  end if;
  if (p ->> 'cvc_needed')::boolean is false or (p ->> 'urinary_needed')::boolean is false then
    perform notify_staff(a.clinic_id, array['infirmier']::staff_role[], 'info', 'Réanimation : dispositif à retirer', 'Cathéter central ou sonde urinaire jugé non nécessaire ce jour.', '/admissions/' || a.id || '/securite', a.patient_id);
  end if;
  return total;
end $$;

create or replace function icu_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select * from icu_days where clinic_id = current_clinic_id() and day between p_from and p_to)
  select jsonb_build_object(
    'days', (select count(*) from d),
    'patients', (select count(distinct admission_id) from d),
    'vent_days', (select count(*) from d where ventilated),
    'vap_full', (select count(*) from d where ventilated and hob and sat and oral_care and cuff and pud and dvt),
    'sbt_done', (select count(*) from d where ventilated and sbt_result in ('reussie', 'echec')),
    'sbt_success', (select count(*) from d where ventilated and sbt_result = 'reussie'),
    'cam_assessed', (select count(*) from d where cam_icu in ('negatif', 'positif')),
    'delirium', (select count(*) from d where cam_icu = 'positif'),
    'mobilised', (select count(*) from d where mobility >= 2),
    'pain', (select count(*) from d where pain_assessed),
    'family', (select count(*) from d where family),
    'sofa_mean', (select round(avg(sofa), 1) from d),
    'device_removable', (select count(*) from d where cvc_needed is false or urinary_needed is false))
$$;

-- ================================================================ malnutrition aiguë de l'enfant
create table if not exists malnutrition_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  opened_at timestamptz not null default now(),
  age_months int not null,
  weight_kg numeric not null,
  muac_mm int,
  whz numeric,
  oedema text not null default '0' check (oedema in ('0', '+', '++', '+++')),
  appetite text not null check (appetite in ('bon', 'mauvais', 'non_fait')),
  complications text,
  classification text not null check (classification in ('mas_compliquee', 'mas', 'mam')),
  program text not null check (program in ('ureni', 'urenas', 'urenam')),
  target_weight numeric,
  status text not null default 'en_cours' check (status in ('en_cours', 'gueri', 'abandon', 'deces', 'non_repondant', 'transfere')),
  closed_at timestamptz, close_note text,
  opened_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists malnutrition_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  case_id uuid not null references malnutrition_cases(id) on delete cascade,
  visited_at timestamptz not null default now(),
  weight_kg numeric not null,
  muac_mm int,
  oedema text not null default '0' check (oedema in ('0', '+', '++', '+++')),
  note text,
  by_user uuid references profiles(id) on delete set null default auth.uid()
);
select apply_tenant_policies('malnutrition_cases', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('malnutrition_visits', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on malnutrition_cases, malnutrition_visits from authenticated;

create or replace function mal_open(p_patient uuid, p_admission uuid, p_weight numeric, p_muac int, p_whz numeric, p_oedema text, p_appetite text, p_complications text) returns uuid
language plpgsql security definer set search_path = public as $$
declare pt patients; m int; cls text; prog text; v uuid; sam boolean; mam boolean;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into pt from patients where id = p_patient and clinic_id = current_clinic_id();
  if pt.id is null or pt.birth_date is null then raise exception 'Patient introuvable ou date de naissance inconnue'; end if;
  m := (extract(year from age(pt.birth_date)) * 12 + extract(month from age(pt.birth_date)))::int;
  if m < 6 or m > 59 then raise exception 'Protocole de 6 à 59 mois (âge : % mois) : nourrisson de moins de 6 mois → avis spécialisé', m; end if;
  if p_weight is null or p_weight <= 0 then raise exception 'Poids obligatoire'; end if;
  if p_muac is null and p_whz is null then raise exception 'Mesurez le périmètre brachial (PB) ou le rapport poids/taille (z-score)'; end if;
  if exists (select 1 from malnutrition_cases where patient_id = p_patient and status = 'en_cours') then raise exception 'Prise en charge déjà en cours pour cet enfant'; end if;
  sam := coalesce(p_muac < 115, false) or coalesce(p_whz < -3, false) or coalesce(p_oedema, '0') <> '0';
  mam := not sam and (coalesce(p_muac between 115 and 124, false) or coalesce(p_whz >= -3 and p_whz < -2, false));
  if not sam and not mam then raise exception 'Pas de malnutrition aiguë (PB ≥ 125 mm, z-score ≥ −2, pas d''œdème) : conseils nutritionnels et suivi de croissance'; end if;
  if sam and (p_oedema = '+++' or coalesce(trim(p_complications), '') <> '' or p_appetite = 'mauvais' or (p_oedema in ('+', '++') and coalesce(p_muac < 115, false))) then
    cls := 'mas_compliquee'; prog := 'ureni';
  elsif sam then
    if p_appetite = 'non_fait' then raise exception 'MAS sans complication : faites le test de l''appétit (ATPE) avant d''orienter'; end if;
    cls := 'mas'; prog := 'urenas';
  else cls := 'mam'; prog := 'urenam'; end if;
  insert into malnutrition_cases(clinic_id, patient_id, admission_id, age_months, weight_kg, muac_mm, whz, oedema, appetite, complications, classification, program, target_weight)
    values (pt.clinic_id, pt.id, p_admission, m, p_weight, p_muac, p_whz, coalesce(p_oedema, '0'), p_appetite, nullif(trim(p_complications), ''), cls, prog,
            case when cls <> 'mam' then round(p_weight * 1.15, 2) end)
    returning id into v;
  insert into malnutrition_visits(clinic_id, case_id, weight_kg, muac_mm, oedema, note) values (pt.clinic_id, v, p_weight, p_muac, coalesce(p_oedema, '0'), 'Admission');
  if cls = 'mas_compliquee' then
    perform notify_staff(pt.clinic_id, array['medecin']::staff_role[], 'critical', 'Malnutrition aiguë sévère compliquée', 'Hospitalisation en URENI : phase 1 (F-75), glycémie, température, antibiotique.', '/pediatrie/malnutrition/' || v, pt.id);
  end if;
  return v;
end $$;

create or replace function mal_visit(p_case uuid, p_weight numeric, p_muac int, p_oedema text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c malnutrition_cases; last numeric;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into c from malnutrition_cases where id = p_case and clinic_id = current_clinic_id() and status = 'en_cours';
  if c.id is null then raise exception 'Prise en charge introuvable ou close'; end if;
  if p_weight is null or p_weight <= 0 then raise exception 'Poids obligatoire'; end if;
  select weight_kg into last from malnutrition_visits where case_id = c.id order by visited_at desc limit 1;
  insert into malnutrition_visits(clinic_id, case_id, weight_kg, muac_mm, oedema, note) values (c.clinic_id, c.id, p_weight, p_muac, coalesce(p_oedema, '0'), nullif(trim(p_note), ''));
  if last is not null and p_weight < last then
    perform notify_staff(c.clinic_id, array['medecin']::staff_role[], 'warn', 'Malnutrition : perte de poids', 'Recherche d''une infection, de l''observance ATPE, d''un partage familial.', '/pediatrie/malnutrition/' || c.id, c.patient_id);
  end if;
end $$;

create or replace function mal_close(p_case uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c malnutrition_cases; v malnutrition_visits; prev malnutrition_visits;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into c from malnutrition_cases where id = p_case and clinic_id = current_clinic_id() and status = 'en_cours';
  if c.id is null then raise exception 'Prise en charge introuvable ou close'; end if;
  if p_outcome not in ('gueri', 'abandon', 'deces', 'non_repondant', 'transfere') then raise exception 'Issue inconnue'; end if;
  select * into v from malnutrition_visits where case_id = c.id order by visited_at desc limit 1;
  select * into prev from malnutrition_visits where case_id = c.id and id <> v.id order by visited_at desc limit 1;
  if p_outcome = 'gueri' then
    if c.classification <> 'mam' and (v.weight_kg < c.target_weight or v.oedema <> '0' or coalesce(prev.oedema, '+') <> '0') then
      raise exception 'Critères de guérison non atteints : gain de 15 %% (objectif % kg, actuel % kg) et absence d''œdème à deux visites successives', c.target_weight, v.weight_kg;
    end if;
    if v.muac_mm is not null and v.muac_mm < 125 then raise exception 'Critère non atteint : PB % mm (≥ 125 mm requis)', v.muac_mm; end if;
  end if;
  if p_outcome in ('abandon', 'non_repondant', 'transfere', 'deces') and coalesce(trim(p_note), '') = '' then raise exception 'Précisez les circonstances'; end if;
  update malnutrition_cases set status = p_outcome, closed_at = now(), close_note = nullif(trim(p_note), '') where id = c.id;
end $$;

create or replace function mal_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (select * from malnutrition_cases where clinic_id = current_clinic_id() and closed_at >= p_from and closed_at < p_to + 1 and classification <> 'mam'),
  o as (select * from malnutrition_cases where clinic_id = current_clinic_id() and opened_at >= p_from and opened_at < p_to + 1)
  select jsonb_build_object(
    'opened', (select count(*) from o),
    'by_class', (select coalesce(jsonb_object_agg(classification, n), '{}') from (select classification, count(*) n from o group by 1) x),
    'exits', (select count(*) from c where status <> 'transfere'),
    'cured', (select count(*) from c where status = 'gueri'),
    'deaths', (select count(*) from c where status = 'deces'),
    'defaulted', (select count(*) from c where status = 'abandon'),
    'non_resp', (select count(*) from c where status = 'non_repondant'),
    'los_median_days', (select percentile_cont(0.5) within group (order by extract(epoch from closed_at - opened_at) / 86400) from c where status = 'gueri'),
    'active', (select count(*) from malnutrition_cases where clinic_id = current_clinic_id() and status = 'en_cours'))
$$;

-- ================================================================ nutrition clinique
create or replace function nutrition_assessments_alert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.risk = 'eleve' then
    perform notify_staff(new.clinic_id, array['medecin']::staff_role[], 'warn', 'Nutrition : risque élevé de dénutrition',
      coalesce('NRS-2002 ' || new.nrs_score, 'Périmètre brachial ' || new.muac_mm || ' mm') || ' : plan nutritionnel et pesée hebdomadaire.',
      case when new.admission_id is not null then '/admissions/' || new.admission_id || '/nutrition' else '/patients/' || new.patient_id end, new.patient_id);
  end if;
  return null;
end $$;
drop trigger if exists nutrition_assessments_alert on nutrition_assessments;
create trigger nutrition_assessments_alert after insert on nutrition_assessments for each row execute function nutrition_assessments_alert();

create or replace function nutrition_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select * from admissions where clinic_id = current_clinic_id() and admitted_at >= p_from and admitted_at < p_to + 1),
  s as (select a.id, min(n.assessed_at) as first_at, bool_or(n.risk = 'eleve') as high from a join nutrition_assessments n on n.admission_id = a.id group by a.id)
  select jsonb_build_object(
    'admissions', (select count(*) from a),
    'screened_48h', (select count(*) from s join a on a.id = s.id where s.first_at <= a.admitted_at + interval '48 hours'),
    'high_risk', (select count(*) from s where high),
    'with_plan', (select count(distinct n.admission_id) from nutrition_assessments n join a on a.id = n.admission_id where n.risk = 'eleve' and n.plan is not null))
$$;

-- ================================================================ droits
grant select on icu_days, malnutrition_cases, malnutrition_visits to authenticated;
grant all on icu_days, malnutrition_cases, malnutrition_visits to service_role;
do $$ declare t text; begin
  foreach t in array array['icu_days', 'malnutrition_cases', 'malnutrition_visits'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function icu_day_save(uuid, date, jsonb), icu_indicators(date, date), mal_open(uuid, uuid, numeric, int, numeric, text, text, text),
  mal_visit(uuid, numeric, int, text, text), mal_close(uuid, text, text), mal_indicators(date, date), nutrition_indicators(date, date) from public, anon;
grant execute on function icu_day_save(uuid, date, jsonb), icu_indicators(date, date), mal_open(uuid, uuid, numeric, int, numeric, text, text, text),
  mal_visit(uuid, numeric, int, text, text), mal_close(uuid, text, text), mal_indicators(date, date), nutrition_indicators(date, date) to authenticated, service_role;
