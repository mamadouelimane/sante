-- Gravity Santé — lot 6 : interopérabilité.
-- Consentement du patient au partage, clés d'API pour le serveur FHIR, paramétrage DHIS2.
-- Idempotent.

alter table patients add column if not exists share_consent text not null default 'non_demande';
alter table patients add column if not exists consent_at timestamptz;
do $$ begin
  alter table patients add constraint patients_share_consent check (share_consent in ('non_demande','accorde','refuse'));
exception when duplicate_object then null; end $$;

alter table clinics add column if not exists dhis2_org_unit text;
alter table clinics add column if not exists facility_code text;   -- code de l'établissement (carte sanitaire)

create table if not exists api_clients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  key_prefix text not null,            -- 8 premiers caractères, pour l'identifier
  key_hash text not null,              -- SHA-256 de la clé ; la clé n'est jamais stockée
  active boolean not null default true,
  last_used_at timestamptz,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (key_hash)
);

create table if not exists dhis2_mappings (
  clinic_id uuid not null references clinics(id) on delete cascade,
  indicator text not null,
  data_element text not null,
  category_option_combo text,
  primary key (clinic_id, indicator)
);

select apply_tenant_policies('api_clients',    array['admin']::staff_role[]);
select apply_tenant_policies('dhis2_mappings', array['admin']::staff_role[]);
-- les clés ne sont lisibles que par l'administration
drop policy if exists api_clients_select on api_clients;
create policy api_clients_select on api_clients for select using (clinic_id = current_clinic_id() and has_role('admin'));

grant select, insert, update, delete on api_clients, dhis2_mappings to authenticated;

-- le serveur FHIR lit avec la clé de service (déjà le cas sur Supabase ; nécessaire en installation autonome)
grant usage on schema public to service_role;
grant select, insert, update on all tables in schema public to service_role;
grant usage on all sequences in schema public to service_role;
