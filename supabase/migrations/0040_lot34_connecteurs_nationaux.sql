-- Lot 34 : connecteurs nationaux — vérification des droits CSU en ligne et raccordement
-- au registre national des patients (identifiant unique du dossier patient partagé, DPP).
-- Chaque connecteur a trois modes : désactivé, simulation (aucune donnée ne sort), API réelle.
-- Toutes les vérifications et tous les échanges sont tracés.

-- ---------------------------------------------------------------- configuration des connecteurs
create table if not exists national_connectors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('csu', 'registre_patients')),
  mode text not null default 'simulation' check (mode in ('desactive', 'simulation', 'api')),
  endpoint text check (endpoint is null or endpoint ~ '^https://'),
  timeout_ms integer not null default 8000 check (timeout_ms between 1000 and 30000),
  last_test_at timestamptz,
  last_test_ok boolean,
  last_test_detail text,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, kind)
);
alter table national_connectors enable row level security;
drop policy if exists national_connectors_select on national_connectors;
drop policy if exists national_connectors_insert on national_connectors;
drop policy if exists national_connectors_update on national_connectors;
create policy national_connectors_select on national_connectors for select using (clinic_id = current_clinic_id());
create policy national_connectors_insert on national_connectors for insert with check (clinic_id = current_clinic_id() and has_role('admin'));
create policy national_connectors_update on national_connectors for update using (clinic_id = current_clinic_id() and has_role('admin')) with check (clinic_id = current_clinic_id());
grant select, insert, update on national_connectors to authenticated;
revoke all on national_connectors from anon;
grant all on national_connectors to service_role;
drop trigger if exists national_connectors_audit on national_connectors;
create trigger national_connectors_audit after insert or update or delete on national_connectors for each row execute function trg_audit();

-- un connecteur en mode API doit avoir une adresse
create or replace function national_connectors_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.mode = 'api' and new.endpoint is null then raise exception 'Adresse du service obligatoire en mode API'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists national_connectors_check_trg on national_connectors;
create trigger national_connectors_check_trg before insert or update on national_connectors for each row execute function national_connectors_check();

-- ---------------------------------------------------------------- vérifications des droits
create table if not exists coverage_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  payer_id uuid references payers(id) on delete set null,
  member_number text,
  nin text,
  mode text not null check (mode in ('simulation', 'api', 'manuel')),
  result text not null check (result in ('ouverts', 'fermes', 'inconnu', 'erreur')),
  rate integer check (rate between 0 and 100),
  rights_until date,
  regime text,
  beneficiary text,
  reference text,
  error text,
  response_ms integer,
  applied boolean not null default false,
  checked_by uuid references profiles(id) on delete set null default auth.uid(),
  checked_at timestamptz not null default now()
);
create index if not exists coverage_checks_patient on coverage_checks(patient_id, checked_at desc);
create index if not exists coverage_checks_clinic on coverage_checks(clinic_id, checked_at desc);
alter table coverage_checks enable row level security;
drop policy if exists coverage_checks_select on coverage_checks;
create policy coverage_checks_select on coverage_checks for select using (
  clinic_id = current_clinic_id() and has_role('admin','accueil','caisse','direction','comptable','medecin','infirmier')
  and exists (select 1 from patients p where p.id = patient_id));
grant select on coverage_checks to authenticated;
revoke all on coverage_checks from anon;
grant all on coverage_checks to service_role;

