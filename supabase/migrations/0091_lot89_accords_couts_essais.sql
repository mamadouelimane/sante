-- Lot 89 : accord préalable des organismes payeurs, coût réel par séjour (comptabilité analytique), essais cliniques.

-- ================================================== accord préalable
alter table billable_acts add column if not exists requires_prior_auth boolean not null default false;
alter table payers add column if not exists prior_auth_threshold bigint;   -- au-delà de ce montant estimé, un accord préalable est exigé

create table if not exists prior_auth_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  payer_id uuid not null references payers(id) on delete restrict,
  act_id uuid references billable_acts(id) on delete set null,
  description text not null check (length(trim(description)) >= 5),
  icd_code text,
  justification text not null check (length(trim(justification)) >= 10),
  estimated_amount bigint not null check (estimated_amount > 0),
  status text not null default 'envoyee' check (status in ('envoyee', 'en_etude', 'accordee', 'refusee', 'expiree', 'annulee')),
  mode text not null default 'simulation' check (mode in ('simulation', 'api', 'manuel')),
  reference text,
  approved_amount bigint,
  valid_until date,
  decision_reason text,
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (clinic_id, number)
);
create index if not exists prior_auth_patient on prior_auth_requests(patient_id, status);

-- Enregistre la demande et la réponse de l'organisme (simulation, service SEN-CSU ou saisie de la réponse papier).
create or replace function record_prior_auth(p_patient uuid, p_payer uuid, p_act uuid, p_description text, p_icd text, p_justification text, p_amount bigint,
  p_mode text, p_status text, p_reference text, p_approved bigint, p_valid date, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'caisse', 'accueil') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if not exists (select 1 from payers where id = p_payer and clinic_id = current_clinic_id()) then raise exception 'Organisme introuvable'; end if;
  insert into prior_auth_requests(clinic_id, number, patient_id, payer_id, act_id, description, icd_code, justification, estimated_amount, mode, status, reference, approved_amount, valid_until, decision_reason, decided_at)
  values (current_clinic_id(), 'AP-' || lpad(next_counter(current_clinic_id(), 'accord')::text, 5, '0'), p_patient, p_payer, p_act, trim(p_description), nullif(upper(trim(p_icd)), ''),
          trim(p_justification), p_amount, p_mode, p_status, p_reference, p_approved, p_valid, nullif(trim(p_reason), ''), case when p_status in ('accordee', 'refusee') then now() end)
  returning id into v;
  return v;
end $$;

create or replace function decide_prior_auth(p_id uuid, p_status text, p_reference text, p_approved bigint, p_valid date, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'caisse', 'comptable') then raise exception 'Réservé au service des admissions et à la facturation'; end if;
  if p_status not in ('accordee', 'refusee', 'annulee') then raise exception 'Décision inconnue'; end if;
  if p_status = 'accordee' and (p_approved is null or p_approved <= 0) then raise exception 'Indiquez le montant accordé'; end if;
  if p_status = 'refusee' and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Indiquez le motif du refus'; end if;
  update prior_auth_requests set status = p_status, reference = coalesce(nullif(trim(p_reference), ''), reference), approved_amount = p_approved,
    valid_until = coalesce(p_valid, current_date + 30), decision_reason = nullif(trim(p_reason), ''), decided_at = now(), mode = case when mode = 'simulation' then mode else 'manuel' end
   where id = p_id and clinic_id = current_clinic_id() and status in ('envoyee', 'en_etude');
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;

-- Actes réalisés qui exigeaient un accord préalable valide et n'en avaient pas : contrôle avant facturation.
create or replace function acts_missing_prior_auth() returns table(act_id uuid, performed_at timestamptz, patient_id uuid, label text, amount bigint, payer text)
language sql stable security definer set search_path = public as $$
  select pa.id, pa.performed_at, pa.patient_id, pa.label, (pa.unit_price * pa.quantity)::bigint, py.name
    from performed_acts pa join billable_acts b on b.id = pa.act_id join patients p on p.id = pa.patient_id join payers py on py.id = p.payer_id
   where pa.clinic_id = current_clinic_id() and pa.cancelled_at is null and b.requires_prior_auth
     and not exists (select 1 from prior_auth_requests r where r.patient_id = pa.patient_id and r.payer_id = p.payer_id and r.status = 'accordee'
                       and (r.act_id is null or r.act_id = pa.act_id) and r.decided_at::date <= pa.performed_at::date + 2 and coalesce(r.valid_until, current_date) >= pa.performed_at::date)
   order by pa.performed_at desc
