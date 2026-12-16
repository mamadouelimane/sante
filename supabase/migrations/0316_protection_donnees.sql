-- Protection des données : cycle de vie du dossier patient (archivage des dossiers inactifs, réactivation automatique,
-- terme de conservation), copies de sauvegarde (règle 3-2-1) et surveillance de leur fraîcheur, revue périodique des
-- habilitations, registre des clés de chiffrement (jamais leur valeur), tableau de bord d'ensemble.
-- Aucune durée réglementaire n'est imposée : tous les délais sont vides par défaut et fixés par l'établissement.
-- Aucune donnée n'est jamais effacée automatiquement : le terme de conservation ouvre une décision humaine.

create table if not exists data_protection_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  inactive_years int check (inactive_years is null or inactive_years between 1 and 50),
  record_retention_years int check (record_retention_years is null or record_retention_years between 1 and 100),
  backup_max_age_hours int check (backup_max_age_hours is null or backup_max_age_hours between 1 and 720),
  account_inactive_days int check (account_inactive_days is null or account_inactive_days between 7 and 730),
  review_months int check (review_months is null or review_months between 1 and 24),
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);

-- ================================================================ cycle de vie du dossier patient
create table if not exists patient_record_archives (
  patient_id uuid primary key references patients(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  status text not null default 'archive' check (status in ('archive', 'reactive')),
  reason text not null check (reason in ('inactivite', 'deces', 'manuel')),
  last_activity date,
  archived_at timestamptz not null default now(),
  archived_by uuid references profiles(id) on delete set null,
  retention_until date,
  legal_hold boolean not null default false,
  hold_reason text,
  reactivated_at timestamptz,
  reactivated_by uuid references profiles(id) on delete set null,
  note text
);
create index if not exists patient_record_archives_clinic on patient_record_archives (clinic_id, status, retention_until);

create table if not exists patient_record_events (
  id bigserial primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  action text not null check (action in ('archive', 'reactive', 'prolonge', 'gel', 'degel', 'export')),
  note text,
  by uuid references profiles(id) on delete set null default auth.uid(),
  at timestamptz not null default now()
);
create index if not exists patient_record_events_patient on patient_record_events (patient_id, at desc);

create or replace function patient_last_activity(p uuid) returns date language sql stable security definer set search_path = public as $$
  select greatest(
    (select created_at::date from patients where id = p),
    (select max(visit_date) from opd_visits where patient_id = p),
    (select max(coalesce(discharged_at, admitted_at))::date from admissions where patient_id = p),
    (select max(arrived_at)::date from er_visits where patient_id = p),
    (select max(start_at)::date from appointments where patient_id = p and status in ('vu', 'arrive')),
    (select max(created_at)::date from lab_orders where patient_id = p),
    (select max(created_at)::date from imaging_orders where patient_id = p),
    (select max(created_at)::date from invoices where patient_id = p)
  );
$$;
revoke execute on function patient_last_activity(uuid) from public, anon;

-- archivage des dossiers inactifs (tâche du matin, ou bouton) ; le terme de conservation part de la dernière activité
create or replace function archive_inactive_records(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare s record; r record; n int := 0; la date;
begin
  if auth.uid() is not null and not has_role('admin', 'archives') then raise exception 'Réservé aux archives et à l''administrateur'; end if;
  for s in select * from data_protection_settings where inactive_years is not null
           and (p_clinic is null or clinic_id = p_clinic) and (auth.uid() is null or clinic_id = (select current_clinic_id())) loop
    for r in select p.id, p.deceased_at from patients p
             where p.clinic_id = s.clinic_id and p.created_at < now() - make_interval(years => s.inactive_years)
               and not exists (select 1 from patient_record_archives a where a.patient_id = p.id and a.status = 'archive')
               and not exists (select 1 from admissions ad where ad.patient_id = p.id and ad.status = 'en_cours')
             limit 5000 loop
      la := patient_last_activity(r.id);
      if la is null or la >= current_date - make_interval(years => s.inactive_years) then continue; end if;
      insert into patient_record_archives(patient_id, clinic_id, status, reason, last_activity, archived_at, archived_by, retention_until, reactivated_at, reactivated_by)
        values (r.id, s.clinic_id, 'archive', case when r.deceased_at is not null then 'deces' else 'inactivite' end, la, now(), auth.uid(),
                case when s.record_retention_years is not null then la + make_interval(years => s.record_retention_years) end, null, null)
        on conflict (patient_id) do update set status = 'archive', reason = excluded.reason, last_activity = excluded.last_activity, archived_at = now(),
          archived_by = auth.uid(), retention_until = coalesce(patient_record_archives.retention_until, excluded.retention_until), reactivated_at = null, reactivated_by = null;
      insert into patient_record_events(clinic_id, patient_id, action, note, by) values (s.clinic_id, r.id, 'archive', 'Dossier inactif depuis le ' || to_char(la, 'DD/MM/YYYY'), auth.uid());
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function archive_inactive_records(uuid) from public, anon;
grant execute on function archive_inactive_records(uuid) to authenticated, service_role;

create or replace function patient_record_action(p_patient uuid, p_action text, p_note text, p_years int default null) returns void
language plpgsql security definer set search_path = public as $$
declare a patient_record_archives; s data_protection_settings; la date;
begin
  if not has_role('admin', 'archives') then raise exception 'Réservé aux archives et à l''administrateur'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = (select current_clinic_id())) then raise exception 'Patient introuvable'; end if;
  select * into a from patient_record_archives where patient_id = p_patient;
  select * into s from data_protection_settings where clinic_id = (select current_clinic_id());
  if p_action = 'archive' then
    if exists (select 1 from admissions where patient_id = p_patient and status = 'en_cours') then raise exception 'Patient hospitalisé : dossier actif'; end if;
    la := patient_last_activity(p_patient);
    insert into patient_record_archives(patient_id, clinic_id, status, reason, last_activity, archived_by, retention_until, note)
      values (p_patient, (select current_clinic_id()), 'archive', 'manuel', la, auth.uid(), case when s.record_retention_years is not null then la + make_interval(years => s.record_retention_years) end, p_note)
      on conflict (patient_id) do update set status = 'archive', reason = 'manuel', archived_at = now(), archived_by = auth.uid(), reactivated_at = null, reactivated_by = null, note = p_note;
  elsif a.patient_id is null then raise exception 'Dossier non archivé';
  elsif p_action = 'reactive' then
    update patient_record_archives set status = 'reactive', reactivated_at = now(), reactivated_by = auth.uid() where patient_id = p_patient;
  elsif p_action = 'prolonge' then
    if coalesce(p_years, 0) not between 1 and 50 then raise exception 'Prolongation : de 1 à 50 ans'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'Motif de la prolongation obligatoire'; end if;
    update patient_record_archives set retention_until = greatest(coalesce(retention_until, current_date), current_date) + make_interval(years => p_years) where patient_id = p_patient;
  elsif p_action = 'gel' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Motif du gel obligatoire (contentieux, enquête…)'; end if;
    update patient_record_archives set legal_hold = true, hold_reason = p_note where patient_id = p_patient;
  elsif p_action = 'degel' then
    update patient_record_archives set legal_hold = false, hold_reason = null where patient_id = p_patient;
  else raise exception 'Action inconnue'; end if;
  insert into patient_record_events(clinic_id, patient_id, action, note) values ((select current_clinic_id()), p_patient, p_action, nullif(trim(p_note), ''));
end $$;
revoke execute on function patient_record_action(uuid, text, text, int) from public, anon;
grant execute on function patient_record_action(uuid, text, text, int) to authenticated;

-- le retour du patient réactive son dossier, sans aucune démarche
create or replace function patient_record_wakeup() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update patient_record_archives set status = 'reactive', reactivated_at = now(), reactivated_by = auth.uid()
    where patient_id = new.patient_id and status = 'archive';
  if found then
    insert into patient_record_events(clinic_id, patient_id, action, note, by) values (new.clinic_id, new.patient_id, 'reactive', 'Retour du patient (' || tg_table_name || ')', auth.uid());
  end if;
  return new;
end $$;
revoke execute on function patient_record_wakeup() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['opd_visits', 'admissions', 'er_visits', 'appointments'] loop
    execute format('drop trigger if exists patient_record_wakeup on %I', t);
    execute format('create trigger patient_record_wakeup after insert on %I for each row execute function patient_record_wakeup()', t);
  end loop;
end $$;

-- copie complète du dossier d'un patient (droit d'accès, copie du dossier, transfert) : toutes les tables qui le
-- concernent, en JSON ; réservée aux archives et à l'administrateur, tracée dans le journal des accès et le cycle de vie
create or replace function patient_record_export(p_patient uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t record; rows jsonb; out jsonb := '{}'; c uuid := (select current_clinic_id());
begin
  if not has_role('admin', 'archives') then raise exception 'Réservé aux archives et à l''administrateur'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = c) then raise exception 'Patient introuvable'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Motif de l''export obligatoire (demande du patient, transfert…)'; end if;
  out := jsonb_build_object('patient', (select to_jsonb(p) from patients p where p.id = p_patient));
  for t in select c1.table_name from information_schema.columns c1
           join information_schema.tables tb on tb.table_schema = c1.table_schema and tb.table_name = c1.table_name and tb.table_type = 'BASE TABLE'
           join information_schema.columns c2 on c2.table_schema = c1.table_schema and c2.table_name = c1.table_name and c2.column_name = 'clinic_id'
           where c1.table_schema = 'public' and c1.column_name = 'patient_id' and c1.table_name not in ('patient_record_events') order by 1 loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from %I x where x.patient_id = $1 and x.clinic_id = $2', t.table_name) into rows using p_patient, c;
    if jsonb_array_length(rows) > 0 then out := out || jsonb_build_object(t.table_name, rows); end if;
  end loop;
  insert into patient_record_events(clinic_id, patient_id, action, note) values (c, p_patient, 'export', trim(p_reason));
  return jsonb_build_object('format', 'gravity-sante/dossier-patient', 'version', 1, 'exported_at', now(), 'reason', trim(p_reason), 'data', out);
