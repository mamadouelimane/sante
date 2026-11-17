-- Gravity Santé — fermeture des inscriptions en ligne (phase de tests).
-- Interrupteur de plateforme : tant qu'il est fermé, aucun établissement ne peut être créé
-- depuis le formulaire public, même en appelant directement la base.
create table if not exists platform_settings (
  id boolean primary key default true check (id),
  registration_open boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into platform_settings(id) values (true) on conflict do nothing;
alter table platform_settings enable row level security;
revoke all on platform_settings from anon, authenticated;

create or replace function registration_open() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select registration_open from platform_settings where id), false)
$$;
grant execute on function registration_open() to anon, authenticated;

create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if not registration_open() then raise exception 'Les inscriptions sont fermées pour le moment'; end if;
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
  return v_clinic;
end $$;
