-- Lot 23 : exploitation — supervision, journal des erreurs, platform_incidents et page d'état publique.

-- ---------------------------------------------------------------- opérateurs de la plateforme
-- Personnes chargées de l'exploitation (publication des platform_incidents). Ajout par l'éditeur SQL :
--   insert into platform_operators(user_id) select id from auth.users where email = '...';
create table if not exists platform_operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table platform_operators enable row level security;
revoke all on platform_operators from anon, authenticated;
grant all on platform_operators to service_role;

create or replace function is_platform_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_operators where user_id = auth.uid());
$$;
revoke execute on function is_platform_operator() from public, anon;
grant execute on function is_platform_operator() to authenticated;

-- ---------------------------------------------------------------- mesures de disponibilité
create table if not exists health_samples (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  ok boolean not null,
  db_ms integer not null check (db_ms >= 0),
  source text not null default 'sonde' check (source in ('sonde', 'page', 'cron'))
);
create index if not exists health_samples_at on health_samples(at desc);
alter table health_samples enable row level security;
revoke all on health_samples from anon, authenticated;
grant all on health_samples to service_role;

-- Enregistre une mesure (au plus une par minute, pour qu'une sonde trop bavarde ne gonfle pas la table).
create or replace function record_health(p_ok boolean, p_ms integer, p_source text default 'sonde') returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from health_samples where at > now() - interval '1 minute') then return false; end if;
  insert into health_samples(ok, db_ms, source) values (p_ok, greatest(0, least(p_ms, 600000)), case when p_source in ('sonde','page','cron') then p_source else 'sonde' end);
  delete from health_samples where at < now() - interval '120 days';
  return true;
end $$;
revoke execute on function record_health(boolean, integer, text) from public;
grant execute on function record_health(boolean, integer, text) to anon, authenticated;

-- ---------------------------------------------------------------- platform_incidents publiés sur la page d'état
create table if not exists platform_incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 5 and 140),
  severity text not null default 'mineur' check (severity in ('maintenance', 'mineur', 'majeur', 'critique')),
  components text[] not null default '{}',
  status text not null default 'enquete' check (status in ('prevu', 'enquete', 'identifie', 'surveillance', 'resolu')),
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (resolved_at is null or resolved_at >= started_at)
);
create table if not exists platform_incident_updates (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references platform_incidents(id) on delete cascade,
  status text not null check (status in ('prevu', 'enquete', 'identifie', 'surveillance', 'resolu')),
  message text not null check (length(trim(message)) between 3 and 2000),
  at timestamptz not null default now(),
  author uuid references auth.users(id) on delete set null default auth.uid()
);
create index if not exists incident_updates_incident on platform_incident_updates(incident_id, at);
alter table platform_incidents enable row level security;
alter table platform_incident_updates enable row level security;
drop policy if exists incidents_read on platform_incidents;
drop policy if exists incidents_write on platform_incidents;
drop policy if exists incident_updates_read on platform_incident_updates;
drop policy if exists incident_updates_write on platform_incident_updates;
-- la page d'état est publique : lecture par tous, écriture par les opérateurs
create policy incidents_read on platform_incidents for select using (true);
create policy incidents_write on platform_incidents for all using (is_platform_operator()) with check (is_platform_operator());
create policy incident_updates_read on platform_incident_updates for select using (true);
create policy incident_updates_write on platform_incident_updates for all using (is_platform_operator()) with check (is_platform_operator());
grant select on platform_incidents, platform_incident_updates to anon, authenticated;
grant insert, update, delete on platform_incidents, platform_incident_updates to authenticated;
grant all on platform_incidents, platform_incident_updates to service_role;

-- une mise à jour fait avancer le statut de l'incident ; « résolu » le clôt
create or replace function platform_incident_updates_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update platform_incidents set status = new.status,
    resolved_at = case when new.status = 'resolu' then coalesce(resolved_at, new.at) else null end
  where id = new.incident_id;
  return new;
end $$;
drop trigger if exists platform_incident_updates_after_trg on platform_incident_updates;
create trigger platform_incident_updates_after_trg after insert on platform_incident_updates for each row execute function platform_incident_updates_after();
revoke execute on function platform_incident_updates_after() from public, anon, authenticated;

-- ---------------------------------------------------------------- journal des erreurs de l'application
create table if not exists app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  clinic_id uuid references clinics(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  path text,
  message text not null,
  digest text,
  user_agent text
);
create index if not exists app_errors_clinic_at on app_errors(clinic_id, at desc);
alter table app_errors enable row level security;
drop policy if exists app_errors_read on app_errors;
create policy app_errors_read on app_errors for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction'));
grant select on app_errors to authenticated;
revoke all on app_errors from anon;
grant all on app_errors to service_role;