end $$;
revoke execute on function patient_record_export(uuid, text) from public, anon;
grant execute on function patient_record_export(uuid, text) to authenticated;

-- ================================================================ sauvegardes : copies et règle 3-2-1
create table if not exists backup_copies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  backup_sha256 text not null check (backup_sha256 ~ '^[0-9a-f]{64}$'),
  backup_date date not null,
  medium text not null check (medium in ('serveur', 'disque_externe', 'nas', 'nuage', 'bande', 'cle_usb', 'autre')),
  location text not null check (length(trim(location)) >= 2),
  offsite boolean not null default false,
  offline boolean not null default false,
  verified boolean not null default false,
  verified_at timestamptz,
  note text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists backup_copies_sha on backup_copies (clinic_id, backup_sha256);

-- état des sauvegardes : dernière sauvegarde (manuelle ou automatique), ses copies, dernier test de restauration
create or replace function backup_status() returns jsonb language sql stable security definer set search_path = public as $$
  with c as (select (select current_clinic_id()) id),
  last as (
    select * from (
      select sha256, coalesce(backup_created_at, created_at) at from backup_runs, c where clinic_id = c.id and kind = 'sauvegarde' and ok and sha256 is not null
      union all select sha256, created_at from backup_archives, c where clinic_id = c.id and sha256 is not null
    ) z order by at desc limit 1
  ),
  cp as (select b.* from backup_copies b, last, c where b.clinic_id = c.id and b.backup_sha256 = last.sha256)
  select jsonb_build_object(
    'last_at', (select at from last), 'sha256', (select sha256 from last),
    'age_hours', (select round(extract(epoch from now() - at) / 3600) from last),
    'copies', (select count(*) from cp), 'media', (select count(distinct medium) from cp),
    'offsite', (select count(*) from cp where offsite), 'offline', (select count(*) from cp where offline), 'verified', (select count(*) from cp where verified),
    'last_test', (select max(created_at) from backup_runs, c where clinic_id = c.id and kind = 'test_restauration' and ok),
    'max_age_hours', (select backup_max_age_hours from data_protection_settings, c where clinic_id = c.id)
  ) where has_role('admin', 'direction', 'archives');
