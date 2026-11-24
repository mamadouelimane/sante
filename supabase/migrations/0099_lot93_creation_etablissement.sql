-- Lot 93 : création d'un établissement par un opérateur de la plateforme (ou par l'installateur d'un serveur local).
-- La création par un opérateur n'est pas bloquée par la fermeture des inscriptions publiques.
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if not registration_open() and coalesce(current_setting('gravity.creation_plateforme', true), '') <> '1' then raise exception 'Les inscriptions sont fermées pour le moment'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  perform seed_hospital_departments(v_clinic);
  perform seed_chart_of_accounts(v_clinic);
  insert into payroll_settings(clinic_id) values (v_clinic) on conflict do nothing;
  insert into purchase_settings(clinic_id) values (v_clinic) on conflict do nothing;
  return v_clinic;
end $$;

-- Le compte d'authentification du futur administrateur est créé côté serveur ; cette fonction rattache l'établissement.
create or replace function platform_create_clinic(p_admin uuid, p_name text, p_full_name text, p_phone text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; prev text := current_setting('request.jwt.claims', true);
begin
  if not (coalesce(auth.role(), 'service_role') = 'service_role' or is_platform_operator()) then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_full_name), '') = '' then raise exception 'Nom de l''établissement et nom de l''administrateur obligatoires'; end if;
  if not exists (select 1 from auth.users where id = p_admin) then raise exception 'Compte administrateur introuvable'; end if;
  -- create_clinic agit au nom de l'administrateur : on prend son identité le temps de l'appel
  perform set_config('request.jwt.claims', json_build_object('sub', p_admin, 'role', 'authenticated')::text, true);
  perform set_config('gravity.creation_plateforme', '1', true);
  v := create_clinic(trim(p_name), trim(p_full_name), p_phone);
  perform set_config('gravity.creation_plateforme', '', true);
  perform set_config('request.jwt.claims', coalesce(prev, ''), true);
  insert into admin_actions(actor_id, actor_email, scope, clinic_id, action, target_type, target_id, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', v, 'etablissement_cree', 'etablissement', v::text, trim(p_name));
  return v;
end $$;
revoke all on function platform_create_clinic(uuid, text, text, text) from public, anon;
grant execute on function platform_create_clinic(uuid, text, text, text) to authenticated, service_role;

-- suivi des migrations appliquées (serveurs locaux : outil migrer.sh)
create schema if not exists gravity_meta;
create table if not exists gravity_meta.migrations (name text primary key, applied_at timestamptz not null default now());
