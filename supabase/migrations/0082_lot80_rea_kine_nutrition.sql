-- Lot 80 : réanimation, kinésithérapie et nutrition (rattachées au séjour).
--  Réanimation : feuille de surveillance horaire (Glasgow, PAM, SpO₂, ventilation, sédation RASS, entrées et sorties).
--  Kinésithérapie : prescription médicale, séances (douleur avant et après), acte facturable créé à chaque séance.
--  Nutrition : évaluation (IMC, périmètre brachial, NRS-2002 simplifié), plan nutritionnel, suivi du poids.

create table if not exists icu_obs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  observed_at timestamptz not null default now(),
  gcs_e int check (gcs_e between 1 and 4), gcs_v int check (gcs_v between 1 and 5), gcs_m int check (gcs_m between 1 and 6),
  rass int check (rass between -5 and 4),
  sys int check (sys between 30 and 260), dia int check (dia between 10 and 180),
  hr int check (hr between 20 and 250), spo2 int check (spo2 between 40 and 100), temp numeric check (temp between 30 and 44),
  rr int check (rr between 0 and 80),
  vent_mode text check (vent_mode in ('aucune', 'o2_lunettes', 'o2_masque', 'vni', 'vc', 'vpc', 'vs_ai')),
  fio2 int check (fio2 between 21 and 100), peep int check (peep between 0 and 25),
  glycemia numeric check (glycemia between 0.1 and 10),
  intake_ml int check (intake_ml between 0 and 5000),            -- entrées depuis la mesure précédente
  output_ml int check (output_ml between 0 and 5000),            -- sorties (diurèse, drains…)
  urine_ml int check (urine_ml between 0 and 3000),
  note text,
  observed_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists icu_obs_adm on icu_obs(admission_id, observed_at);

create table if not exists kine_prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  kind text not null check (kind in ('respiratoire', 'motrice', 'post_operatoire', 'neurologique', 'drainage', 'autre')),
  indication text not null check (length(trim(indication)) >= 3),
  sessions_planned int not null check (sessions_planned between 1 and 60),
  frequency text,
  status text not null default 'en_cours' check (status in ('en_cours', 'terminee', 'arretee')),
  prescribed_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closing_note text
);

create table if not exists kine_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  prescription_id uuid not null references kine_prescriptions(id) on delete cascade,
  session_at timestamptz not null default now(),
  duration_min int not null check (duration_min between 5 and 180),
  content text not null check (length(trim(content)) >= 3),
  pain_before int check (pain_before between 0 and 10),
  pain_after int check (pain_after between 0 and 10),
  tolerance text check (tolerance in ('bonne', 'moyenne', 'mauvaise')),
  act_id uuid references performed_acts(id) on delete set null,
  done_by uuid references profiles(id) on delete set null default auth.uid()
);

create table if not exists nutrition_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  assessed_at timestamptz not null default now(),
  weight_kg numeric not null check (weight_kg between 0.4 and 300),
  height_cm numeric check (height_cm between 30 and 230),
  muac_mm int check (muac_mm between 50 and 500),                -- périmètre brachial
  bmi numeric,
  weight_loss_pct numeric check (weight_loss_pct between 0 and 60),  -- sur 3 mois
  intake_reduced boolean not null default false,                  -- apports réduits la semaine passée
  severe_illness boolean not null default false,
  nrs_score int,
  risk text not null check (risk in ('faible', 'modere', 'eleve')),
  plan text,
  diet text,
  supplements text,
  route text check (route in ('orale', 'enterale', 'parenterale')),
  assessed_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists nutrition_patient on nutrition_assessments(patient_id, assessed_at desc);