$$;
revoke execute on function backup_status() from public, anon;
grant execute on function backup_status() to authenticated;

-- surveillance quotidienne : sauvegarde trop ancienne → alerte critique (une par jour)
create or replace function backup_watch() returns integer language plpgsql security definer set search_path = public as $$
declare s record; last timestamptz; n int := 0;
begin
  for s in select * from data_protection_settings where backup_max_age_hours is not null loop
    select max(at) into last from (
      select coalesce(backup_created_at, created_at) at from backup_runs where clinic_id = s.clinic_id and kind = 'sauvegarde' and ok
      union all select created_at from backup_archives where clinic_id = s.clinic_id) z;
    if (last is null or last < now() - make_interval(hours => s.backup_max_age_hours))
       and not exists (select 1 from notifications where clinic_id = s.clinic_id and title = 'Sauvegarde en retard' and created_at > now() - interval '20 hours') then
      perform notify_staff(s.clinic_id, array['admin']::staff_role[], 'critical', 'Sauvegarde en retard',
        case when last is null then 'Aucune sauvegarde enregistrée.' else 'Dernière sauvegarde le ' || to_char(last at time zone 'Africa/Dakar', 'DD/MM/YYYY à HH24:MI') || '.' end
        || ' Lancez une sauvegarde et mettez-en une copie hors site.', '/protection-donnees', null, null);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function backup_watch() from public, anon, authenticated;
