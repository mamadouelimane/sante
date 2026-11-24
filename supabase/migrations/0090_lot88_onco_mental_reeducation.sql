-- Lot 88 : cancérologie (registre, RCP, protocoles et cycles de chimiothérapie), santé mentale (dépistage PHQ-9 / GAD-7,
-- file active), rééducation et handicap (plans, indice de Barthel, aides techniques).

-- ================================================== cancérologie
create table if not exists cancer_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  icd_code text not null check (icd_code ~ '^(C|D0)'),
  site text not null,
  histology text,
  basis text not null check (basis in ('histologie', 'cytologie', 'imagerie', 'clinique', 'marqueurs')),
  diagnosed_on date not null,
  tnm text,
  stage text check (stage is null or stage in ('0', 'I', 'II', 'III', 'IV', 'inconnu')),
  status text not null default 'bilan' check (status in ('bilan', 'traitement', 'remission', 'recidive', 'palliatif', 'decede', 'perdu_de_vue')),
  referent_id uuid references profiles(id) on delete set null,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists tumor_boards (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  case_id uuid not null references cancer_cases(id) on delete cascade,
  held_on date not null default current_date,
  participants text not null check (length(trim(participants)) >= 3),
  decision text not null check (length(trim(decision)) >= 5),
  modalities text[] not null default '{}',
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists chemo_protocols (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null,
  indication text,
  cycle_days int not null check (cycle_days between 7 and 42),
  cycles int not null check (cycles between 1 and 12),
  drugs jsonb not null,           -- [{ "dci": "…", "dose": 60, "unit": "mg/m2" | "mg/kg" | "AUC" | "mg", "day": 1, "route": "IV" }]
  min_neutrophils numeric not null default 1.5,
  min_platelets int not null default 100,
  source text,
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists chemo_cycles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  case_id uuid not null references cancer_cases(id) on delete cascade,
  protocol_id uuid not null references chemo_protocols(id) on delete restrict,
  cycle_no int not null check (cycle_no >= 1),
  planned_on date not null,
  weight_kg numeric not null check (weight_kg between 2 and 300),
  height_cm numeric not null check (height_cm between 40 and 230),
  bsa numeric not null,
  reduction_pct int not null default 0 check (reduction_pct between 0 and 50),
  doses jsonb not null,           -- doses calculées et arrondies, pour validation pharmaceutique
  neutrophils numeric, platelets int,
  status text not null default 'prescrit' check (status in ('prescrit', 'valide_pharmacie', 'administre', 'reporte', 'annule')),
  note text,
  prescribed_by uuid references profiles(id) on delete set null default auth.uid(),
  validated_by uuid references profiles(id) on delete set null,
  administered_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (case_id, protocol_id, cycle_no)
);

create or replace function seed_chemo_protocols(p_clinic uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' and not (has_role('admin', 'medecin', 'pharmacie') and p_clinic = current_clinic_id()) then raise exception 'Droits insuffisants'; end if;
  insert into chemo_protocols(clinic_id, code, name, indication, cycle_days, cycles, drugs, source) values
  (p_clinic, 'AC60', 'AC 60 (doxorubicine, cyclophosphamide)', 'Cancer du sein, adjuvant ou néoadjuvant', 21, 4,
   '[{"dci":"Doxorubicine","dose":60,"unit":"mg/m2","day":1,"route":"IV"},{"dci":"Cyclophosphamide","dose":600,"unit":"mg/m2","day":1,"route":"IV"}]', 'Liste OMS des médicaments essentiels (cancérologie)'),
  (p_clinic, 'PACLI-H', 'Paclitaxel hebdomadaire', 'Cancer du sein après AC', 7, 12, '[{"dci":"Paclitaxel","dose":80,"unit":"mg/m2","day":1,"route":"IV"}]', 'Liste OMS des médicaments essentiels (cancérologie)'),
  (p_clinic, 'CHOP', 'CHOP', 'Lymphome non hodgkinien', 21, 6,
   '[{"dci":"Cyclophosphamide","dose":750,"unit":"mg/m2","day":1,"route":"IV"},{"dci":"Doxorubicine","dose":50,"unit":"mg/m2","day":1,"route":"IV"},{"dci":"Vincristine","dose":1.4,"unit":"mg/m2","day":1,"route":"IV","max_mg":2},{"dci":"Prednisone","dose":100,"unit":"mg","day":1,"route":"PO","note":"J1 à J5"}]', 'Liste OMS des médicaments essentiels (cancérologie)'),
  (p_clinic, 'CISRT', 'Cisplatine hebdomadaire avec radiothérapie', 'Cancer du col de l''utérus localement avancé', 7, 5, '[{"dci":"Cisplatine","dose":40,"unit":"mg/m2","day":1,"route":"IV"}]', 'OMS, prise en charge du cancer du col'),
  (p_clinic, 'BMV', 'Vincristine, méthotrexate (lymphome de Burkitt, pédiatrie) — à adapter', 'Lymphome de Burkitt de l''enfant (protocole simplifié, à valider)', 21, 6,
   '[{"dci":"Cyclophosphamide","dose":40,"unit":"mg/kg","day":1,"route":"IV"}]', 'Groupe franco-africain d''oncologie pédiatrique (GFAOP), à valider localement')
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Surface corporelle (Mosteller) et doses du cycle ; report automatique si les prérequis biologiques ne sont pas atteints.
create or replace function prescribe_cycle(p_case uuid, p_protocol uuid, p_cycle int, p_date date, p_weight numeric, p_height numeric, p_reduction int, p_neutro numeric, p_platelets int, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c cancer_cases; pr chemo_protocols; v_bsa numeric; d jsonb; doses jsonb := '[]'; dose numeric; v uuid; v_status text := 'prescrit'; v_msg text;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  select * into c from cancer_cases where id = p_case and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Dossier de cancérologie introuvable'; end if;
  select * into pr from chemo_protocols where id = p_protocol and clinic_id = current_clinic_id() and active;
  if pr.id is null then raise exception 'Protocole introuvable'; end if;
  if p_cycle > pr.cycles then raise exception 'Le protocole prévoit % cycle(s)', pr.cycles; end if;
  if not exists (select 1 from tumor_boards where case_id = c.id) then raise exception 'Aucune décision de réunion de concertation (RCP) : la chimiothérapie doit être décidée en RCP'; end if;
  v_bsa := round(sqrt(p_weight * p_height / 3600.0)::numeric, 2);
  for d in select * from jsonb_array_elements(pr.drugs) loop
    dose := case d->>'unit' when 'mg/m2' then (d->>'dose')::numeric * v_bsa when 'mg/kg' then (d->>'dose')::numeric * p_weight else (d->>'dose')::numeric end;
    dose := dose * (100 - coalesce(p_reduction, 0)) / 100.0;
    if d ? 'max_mg' and dose > (d->>'max_mg')::numeric then dose := (d->>'max_mg')::numeric; end if;
    doses := doses || jsonb_build_object('dci', d->>'dci', 'dose_mg', round(dose, case when dose < 10 then 2 else 0 end), 'base', concat(d->>'dose', ' ', d->>'unit'), 'route', d->>'route', 'day', (d->>'day')::int, 'note', d->>'note', 'capped', d ? 'max_mg' and dose >= (d->>'max_mg')::numeric);
  end loop;
  if p_neutro is null or p_platelets is null then raise exception 'Saisissez les polynucléaires neutrophiles et les plaquettes du bilan pré-cure'; end if;
  if p_neutro < pr.min_neutrophils or p_platelets < pr.min_platelets then
    v_status := 'reporte';
    v_msg := format('Cure reportée : neutrophiles %s G/L (seuil %s), plaquettes %s G/L (seuil %s)', p_neutro, pr.min_neutrophils, p_platelets, pr.min_platelets);
  end if;
  insert into chemo_cycles(clinic_id, case_id, protocol_id, cycle_no, planned_on, weight_kg, height_cm, bsa, reduction_pct, doses, neutrophils, platelets, status, note)
  values (c.clinic_id, c.id, pr.id, p_cycle, coalesce(p_date, current_date), p_weight, p_height, v_bsa, coalesce(p_reduction, 0), doses, p_neutro, p_platelets, v_status, coalesce(v_msg, nullif(trim(p_note), '')))
  on conflict (case_id, protocol_id, cycle_no) do update set planned_on = excluded.planned_on, weight_kg = excluded.weight_kg, height_cm = excluded.height_cm, bsa = excluded.bsa,
    reduction_pct = excluded.reduction_pct, doses = excluded.doses, neutrophils = excluded.neutrophils, platelets = excluded.platelets, status = excluded.status, note = excluded.note,
    prescribed_by = auth.uid(), validated_by = null, administered_by = null
  where chemo_cycles.status in ('prescrit', 'reporte')
  returning id into v;
  if v is null then raise exception 'Ce cycle est déjà validé ou administré'; end if;
  update cancer_cases set status = 'traitement' where id = c.id and status = 'bilan';
  return jsonb_build_object('id', v, 'status', v_status, 'bsa', v_bsa, 'message', v_msg);
end $$;

-- Double contrôle : le pharmacien valide, un soignant différent du prescripteur administre.
create or replace function cycle_step(p_cycle uuid, p_step text) returns void language plpgsql security definer set search_path = public as $$
declare cy chemo_cycles;
begin
  select * into cy from chemo_cycles where id = p_cycle and clinic_id = current_clinic_id();
  if cy.id is null then raise exception 'Cycle introuvable'; end if;
  if p_step = 'valider' then
    if not has_role('admin', 'pharmacie') then raise exception 'Validation réservée au pharmacien'; end if;
    if cy.status <> 'prescrit' then raise exception 'Seul un cycle prescrit peut être validé'; end if;
    update chemo_cycles set status = 'valide_pharmacie', validated_by = auth.uid() where id = cy.id;
  elsif p_step = 'administrer' then
    if not has_role('admin', 'infirmier', 'medecin') then raise exception 'Réservé aux soignants'; end if;
    if cy.status <> 'valide_pharmacie' then raise exception 'La préparation doit d''abord être validée par la pharmacie'; end if;
    if cy.prescribed_by = auth.uid() then raise exception 'L''administration doit être faite par un autre soignant que le prescripteur'; end if;
    update chemo_cycles set status = 'administre', administered_by = auth.uid() where id = cy.id;
  else raise exception 'Étape inconnue'; end if;
end $$;

-- ================================================== santé mentale
create table if not exists mh_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  tool text not null check (tool in ('phq9', 'gad7')),
  items int[] not null,
  score int not null,
  severity text not null,
  suicide_risk boolean not null default false,
  safety_plan text,
  assessed_by uuid references profiles(id) on delete set null default auth.uid(),
  assessed_at timestamptz not null default now()
);
create table if not exists mh_followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  condition text not null check (condition in ('depression', 'anxiete', 'psychose', 'bipolaire', 'epilepsie', 'addiction', 'demence', 'autre')),
  clinician_id uuid references profiles(id) on delete set null,
  treatment text,
  next_visit date,
  status text not null default 'actif' check (status in ('actif', 'stabilise', 'perdu_de_vue', 'clos')),
  updated_at timestamptz not null default now(),
  unique (patient_id, condition)
);

create or replace function record_mh_assessment(p_patient uuid, p_tool text, p_items int[], p_safety text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int := case p_tool when 'phq9' then 9 when 'gad7' then 7 end; s int; sev text; risk boolean := false; v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if n is null or coalesce(array_length(p_items, 1), 0) <> n then raise exception 'Questionnaire incomplet'; end if;
  if exists (select 1 from unnest(p_items) x where x not between 0 and 3) then raise exception 'Réponses de 0 à 3'; end if;
  select sum(x) into s from unnest(p_items) x;
  if p_tool = 'phq9' then
    sev := case when s >= 20 then 'severe' when s >= 15 then 'moderement_severe' when s >= 10 then 'moderee' when s >= 5 then 'legere' else 'minimale' end;
    risk := p_items[9] > 0;
    if risk and length(trim(coalesce(p_safety, ''))) < 5 then raise exception 'Idées suicidaires signalées (question 9) : décrivez l''évaluation immédiate et le plan de sécurité'; end if;
  else
    sev := case when s >= 15 then 'severe' when s >= 10 then 'moderee' when s >= 5 then 'legere' else 'minimale' end;
  end if;
  insert into mh_assessments(clinic_id, patient_id, tool, items, score, severity, suicide_risk, safety_plan) values (current_clinic_id(), p_patient, p_tool, p_items, s, sev, risk, nullif(trim(p_safety), '')) returning id into v;
  perform log_access(p_patient, 'sante_mentale', v::text);
  return jsonb_build_object('id', v, 'score', s, 'severity', sev, 'suicide_risk', risk);
end $$;

create or replace function save_mh_followup(p_patient uuid, p_condition text, p_treatment text, p_next date, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  insert into mh_followups(clinic_id, patient_id, condition, clinician_id, treatment, next_visit, status)
  values (current_clinic_id(), p_patient, p_condition, auth.uid(), nullif(trim(p_treatment), ''), p_next, coalesce(p_status, 'actif'))
  on conflict (patient_id, condition) do update set treatment = excluded.treatment, next_visit = excluded.next_visit, status = excluded.status, clinician_id = auth.uid(), updated_at = now();
end $$;

-- ================================================== rééducation et handicap
create table if not exists rehab_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  condition text not null check (length(trim(condition)) >= 3),
  impairment text not null check (impairment in ('moteur', 'neurologique', 'amputation', 'visuel', 'auditif', 'developpement', 'autre')),
  goals text not null,
  devices text[] not null default '{}',
  equal_opportunity_card boolean not null default false,   -- carte d'égalité des chances (Sénégal)
  status text not null default 'en_cours' check (status in ('en_cours', 'objectifs_atteints', 'arrete')),
  started_on date not null default current_date,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists rehab_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  plan_id uuid not null references rehab_plans(id) on delete cascade,
  items jsonb not null,
  barthel int not null check (barthel between 0 and 100),
  note text,
  assessed_by uuid references profiles(id) on delete set null default auth.uid(),
  assessed_at timestamptz not null default now()
);
-- Indice de Barthel : 10 activités, valeurs autorisées par item.
create or replace function record_barthel(p_plan uuid, p_items jsonb, p_note text) returns int language plpgsql security definer set search_path = public as $$
declare allowed jsonb := '{"alimentation":[0,5,10],"bain":[0,5],"toilette":[0,5],"habillage":[0,5,10],"selles":[0,5,10],"urines":[0,5,10],"wc":[0,5,10],"transferts":[0,5,10,15],"deplacements":[0,5,10,15],"escaliers":[0,5,10]}';
  k text; s int := 0;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from rehab_plans where id = p_plan and clinic_id = current_clinic_id()) then raise exception 'Plan introuvable'; end if;
  for k in select jsonb_object_keys(allowed) loop
    if not (p_items ? k) or not ((allowed -> k) @> to_jsonb((p_items ->> k)::int)) then raise exception 'Valeur invalide pour « % »', k; end if;
    s := s + (p_items ->> k)::int;
  end loop;
  insert into rehab_assessments(clinic_id, plan_id, items, barthel, note) values (current_clinic_id(), p_plan, p_items, s, nullif(trim(p_note), ''));
  return s;
end $$;

-- ================================================== droits
do $$ declare t text; r text; begin
  foreach t in array array['cancer_cases', 'tumor_boards', 'chemo_protocols', 'chemo_cycles', 'rehab_plans', 'rehab_assessments', 'mh_assessments', 'mh_followups'] loop
    r := case when t like 'mh_%' then '''admin'', ''medecin'', ''infirmier'''          -- santé mentale : données particulièrement sensibles
              when t like 'chemo_%' or t in ('cancer_cases', 'tumor_boards') then '''admin'', ''medecin'', ''infirmier'', ''pharmacie'', ''direction'', ''qualite'''
              else '''admin'', ''medecin'', ''infirmier'', ''direction'', ''qualite''' end;
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(%s))', t || '_select', t, r);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    if t not in ('chemo_protocols') then execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t); end if;
  end loop;