do $$ declare t text; begin
  foreach t in array array['icu_obs', 'kine_prescriptions', 'kine_sessions', 'nutrition_assessments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''medecin'', ''infirmier'', ''direction'', ''qualite''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;

create or replace function care_guard(p_admission uuid) returns admissions language plpgsql stable security definer set search_path = public as $$
declare a admissions;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into a from admissions where id = p_admission and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Séjour introuvable'; end if;
  if a.status <> 'en_cours' then raise exception 'Séjour clos'; end if;
  return a;
end $$;

create or replace function add_icu_obs(p_admission uuid, p_at timestamptz, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare a admissions; v uuid;
begin
  a := care_guard(p_admission);
  if (p->>'sys' is null) <> (p->>'dia' is null) then raise exception 'Saisissez la tension complète'; end if;
  if (select count(*) from jsonb_each(p) where value <> 'null'::jsonb and key <> 'note') = 0 then raise exception 'Saisissez au moins une mesure'; end if;
  insert into icu_obs(clinic_id, admission_id, observed_at, gcs_e, gcs_v, gcs_m, rass, sys, dia, hr, spo2, temp, rr, vent_mode, fio2, peep, glycemia, intake_ml, output_ml, urine_ml, note)
  values (a.clinic_id, a.id, coalesce(p_at, now()), (p->>'gcs_e')::int, (p->>'gcs_v')::int, (p->>'gcs_m')::int, (p->>'rass')::int, (p->>'sys')::int, (p->>'dia')::int,
          (p->>'hr')::int, (p->>'spo2')::int, (p->>'temp')::numeric, (p->>'rr')::int, p->>'vent_mode', (p->>'fio2')::int, (p->>'peep')::int, (p->>'glycemia')::numeric,
          (p->>'intake_ml')::int, (p->>'output_ml')::int, (p->>'urine_ml')::int, nullif(trim(p->>'note'), ''))
  returning id into v;
  return v;
end $$;

create or replace function prescribe_kine(p_patient uuid, p_admission uuid, p_kind text, p_indication text, p_sessions int, p_frequency text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'La kinésithérapie est prescrite par un médecin'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if p_admission is not null then perform care_guard(p_admission); end if;
  insert into kine_prescriptions(clinic_id, patient_id, admission_id, kind, indication, sessions_planned, frequency)
  values (current_clinic_id(), p_patient, p_admission, p_kind, trim(p_indication), p_sessions, nullif(trim(p_frequency), ''))
  returning id into v;
  return v;
end $$;

-- Séance : tracée, puis acte « Séance de kinésithérapie » créé pour la facturation (si le catalogue le contient).
create or replace function record_kine_session(p_prescription uuid, p_duration int, p_content text, p_pain_before int, p_pain_after int, p_tolerance text) returns uuid
language plpgsql security definer set search_path = public as $$
declare k kine_prescriptions; v uuid; v_act uuid; v_code text; b billable_acts; n int;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into k from kine_prescriptions where id = p_prescription and clinic_id = current_clinic_id();
  if k.id is null then raise exception 'Prescription introuvable'; end if;
  if k.status <> 'en_cours' then raise exception 'Prescription close'; end if;
  select count(*) into n from kine_sessions where prescription_id = k.id;
  if n >= k.sessions_planned then raise exception 'Les % séances prescrites sont faites : demandez une nouvelle prescription', k.sessions_planned; end if;
  v_code := case when k.kind = 'respiratoire' then 'KINE-R' else 'KINE' end;
  select * into b from billable_acts where clinic_id = k.clinic_id and code = v_code and active;
  if b.id is null then select * into b from billable_acts where clinic_id = k.clinic_id and code = 'KINE' and active; end if;
  if b.id is not null then
    insert into performed_acts(clinic_id, patient_id, admission_id, act_id, label, quantity, unit_price, note)
    values (k.clinic_id, k.patient_id, k.admission_id, b.id, b.label, 1, b.price, 'Séance ' || (n + 1) || '/' || k.sessions_planned) returning id into v_act;
  end if;
  insert into kine_sessions(clinic_id, prescription_id, duration_min, content, pain_before, pain_after, tolerance, act_id)
  values (k.clinic_id, k.id, p_duration, trim(p_content), p_pain_before, p_pain_after, p_tolerance, v_act) returning id into v;
  if n + 1 = k.sessions_planned then update kine_prescriptions set status = 'terminee', closed_at = now(), closing_note = 'Toutes les séances prescrites sont faites' where id = k.id; end if;
  return v;
end $$;

create or replace function close_kine(p_prescription uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Indiquez le motif de l''arrêt'; end if;
  update kine_prescriptions set status = 'arretee', closed_at = now(), closing_note = trim(p_note) where id = p_prescription and clinic_id = current_clinic_id() and status = 'en_cours';
  if not found then raise exception 'Prescription introuvable ou close'; end if;
end $$;

-- Évaluation nutritionnelle : IMC, NRS-2002 simplifié (0 à 6) ; enfant de 6 à 59 mois : périmètre brachial (OMS : < 115 mm MAS, < 125 mm MAM).
create or replace function assess_nutrition(p_patient uuid, p_admission uuid, p_weight numeric, p_height numeric, p_muac int, p_loss numeric,
  p_intake boolean, p_severe boolean, p_plan text, p_diet text, p_supplements text, p_route text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pt patients; v_bmi numeric; v_nrs int := 0; v_risk text; v uuid; v_age_m int;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into pt from patients where id = p_patient and clinic_id = current_clinic_id();
  if pt.id is null then raise exception 'Patient introuvable'; end if;
  v_age_m := case when pt.birth_date is null then null else (extract(year from age(pt.birth_date)) * 12 + extract(month from age(pt.birth_date)))::int end;
  if p_height is not null then v_bmi := round(p_weight / ((p_height / 100) ^ 2), 1); end if;
  if v_age_m is not null and v_age_m between 6 and 59 then
    if p_muac is null then raise exception 'Enfant de 6 à 59 mois : mesurez le périmètre brachial'; end if;
    v_risk := case when p_muac < 115 then 'eleve' when p_muac < 125 then 'modere' else 'faible' end;
    v_nrs := null;
  else
    v_nrs := (case when v_bmi < 18.5 or coalesce(p_loss, 0) >= 15 then 3 when coalesce(p_loss, 0) >= 10 or v_bmi < 20.5 then 2 when coalesce(p_loss, 0) >= 5 then 1 else 0 end)
             + case when p_intake then 1 else 0 end + case when p_severe then 2 else 0 end
             + case when v_age_m is not null and v_age_m >= 840 then 1 else 0 end;
    v_risk := case when v_nrs >= 3 then 'eleve' when v_nrs = 2 then 'modere' else 'faible' end;
  end if;
  insert into nutrition_assessments(clinic_id, patient_id, admission_id, weight_kg, height_cm, muac_mm, bmi, weight_loss_pct, intake_reduced, severe_illness, nrs_score, risk, plan, diet, supplements, route)
  values (pt.clinic_id, pt.id, p_admission, p_weight, p_height, p_muac, v_bmi, p_loss, coalesce(p_intake, false), coalesce(p_severe, false), v_nrs, v_risk,
          nullif(trim(p_plan), ''), nullif(trim(p_diet), ''), nullif(trim(p_supplements), ''), p_route)
  returning id into v;
  if p_admission is not null and nullif(trim(p_diet), '') is not null then update admissions set diet_note = trim(p_diet) where id = p_admission and patient_id = pt.id; end if;
  return jsonb_build_object('id', v, 'bmi', v_bmi, 'nrs', v_nrs, 'risk', v_risk);
end $$;

revoke all on function care_guard(uuid), add_icu_obs(uuid, timestamptz, jsonb), prescribe_kine(uuid, uuid, text, text, int, text), record_kine_session(uuid, int, text, int, int, text),
  close_kine(uuid, text), assess_nutrition(uuid, uuid, numeric, numeric, int, numeric, boolean, boolean, text, text, text, text) from public, anon;
grant execute on function care_guard(uuid), add_icu_obs(uuid, timestamptz, jsonb), prescribe_kine(uuid, uuid, text, text, int, text), record_kine_session(uuid, int, text, int, int, text),
  close_kine(uuid, text), assess_nutrition(uuid, uuid, numeric, numeric, int, numeric, boolean, boolean, text, text, text, text) to authenticated, service_role;