$$;

create or replace function set_prior_auth_rules(p_act uuid, p_required boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à l''administration'; end if;
  update billable_acts set requires_prior_auth = p_required where id = p_act and clinic_id = current_clinic_id();
end $$;

-- ================================================== coût réel par séjour
create table if not exists cost_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  bed_day_cost int not null default 25000 check (bed_day_cost >= 0),        -- hôtellerie, personnel soignant, entretien, par journée
  icu_day_cost int not null default 90000 check (icu_day_cost >= 0),
  theatre_minute_cost int not null default 1500 check (theatre_minute_cost >= 0),
  lab_cost_pct int not null default 45 check (lab_cost_pct between 0 and 200),  -- coût de revient des examens, en % du tarif
  act_cost_pct int not null default 55 check (act_cost_pct between 0 and 200),
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create or replace function set_cost_settings(p_bed int, p_icu int, p_theatre int, p_lab int, p_act int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'comptable', 'direction') then raise exception 'Réservé à la direction financière'; end if;
  insert into cost_settings(clinic_id, bed_day_cost, icu_day_cost, theatre_minute_cost, lab_cost_pct, act_cost_pct, updated_by, updated_at)
  values (current_clinic_id(), p_bed, p_icu, p_theatre, p_lab, p_act, auth.uid(), now())
  on conflict (clinic_id) do update set bed_day_cost = excluded.bed_day_cost, icu_day_cost = excluded.icu_day_cost, theatre_minute_cost = excluded.theatre_minute_cost,
    lab_cost_pct = excluded.lab_cost_pct, act_cost_pct = excluded.act_cost_pct, updated_by = auth.uid(), updated_at = now();
end $$;

create or replace function stay_costs(p_from date, p_to date) returns table(admission_id uuid, patient_id uuid, ward text, admitted_at timestamptz, discharged_at timestamptz,
  los int, icd text, bed_cost bigint, drug_cost bigint, lab_cost bigint, act_cost bigint, surgery_cost bigint, total_cost bigint, revenue bigint)
language sql stable security definer set search_path = public as $$
  with s as (select * from cost_settings where clinic_id = current_clinic_id()),
  cfg as (select coalesce((select bed_day_cost from s), 25000) bed, coalesce((select icu_day_cost from s), 90000) icu, coalesce((select theatre_minute_cost from s), 1500) theatre,
                 coalesce((select lab_cost_pct from s), 45) lab, coalesce((select act_cost_pct from s), 55) act),
  a as (select ad.*, w.name ward_name, w.kind ward_kind, greatest(1, ceil(extract(epoch from (ad.discharged_at - ad.admitted_at)) / 86400.0))::int los_days
          from admissions ad left join wards w on w.id = ad.ward_id
         where ad.clinic_id = current_clinic_id() and ad.discharged_at is not null and ad.discharged_at::date between p_from and p_to)
  select a.id, a.patient_id, a.ward_name, a.admitted_at, a.discharged_at, a.los_days,
    coalesce((select d.code from diagnoses d where d.admission_id = a.id and d.rank = 'principal' and d.status <> 'errone' limit 1), a.icd_code),
    (a.los_days * case when a.ward_kind in ('reanimation', 'soins_intensifs') then cfg.icu else cfg.bed end)::bigint,
    coalesce((select sum(-m.quantity * coalesce(l.unit_cost, 0)) from stock_moves m join prescription_items pi on pi.id = m.prescription_item_id join prescriptions p on p.id = pi.prescription_id
               left join stock_lots l on l.id = m.lot_id where p.admission_id = a.id and m.kind = 'dispensation'), 0)::bigint,
    coalesce((select sum(i.price) * cfg.lab / 100 from lab_orders o join lab_order_items i on i.order_id = o.id where o.patient_id = a.patient_id and o.status <> 'annulee'
               and o.created_at between a.admitted_at and a.discharged_at), 0)::bigint,
    coalesce((select sum(pa.unit_price * pa.quantity) * cfg.act / 100 from performed_acts pa where pa.admission_id = a.id and pa.cancelled_at is null), 0)::bigint,
    coalesce((select sum(coalesce(extract(epoch from (su.ended_at - su.started_at)) / 60, su.duration_min) * cfg.theatre) from surgeries su where su.admission_id = a.id and su.status = 'terminee'), 0)::bigint,
    0::bigint,
    coalesce((select sum(iv.total) from invoices iv where iv.admission_id = a.id and iv.status <> 'annulee'), 0)::bigint
  from a cross join cfg
$$;

-- ================================================== essais cliniques
create table if not exists clinical_trials (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  acronym text not null,
  title text not null,
  sponsor text,
  registry_id text,                  -- PACTR, ClinicalTrials.gov…
  ethics_approval text not null,     -- numéro d'avis du comité national d'éthique (CNERS)
  investigator_id uuid references profiles(id) on delete set null,
  status text not null default 'ouvert' check (status in ('en_preparation', 'ouvert', 'suspendu', 'clos')),
  target int check (target is null or target > 0),
  criteria jsonb not null default '{}',   -- { age_min, age_max, sex, icd_include: [], icd_exclude: [], exclude_pregnant }
  consent_version text not null default 'v1',
  arms text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (clinic_id, acronym)
);
create table if not exists trial_enrollments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  trial_id uuid not null references clinical_trials(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  status text not null check (status in ('preselectionne', 'inclus', 'non_eligible', 'refus', 'retire', 'termine')),
  consent_on date,
  consent_version text,
  arm text,
  study_code text,
  reason text,
  by_id uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (trial_id, patient_id),
  check (status <> 'inclus' or (consent_on is not null and consent_version is not null))
);

create or replace function save_trial(p_acronym text, p_title text, p_sponsor text, p_registry text, p_ethics text, p_target int, p_criteria jsonb, p_arms text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux investigateurs'; end if;
  if length(trim(coalesce(p_ethics, ''))) < 3 then raise exception 'Un essai ne peut être ouvert sans avis favorable du comité d''éthique (numéro d''avis)'; end if;
  insert into clinical_trials(clinic_id, acronym, title, sponsor, registry_id, ethics_approval, investigator_id, target, criteria, arms)
  values (current_clinic_id(), upper(trim(p_acronym)), trim(p_title), nullif(trim(p_sponsor), ''), nullif(trim(p_registry), ''), trim(p_ethics), auth.uid(), p_target, coalesce(p_criteria, '{}'), coalesce(p_arms, '{}'))
  returning id into v;
  return v;
end $$;

-- Présélection : patients du dossier qui répondent aux critères (âge, sexe, diagnostics), sans grossesse si exclue,
-- et pas déjà examinés pour cet essai. Résultat sans données cliniques au-delà du nécessaire.
create or replace function trial_candidates(p_trial uuid) returns table(patient_id uuid, file_number text, name text, age int, sex text, matched text)
language plpgsql stable security definer set search_path = public as $$
declare t clinical_trials; c jsonb;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux investigateurs'; end if;
  select * into t from clinical_trials where id = p_trial and clinic_id = current_clinic_id();
  if t.id is null then raise exception 'Essai introuvable'; end if;
  c := t.criteria;
  return query
  select p.id, p.file_number, p.first_name || ' ' || p.last_name, extract(year from age(p.birth_date))::int, p.sex,
         (select string_agg(distinct d.code, ', ') from diagnoses d where d.patient_id = p.id and d.status <> 'errone'
            and exists (select 1 from jsonb_array_elements_text(coalesce(c -> 'icd_include', '[]')) x where d.code like x || '%'))
    from patients p
   where p.clinic_id = current_clinic_id() and p.deceased_at is null
     and (c ->> 'age_min' is null or p.birth_date <= current_date - make_interval(years => (c ->> 'age_min')::int))
     and (c ->> 'age_max' is null or p.birth_date > current_date - make_interval(years => (c ->> 'age_max')::int + 1))
     and (c ->> 'sex' is null or p.sex = c ->> 'sex')
     and (jsonb_array_length(coalesce(c -> 'icd_include', '[]')) = 0 or exists (select 1 from diagnoses d where d.patient_id = p.id and d.status <> 'errone'
            and exists (select 1 from jsonb_array_elements_text(c -> 'icd_include') x where d.code like x || '%')))
     and not exists (select 1 from diagnoses d where d.patient_id = p.id and d.status <> 'errone'
            and exists (select 1 from jsonb_array_elements_text(coalesce(c -> 'icd_exclude', '[]')) x where d.code like x || '%'))
     and not (coalesce((c ->> 'exclude_pregnant')::boolean, false) and exists (select 1 from pregnancies g where g.patient_id = p.id and g.status = 'en_cours'))
     and not exists (select 1 from trial_enrollments e where e.trial_id = t.id and e.patient_id = p.id)
   order by p.last_name
   limit 200;
end $$;

create or replace function set_trial_enrollment(p_trial uuid, p_patient uuid, p_status text, p_consent date, p_arm text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t clinical_trials; n int;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux investigateurs'; end if;
  select * into t from clinical_trials where id = p_trial and clinic_id = current_clinic_id();
  if t.id is null then raise exception 'Essai introuvable'; end if;
  if p_status = 'inclus' then
    if t.status <> 'ouvert' then raise exception 'L''essai n''est pas ouvert aux inclusions'; end if;
    if p_consent is null then raise exception 'Inclusion impossible sans consentement éclairé signé (date)'; end if;
    if p_consent > current_date then raise exception 'Date de consentement dans le futur'; end if;
    if array_length(t.arms, 1) > 0 and (p_arm is null or not p_arm = any(t.arms)) then raise exception 'Choisissez le bras de l''essai'; end if;
    select count(*) into n from trial_enrollments where trial_id = t.id and status = 'inclus';
    if t.target is not null and n >= t.target then raise exception 'Objectif d''inclusion atteint (%)', t.target; end if;
  elsif p_status in ('refus', 'non_eligible', 'retire') and length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif obligatoire';
  end if;
  insert into trial_enrollments(clinic_id, trial_id, patient_id, status, consent_on, consent_version, arm, study_code, reason)
  values (t.clinic_id, t.id, p_patient, p_status, p_consent, case when p_status = 'inclus' then t.consent_version end, nullif(p_arm, ''),
          case when p_status = 'inclus' then t.acronym || '-' || lpad(((select count(*) from trial_enrollments where trial_id = t.id and status = 'inclus') + 1)::text, 3, '0') end, nullif(trim(p_reason), ''))
  on conflict (trial_id, patient_id) do update set status = excluded.status, consent_on = coalesce(excluded.consent_on, trial_enrollments.consent_on),
    consent_version = coalesce(excluded.consent_version, trial_enrollments.consent_version), arm = coalesce(excluded.arm, trial_enrollments.arm),
    study_code = coalesce(trial_enrollments.study_code, excluded.study_code), reason = excluded.reason, by_id = auth.uid(), updated_at = now();
end $$;

-- ================================================== droits
do $$ declare t text; r text; begin
  foreach t in array array['prior_auth_requests', 'cost_settings', 'clinical_trials', 'trial_enrollments'] loop
    r := case t when 'prior_auth_requests' then '''admin'', ''medecin'', ''caisse'', ''accueil'', ''comptable'', ''direction'''
                when 'cost_settings' then '''admin'', ''comptable'', ''direction'''
                else '''admin'', ''medecin'', ''direction'', ''qualite''' end;
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(%s))', t || '_select', t, r);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    if t <> 'cost_settings' then execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t); end if;
  end loop;
end $$;

revoke all on function record_prior_auth(uuid, uuid, uuid, text, text, text, bigint, text, text, text, bigint, date, text), decide_prior_auth(uuid, text, text, bigint, date, text),
  acts_missing_prior_auth(), set_prior_auth_rules(uuid, boolean), set_cost_settings(int, int, int, int, int), stay_costs(date, date),
  save_trial(text, text, text, text, text, int, jsonb, text[]), trial_candidates(uuid), set_trial_enrollment(uuid, uuid, text, date, text, text) from public, anon;
grant execute on function record_prior_auth(uuid, uuid, uuid, text, text, text, bigint, text, text, text, bigint, date, text), decide_prior_auth(uuid, text, text, bigint, date, text),
  acts_missing_prior_auth(), set_prior_auth_rules(uuid, boolean), set_cost_settings(int, int, int, int, int), stay_costs(date, date),
  save_trial(text, text, text, text, text, int, jsonb, text[]), trial_candidates(uuid), set_trial_enrollment(uuid, uuid, text, date, text, text) to authenticated, service_role;