-- l'écriture passe par cette fonction : la vérification est tracée et, si les droits sont
-- ouverts (ou fermés), la couverture du dossier est mise à jour dans la même transaction.
create or replace function record_coverage_check(
  p_patient uuid, p_payer uuid, p_member text, p_nin text, p_mode text, p_result text,
  p_rate integer, p_until date, p_regime text, p_beneficiary text, p_reference text,
  p_error text, p_ms integer, p_apply boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_clinic uuid := current_clinic_id(); v_applied boolean := false;
begin
  if not has_role('admin','accueil','caisse','medecin','infirmier') then raise exception 'Droits insuffisants pour vérifier la couverture'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = v_clinic) then raise exception 'Patient introuvable'; end if;
  if p_payer is not null and not exists (select 1 from payers where id = p_payer and clinic_id = v_clinic) then raise exception 'Organisme introuvable'; end if;
  if p_mode = 'manuel' and (p_reference is null or length(trim(p_reference)) < 3) then
    raise exception 'Une saisie manuelle exige la référence de l''attestation présentée';
  end if;
  if p_result = 'ouverts' and p_apply then
    if p_payer is null then raise exception 'Organisme payeur obligatoire'; end if;
    if p_until is not null and p_until < current_date then raise exception 'La date de fin de droits est passée'; end if;
    update patients set payer_id = p_payer, coverage_rate = coalesce(p_rate, coverage_rate),
      member_number = coalesce(nullif(trim(p_member), ''), member_number), rights_until = p_until, updated_at = now()
      where id = p_patient;
    v_applied := true;
  elsif p_result = 'fermes' and p_apply then
    update patients set rights_until = least(coalesce(rights_until, current_date - 1), current_date - 1), updated_at = now()
      where id = p_patient and payer_id is not distinct from p_payer;
    v_applied := found;
  end if;
  insert into coverage_checks(clinic_id, patient_id, payer_id, member_number, nin, mode, result, rate, rights_until, regime, beneficiary, reference, error, response_ms, applied)
    values (v_clinic, p_patient, p_payer, nullif(trim(p_member), ''), nullif(trim(p_nin), ''), p_mode, p_result, p_rate, p_until, p_regime, p_beneficiary, nullif(trim(p_reference), ''), p_error, p_ms, v_applied)
    returning id into v_id;
  insert into audit_log(clinic_id, user_id, action, table_name, row_id)
    values (v_clinic, auth.uid(), 'insert', 'coverage_checks', v_id::text);
  return v_id;
end $$;
revoke execute on function record_coverage_check(uuid, uuid, text, text, text, text, integer, date, text, text, text, text, integer, boolean) from public, anon;
grant execute on function record_coverage_check(uuid, uuid, text, text, text, text, integer, date, text, text, text, text, integer, boolean) to authenticated;

-- ---------------------------------------------------------------- registre national des patients
alter table patients add column if not exists national_id text;
alter table patients add column if not exists national_linked_at timestamptz;
create unique index if not exists patients_national_id on patients(clinic_id, national_id) where national_id is not null;

create table if not exists registry_exchanges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  action text not null check (action in ('recherche', 'publication', 'rattachement', 'detachement')),
  mode text not null check (mode in ('simulation', 'api', 'manuel')),
  status text not null check (status in ('ok', 'introuvable', 'plusieurs', 'conflit', 'erreur')),
  national_id text,
  detail jsonb,
  error text,
  response_ms integer,
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  done_at timestamptz not null default now()
);
create index if not exists registry_exchanges_patient on registry_exchanges(patient_id, done_at desc);
create index if not exists registry_exchanges_clinic on registry_exchanges(clinic_id, done_at desc);
alter table registry_exchanges enable row level security;
drop policy if exists registry_exchanges_select on registry_exchanges;
create policy registry_exchanges_select on registry_exchanges for select using (
  clinic_id = current_clinic_id() and has_role('admin','accueil','direction','medecin','infirmier')
  and exists (select 1 from patients p where p.id = patient_id));
grant select on registry_exchanges to authenticated;
revoke all on registry_exchanges from anon;
grant all on registry_exchanges to service_role;