grant execute on function backup_watch() to service_role;

-- ================================================================ revue des habilitations
create table if not exists access_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  opened_at timestamptz not null default now(),
  opened_by uuid references profiles(id) on delete set null default auth.uid(),
  closed_at timestamptz,
  closed_by uuid references profiles(id) on delete set null,
  note text
);
create unique index if not exists access_reviews_open on access_reviews (clinic_id) where closed_at is null;
create table if not exists access_review_items (
  review_id uuid not null references access_reviews(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  role text not null,
  department text,
  last_sign_in timestamptz,
  mfa boolean not null default false,
  flags text[] not null default '{}',
  decision text check (decision is null or decision in ('maintenu', 'a_modifier', 'desactive')),
  note text,
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  primary key (review_id, profile_id)
);

create or replace function open_access_review() returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; c uuid := (select current_clinic_id()); s data_protection_settings; mr text[];
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if exists (select 1 from access_reviews where clinic_id = c and closed_at is null) then raise exception 'Une revue est déjà en cours'; end if;
  select * into s from data_protection_settings where clinic_id = c;
  select coalesce(mfa_roles::text[], '{}') into mr from clinics where id = c;
  insert into access_reviews(clinic_id) values (c) returning id into v;
  insert into access_review_items(review_id, profile_id, clinic_id, role, department, last_sign_in, mfa, flags)
  select v, p.id, c, p.role::text, d.name, u.last_sign_in_at, coalesce(f.ok, false),
    array_remove(array[
      case when u.last_sign_in_at is null then 'jamais_connecte' end,
      case when s.account_inactive_days is not null and u.last_sign_in_at < now() - make_interval(days => s.account_inactive_days) then 'inactif' end,
      case when (p.role::text in ('admin', 'direction') or p.role::text = any(mr)) and not coalesce(f.ok, false) then 'sans_double_auth' end,
      case when p.role::text = 'admin' then 'privilegie' end,
      case when p.license_until is not null and p.license_until < current_date then 'autorisation_expiree' end
    ], null)
  from profiles p
  left join auth.users u on u.id = p.id
  left join departments d on d.id = p.department_id
  left join lateral (select true ok from auth.mfa_factors m where m.user_id = p.id and m.status::text = 'verified' limit 1) f on true
  where p.clinic_id = c and p.active;
  return v;
end $$;
revoke execute on function open_access_review() from public, anon;
grant execute on function open_access_review() to authenticated;

create or replace function decide_access_review(p_review uuid, p_profile uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r access_reviews;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select * into r from access_reviews where id = p_review and clinic_id = (select current_clinic_id());
  if r.id is null or r.closed_at is not null then raise exception 'Revue introuvable ou close'; end if;
  if p_decision not in ('maintenu', 'a_modifier', 'desactive') then raise exception 'Décision inconnue'; end if;
  if p_decision = 'desactive' and p_profile = auth.uid() then raise exception 'Vous ne pouvez pas désactiver votre propre compte'; end if;
  if p_decision <> 'maintenu' and coalesce(trim(p_note), '') = '' then raise exception 'Précisez le motif'; end if;
  update access_review_items set decision = p_decision, note = nullif(trim(p_note), ''), decided_by = auth.uid(), decided_at = now() where review_id = p_review and profile_id = p_profile;
  if not found then raise exception 'Compte absent de la revue'; end if;
  update profiles set access_reviewed_at = now(), active = case when p_decision = 'desactive' then false else active end,
    suspended_reason = case when p_decision = 'desactive' then 'Revue des habilitations : ' || trim(p_note) else suspended_reason end,
    suspended_at = case when p_decision = 'desactive' then now() else suspended_at end
  where id = p_profile and clinic_id = r.clinic_id;
end $$;
revoke execute on function decide_access_review(uuid, uuid, text, text) from public, anon;
grant execute on function decide_access_review(uuid, uuid, text, text) to authenticated;

create or replace function close_access_review(p_review uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if exists (select 1 from access_review_items where review_id = p_review and decision is null) then raise exception 'Des comptes restent à examiner'; end if;
  update access_reviews set closed_at = now(), closed_by = auth.uid(), note = nullif(trim(p_note), '') where id = p_review and clinic_id = (select current_clinic_id()) and closed_at is null;
  if not found then raise exception 'Revue introuvable ou déjà close'; end if;
end $$;
revoke execute on function close_access_review(uuid, text) from public, anon;
grant execute on function close_access_review(uuid, text) to authenticated;

-- ================================================================ registre des clés (jamais leur valeur)
create table if not exists security_keys (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 3),
  purpose text not null,
  location text not null,
  custodians text not null,
  created_on date,
  rotated_on date,
  rotation_months int check (rotation_months is null or rotation_months between 1 and 120),
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- garde-fou : une valeur ressemblant à une clé ou à un mot de passe est refusée
  constraint security_keys_no_secret check (location !~ '[A-Za-z0-9+/=_-]{32,}' and custodians !~ '[A-Za-z0-9+/=_-]{32,}' and purpose !~ '[A-Za-z0-9+/=_-]{32,}')
);

-- ================================================================ droits
do $$ declare t text; begin
  foreach t in array array['data_protection_settings', 'patient_record_archives', 'patient_record_events', 'backup_copies', 'access_reviews', 'access_review_items', 'security_keys'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
create policy data_protection_settings_select on data_protection_settings for select using (clinic_id = (select current_clinic_id()));
create policy data_protection_settings_write on data_protection_settings for all using (clinic_id = (select current_clinic_id()) and has_role('admin')) with check (clinic_id = (select current_clinic_id()) and has_role('admin'));
grant insert, update on data_protection_settings to authenticated;
create policy patient_record_archives_select on patient_record_archives for select using (clinic_id = (select current_clinic_id()));
create policy patient_record_events_select on patient_record_events for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'archives', 'direction'));
create policy backup_copies_select on backup_copies for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction', 'archives'));
create policy backup_copies_write on backup_copies for all using (clinic_id = (select current_clinic_id()) and has_role('admin')) with check (clinic_id = (select current_clinic_id()) and has_role('admin'));
grant insert, update on backup_copies to authenticated;
create policy access_reviews_select on access_reviews for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
create policy access_review_items_select on access_review_items for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
create policy security_keys_select on security_keys for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
create policy security_keys_write on security_keys for all using (clinic_id = (select current_clinic_id()) and has_role('admin')) with check (clinic_id = (select current_clinic_id()) and has_role('admin'));
grant insert, update on security_keys to authenticated;

-- ================================================================ démonstration
create or replace function seed_demo_data_protection(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; sha text;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from data_protection_settings where clinic_id = p_clinic) then return 0; end if;
  -- valeurs de démonstration indicatives : à fixer par l'établissement
  insert into data_protection_settings(clinic_id, inactive_years, record_retention_years, backup_max_age_hours, account_inactive_days, review_months)
    values (p_clinic, 3, 20, 26, 90, 6);
  insert into security_keys(clinic_id, name, purpose, location, custodians, created_on, rotated_on, rotation_months) values
    (p_clinic, 'Clé de chiffrement des sauvegardes', 'Chiffre chaque sauvegarde (AES-256)', 'Coffre-fort de la direction, enveloppe scellée n° 1 ; copie au coffre de la banque', 'Directeur général et responsable informatique', current_date - 200, current_date - 200, 12),
    (p_clinic, 'Clé des secrets de l''application', 'Protège les clés des services connectés', 'Variables d''environnement de l''hébergeur ; copie papier au coffre', 'Responsable informatique', current_date - 400, current_date - 400, 12);
  select sha256 into sha from (select sha256, created_at from backup_archives where clinic_id = p_clinic union all select sha256, created_at from backup_runs where clinic_id = p_clinic and kind = 'sauvegarde' and ok) z
    where sha256 is not null order by created_at desc limit 1;
  if sha is not null then
    insert into backup_copies(clinic_id, backup_sha256, backup_date, medium, location, offsite, offline, verified, verified_at) values
      (p_clinic, sha, current_date, 'serveur', 'Serveur de l''hôpital', false, false, true, now()),
      (p_clinic, sha, current_date, 'disque_externe', 'Disque chiffré au coffre de la direction', false, true, true, now());
    n := n + 2;
  end if;
  -- dossiers des patients décédés : archivés, conservés vingt ans après la dernière activité
  for r in select id from patients where clinic_id = p_clinic and deceased_at is not null limit 30 loop
    insert into patient_record_archives(patient_id, clinic_id, status, reason, last_activity, retention_until)
      select r.id, p_clinic, 'archive', 'deces', la, la + interval '20 years' from (select patient_last_activity(r.id) la) z on conflict do nothing;
    insert into patient_record_events(clinic_id, patient_id, action, note) values (p_clinic, r.id, 'archive', 'Patient décédé');
    n := n + 1;
  end loop;
  return n + 3;
end $$;
revoke execute on function seed_demo_data_protection(uuid) from public, anon, authenticated;
grant execute on function seed_demo_data_protection(uuid) to service_role;
select seed_demo_data_protection(id) from clinics where is_demo;
