-- Gravity Santé — durcissement de sécurité avant l'ouverture des comptes.
-- 1. Le rôle anonyme n'a plus aucun droit sur les tables (les pages publiques passent par le serveur).
-- 2. Plus personne côté client ne peut vider une table (TRUNCATE ignore les règles d'accès).
-- 3. Les fonctions ne sont plus exécutables par défaut par tout le monde ; les fonctions internes
--    (numérotation, catalogues, écritures, confirmation de paiement) sont réservées au serveur.
-- 4. Blocage temporaire d'un compte après des échecs de connexion répétés.
-- Idempotent.

-- ================================================================ tables
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
revoke all on all sequences in schema public from anon;

-- ================================================================ fonctions
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
-- seule fonction utile avant connexion
grant execute on function registration_open() to anon;

-- fonctions internes : appelées par d'autres fonctions de la base ou par le serveur, jamais par un navigateur
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.prorettype = 'trigger'::regtype or p.proname in (
             'next_counter','seed_clinic_reference','seed_drug_catalog','seed_theatres','seed_imaging_catalog','seed_hospital_departments',
             'seed_chart_of_accounts','new_entry','add_line','compute_payslip','refresh_pay_run_totals','recompute_invoice',
             'confirm_payment_request','fail_payment_request','period_closed'))
  loop
    execute format('revoke execute on function %s from authenticated, anon, public', f.sig);
  end loop;
end $$;

-- disponibilité d'un équipement : limitée aux équipements de son établissement
create or replace function equipment_availability(p_equipment uuid, p_from timestamptz, p_to timestamptz)
returns numeric language sql stable security definer set search_path = public as $$
  with seg as (
    select status, greatest(at, p_from) as s,
           least(coalesce(lead(at) over (order by at), now()), p_to) as e
    from equipment_status_log where equipment_id = p_equipment and at < p_to
      and exists (select 1 from equipment q where q.id = p_equipment and q.clinic_id = current_clinic_id())
  ), clipped as (
    select status, s, e from seg where e > s and e > p_from
  )
  select case when extract(epoch from (least(p_to, now()) - p_from)) <= 0 then 100
    else round(100 - 100 * coalesce(sum(extract(epoch from (e - s))) filter (where status in ('en_panne','en_maintenance')), 0)
         / extract(epoch from (least(p_to, now()) - p_from)), 1) end
  from clipped
$$;

-- ================================================================ échecs de connexion
create table if not exists login_failures (
  id bigint generated always as identity primary key,
  email text not null,
  at timestamptz not null default now()
);
create index if not exists login_failures_email_idx on login_failures(email, at);
alter table login_failures enable row level security;   -- aucune règle : accessible au seul serveur
revoke all on login_failures from anon, authenticated;

-- secondes de blocage restantes pour une adresse (5 échecs en 15 minutes bloquent 15 minutes)
create or replace function login_lock_seconds(p_email text) returns integer
language sql stable security definer set search_path = public as $$
  select case when count(*) >= 5 then greatest(0, ceil(extract(epoch from (max(at) + interval '15 minutes' - now())))::integer) else 0 end
  from login_failures where email = lower(trim(p_email)) and at > now() - interval '15 minutes'
$$;
create or replace function login_failed(p_email text) returns void
language sql security definer set search_path = public as $$
  insert into login_failures(email) values (lower(trim(p_email)));
  delete from login_failures where at < now() - interval '1 day';
$$;
create or replace function login_succeeded(p_email text) returns void
language sql security definer set search_path = public as $$
  delete from login_failures where email = lower(trim(p_email));
$$;
revoke execute on function login_lock_seconds(text), login_failed(text), login_succeeded(text) from public, anon, authenticated;
grant execute on function login_lock_seconds(text), login_failed(text), login_succeeded(text) to service_role;

-- déclencheurs ordinaires qui appellent une fonction interne : ils s'exécutent désormais avec les droits du propriétaire
alter function invoices_set_number() security definer set search_path = public;
alter function patients_set_file_number() security definer set search_path = public;
alter function trg_invoice_children() security definer set search_path = public;
alter function trg_invoice_discount() security definer set search_path = public;