create or replace function log_registry_exchange(p_patient uuid, p_action text, p_mode text, p_status text, p_national_id text, p_detail jsonb, p_error text, p_ms integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not has_role('admin','accueil','medecin','infirmier') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if not (p_action in ('recherche', 'publication') or (p_action = 'rattachement' and p_status = 'conflit')) then
    raise exception 'Action non journalisable ici';
  end if;
  insert into registry_exchanges(clinic_id, patient_id, action, mode, status, national_id, detail, error, response_ms)
    values (current_clinic_id(), p_patient, p_action, p_mode, p_status, p_national_id, p_detail, p_error, p_ms) returning id into v_id;
  return v_id;
end $$;
revoke execute on function log_registry_exchange(uuid, text, text, text, text, jsonb, text, integer) from public, anon;
grant execute on function log_registry_exchange(uuid, text, text, text, text, jsonb, text, integer) to authenticated;

-- rattache (ou détache, p_national_id null) le dossier local à l'identifiant national
create or replace function link_national_id(p_patient uuid, p_national_id text, p_mode text, p_detail jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_other text; v_old text; v_id text := nullif(upper(trim(p_national_id)), '');
begin
  if not has_role('admin','accueil','medecin') then raise exception 'Droits insuffisants pour rattacher un identifiant national'; end if;
  select national_id into v_old from patients where id = p_patient and clinic_id = current_clinic_id();
  if not found then raise exception 'Patient introuvable'; end if;
  if v_id is not null then
    if v_id !~ '^[A-Z0-9-]{6,40}$' then raise exception 'Identifiant national invalide'; end if;
    select file_number into v_other from patients where clinic_id = current_clinic_id() and national_id = v_id and id <> p_patient;
    if v_other is not null then
      -- (le conflit est journalisé par l'application : cette transaction est annulée)
      raise exception 'Cet identifiant national est déjà rattaché au dossier %. Fusionnez les dossiers s''il s''agit du même patient.', v_other;
    end if;
  elsif not has_role('admin') then
    raise exception 'Droits insuffisants : seul l''administrateur détache un identifiant national';
  elsif v_old is null then
    raise exception 'Aucun identifiant national à détacher';
  end if;
  update patients set national_id = v_id, national_linked_at = case when v_id is null then null else now() end, updated_at = now() where id = p_patient;
  insert into registry_exchanges(clinic_id, patient_id, action, mode, status, national_id, detail)
    values (current_clinic_id(), p_patient, case when v_id is null then 'detachement' else 'rattachement' end, p_mode, 'ok', coalesce(v_id, v_old), p_detail);
end $$;
revoke execute on function link_national_id(uuid, text, text, jsonb) from public, anon;
grant execute on function link_national_id(uuid, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------- indicateurs
create or replace function national_link_indicators(p_days integer default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select * from coverage_checks where clinic_id = current_clinic_id() and checked_at >= now() - make_interval(days => p_days)),
  covered as (select p.id, (select max(checked_at) from coverage_checks k where k.patient_id = p.id and k.result in ('ouverts','fermes')) last_check
    from patients p join payers y on y.id = p.payer_id where p.clinic_id = current_clinic_id() and y.kind = 'csu' and p.deceased_at is null),
  inv as (select i.id, i.patient_id, i.issued_at from invoices i join payers y on y.id = i.payer_id
    where i.clinic_id = current_clinic_id() and y.kind = 'csu' and i.status <> 'annulee' and i.issued_at >= now() - make_interval(days => p_days))
  select jsonb_build_object(
    'verifications', (select count(*) from c),
    'ouverts', (select count(*) from c where result = 'ouverts'),
    'fermes', (select count(*) from c where result = 'fermes'),
    'inconnus', (select count(*) from c where result = 'inconnu'),
    'erreurs', (select count(*) from c where result = 'erreur'),
    'manuelles', (select count(*) from c where mode = 'manuel'),
    'delai_median_ms', (select percentile_cont(0.5) within group (order by response_ms) from c where response_ms is not null),
    'patients_csu', (select count(*) from covered),
    'patients_csu_verifies', (select count(*) from covered where last_check >= now() - interval '30 days'),
    'factures_csu', (select count(*) from inv),
    'factures_csu_sans_verification', (select count(*) from inv where not exists (
       select 1 from coverage_checks k where k.patient_id = inv.patient_id and k.result = 'ouverts'
       and k.checked_at between inv.issued_at - interval '30 days' and inv.issued_at + interval '1 day')),
    'patients_rattaches', (select count(*) from patients where clinic_id = current_clinic_id() and national_id is not null),
    'patients_total', (select count(*) from patients where clinic_id = current_clinic_id()),
    'echanges_registre', (select count(*) from registry_exchanges where clinic_id = current_clinic_id() and done_at >= now() - make_interval(days => p_days))
  )
  where has_role('admin','direction','caisse','comptable','accueil');
$$;
revoke execute on function national_link_indicators(integer) from public, anon;
grant execute on function national_link_indicators(integer) to authenticated;