end $$;

create or replace function add_cancer_case(p_patient uuid, p_icd text, p_site text, p_histology text, p_basis text, p_date date, p_tnm text, p_stage text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if upper(trim(p_icd)) !~ '^(C|D0)' then raise exception 'Code CIM-10 de tumeur maligne attendu (C00 à D09)'; end if;
  insert into cancer_cases(clinic_id, patient_id, icd_code, site, histology, basis, diagnosed_on, tnm, stage, referent_id)
  values (current_clinic_id(), p_patient, upper(trim(p_icd)), trim(p_site), nullif(trim(p_histology), ''), p_basis, p_date, nullif(trim(p_tnm), ''), nullif(p_stage, ''), auth.uid()) returning id into v;
  return v;
end $$;

create or replace function add_tumor_board(p_case uuid, p_date date, p_participants text, p_decision text, p_modalities text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  if not exists (select 1 from cancer_cases where id = p_case and clinic_id = current_clinic_id()) then raise exception 'Dossier introuvable'; end if;
  if (select count(*) from regexp_split_to_table(trim(coalesce(p_participants, '')), '\s*[,;\n]\s*') x where x <> '') < 3 then raise exception 'Une RCP réunit au moins 3 spécialistes : indiquez les participants'; end if;
  insert into tumor_boards(clinic_id, case_id, held_on, participants, decision, modalities) values (current_clinic_id(), p_case, coalesce(p_date, current_date), trim(p_participants), trim(p_decision), coalesce(p_modalities, '{}'));
end $$;

create or replace function add_rehab_plan(p_patient uuid, p_condition text, p_impairment text, p_goals text, p_devices text[], p_card boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if length(trim(coalesce(p_goals, ''))) < 5 then raise exception 'Fixez au moins un objectif fonctionnel'; end if;
  insert into rehab_plans(clinic_id, patient_id, condition, impairment, goals, devices, equal_opportunity_card) values (current_clinic_id(), p_patient, trim(p_condition), p_impairment, trim(p_goals), coalesce(p_devices, '{}'), coalesce(p_card, false)) returning id into v;
  return v;
end $$;

revoke all on function seed_chemo_protocols(uuid), prescribe_cycle(uuid, uuid, int, date, numeric, numeric, int, numeric, int, text), cycle_step(uuid, text), record_mh_assessment(uuid, text, int[], text),
  save_mh_followup(uuid, text, text, date, text), record_barthel(uuid, jsonb, text), add_cancer_case(uuid, text, text, text, text, date, text, text), add_tumor_board(uuid, date, text, text, text[]),
  add_rehab_plan(uuid, text, text, text, text[], boolean) from public, anon;
grant execute on function seed_chemo_protocols(uuid), prescribe_cycle(uuid, uuid, int, date, numeric, numeric, int, numeric, int, text), cycle_step(uuid, text), record_mh_assessment(uuid, text, int[], text),
  save_mh_followup(uuid, text, text, date, text), record_barthel(uuid, jsonb, text), add_cancer_case(uuid, text, text, text, text, date, text, text), add_tumor_board(uuid, date, text, text, text[]),
  add_rehab_plan(uuid, text, text, text, text[], boolean) to authenticated, service_role;

create or replace function set_cancer_status(p_case uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  update cancer_cases set status = p_status where id = p_case and clinic_id = current_clinic_id();
  if not found then raise exception 'Dossier introuvable'; end if;
end $$;
revoke all on function set_cancer_status(uuid, text) from public, anon;
grant execute on function set_cancer_status(uuid, text) to authenticated, service_role;

select seed_chemo_protocols(id) from clinics;