-- Écriture uniquement par cette fonction : établissement et utilisateur pris de la session, textes tronqués,
-- 30 erreurs par heure et par utilisateur au plus.
create or replace function log_app_error(p_path text, p_message text, p_digest text, p_user_agent text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if (select count(*) from app_errors where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then return; end if;
  insert into app_errors(clinic_id, user_id, path, message, digest, user_agent)
  values (current_clinic_id(), auth.uid(), left(p_path, 300), left(coalesce(nullif(trim(p_message), ''), 'Erreur sans message'), 1000), left(p_digest, 100), left(p_user_agent, 300));
  delete from app_errors where at < now() - interval '90 days';
end $$;
revoke execute on function log_app_error(text, text, text, text) from public, anon;
grant execute on function log_app_error(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- vues de supervision
-- Disponibilité publique sur 90 jours : part des mesures réussies par jour et platform_incidents du jour.
create or replace function platform_status(p_days integer default 90) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'last', (select jsonb_build_object('at', at, 'ok', ok, 'db_ms', db_ms) from health_samples order by at desc limit 1),
    'mesures_24h', (select count(*) from health_samples where at > now() - interval '24 hours'),
    'latence_24h', (select round(percentile_cont(0.5) within group (order by db_ms))::int from health_samples where at > now() - interval '24 hours' and ok),
    'dispo_90j', (select round(100.0 * count(*) filter (where ok) / nullif(count(*), 0), 2) from health_samples where at > now() - make_interval(days => p_days)),
    'jours', (select coalesce(jsonb_agg(jsonb_build_object('jour', d::date, 'mesures', coalesce(s.n, 0), 'ok', coalesce(s.ok, 0),
                 'incident', (select max(case i.severity when 'critique' then 3 when 'majeur' then 2 when 'mineur' then 1 else 0 end) from platform_incidents i
                              where i.severity <> 'maintenance' and i.started_at < d + interval '1 day' and coalesce(i.resolved_at, now()) >= d))
               order by d), '[]')
             from generate_series((current_date - (p_days - 1))::timestamp, current_date::timestamp, interval '1 day') d
             left join (select at::date as jour, count(*) n, count(*) filter (where ok) ok from health_samples group by 1) s on s.jour = d::date)
  );
$$;
revoke execute on function platform_status(integer) from public;
grant execute on function platform_status(integer) to anon, authenticated;

-- Supervision de l'établissement (administrateur, direction) : erreurs, activité, volumes.
create or replace function clinic_supervision() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not has_role('admin', 'direction') then null else jsonb_build_object(
    'erreurs_24h', (select count(*) from app_errors where clinic_id = current_clinic_id() and at > now() - interval '24 hours'),
    'erreurs_7j', (select count(*) from app_errors where clinic_id = current_clinic_id() and at > now() - interval '7 days'),
    'top_erreurs', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
        select path, left(message, 160) as message, count(*) n, max(at) as dernier from app_errors
        where clinic_id = current_clinic_id() and at > now() - interval '7 days' group by 1, 2 order by 3 desc limit 10) x),
    'activite_24h', (select count(*) from audit_log where clinic_id = current_clinic_id() and at > now() - interval '24 hours'),
    'utilisateurs_24h', (select count(distinct user_id) from audit_log where clinic_id = current_clinic_id() and at > now() - interval '24 hours'),
    'activite_par_heure', (select coalesce(jsonb_agg(n order by h), '[]') from (select h, (select count(*) from audit_log a where a.clinic_id = current_clinic_id()
        and a.at > now() - interval '24 hours' and extract(hour from a.at at time zone 'Africa/Dakar') = h) n from generate_series(0, 23) h) x),
    'volumes', jsonb_build_object(
        'patients', (select count(*) from patients where clinic_id = current_clinic_id()),
        'consultations', (select count(*) from opd_visits where clinic_id = current_clinic_id()),
        'factures', (select count(*) from invoices where clinic_id = current_clinic_id()),
        'journal', (select count(*) from audit_log where clinic_id = current_clinic_id())),
    'comptes_actifs', (select count(*) from profiles where clinic_id = current_clinic_id() and active)
  ) end;
$$;
revoke execute on function clinic_supervision() from public, anon;
grant execute on function clinic_supervision() to authenticated;
