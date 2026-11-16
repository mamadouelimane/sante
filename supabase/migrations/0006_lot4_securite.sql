-- Gravity Santé — lot 4 : sécurité et conformité.
-- Double authentification exigible au niveau de la base, journal des consultations,
-- dossiers protégés avec accès d'urgence justifié (« bris de glace ») et revue.
-- Idempotent.

alter table clinics add column if not exists require_mfa boolean not null default false;
alter table clinics add column if not exists idle_minutes integer not null default 15;
do $$ begin
  alter table clinics add constraint clinics_idle_minutes check (idle_minutes between 5 and 240);
exception when duplicate_object then null; end $$;

-- Quand l'établissement exige la double authentification, une session sans second facteur
-- (aal1) n'est rattachée à aucune clinique : toutes les politiques RLS lui ferment les données.
create or replace function current_clinic_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.clinic_id from profiles p join clinics c on c.id = p.clinic_id
  where p.id = auth.uid() and p.active
    and (not c.require_mfa or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2')
$$;

-- État de sécurité de la session, lisible même sans second facteur (pour rediriger proprement)
create or replace function session_security() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'has_profile', p.id is not null,
    'active', coalesce(p.active, false),
    'require_mfa', coalesce(c.require_mfa, false),
    'idle_minutes', coalesce(c.idle_minutes, 15),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'))
  from (select auth.uid() uid) u
  left join profiles p on p.id = u.uid
  left join clinics c on c.id = p.clinic_id
$$;

-- ---------------------------------------------------------------- journal des consultations
alter table patients add column if not exists confidential boolean not null default false;

create table if not exists access_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null,
  patient_id uuid references patients(id) on delete cascade,
  resource text not null,
  resource_id text,
  emergency boolean not null default false,
  reason text,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  at timestamptz not null default now()
);
do $$ begin
  alter table access_log add constraint access_log_user_fk foreign key (user_id) references profiles(id) on delete cascade;
exception when duplicate_object then null; end $$;
create index if not exists access_log_patient_idx on access_log(patient_id, at desc);
create index if not exists access_log_clinic_idx on access_log(clinic_id, at desc);
create index if not exists access_log_emergency_idx on access_log(clinic_id, emergency, reviewed_at);

create or replace function log_access(p_patient uuid, p_resource text, p_resource_id text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id();
begin
  if v_clinic is null or auth.uid() is null then return; end if;
  -- une ligne par utilisateur, patient et ressource toutes les 10 minutes suffit
  if exists (select 1 from access_log where user_id = auth.uid() and patient_id is not distinct from p_patient
             and resource = p_resource and resource_id is not distinct from p_resource_id and not emergency
             and at > now() - interval '10 minutes') then return; end if;
  insert into access_log(clinic_id, user_id, patient_id, resource, resource_id)
    values (v_clinic, auth.uid(), p_patient, p_resource, p_resource_id);
end $$;

-- accès d'urgence à un dossier protégé : valable 4 heures, motif obligatoire, revu par l'administration
create or replace function break_glass(p_patient uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id();
begin
  if v_clinic is null then raise exception 'Non autorisé'; end if;
  if length(coalesce(trim(p_reason), '')) < 10 then raise exception 'Motif trop court : décrivez la situation clinique'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = v_clinic) then raise exception 'Patient introuvable'; end if;
  insert into access_log(clinic_id, user_id, patient_id, resource, emergency, reason)
    values (v_clinic, auth.uid(), p_patient, 'bris_de_glace', true, trim(p_reason));
end $$;

-- un dossier protégé n'est visible que par l'administration, son créateur, ou après bris de glace récent
create or replace function can_see_patient(p_patient uuid, p_confidential boolean, p_created_by uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not p_confidential or has_role('admin') or p_created_by = auth.uid()
    or exists (select 1 from access_log where user_id = auth.uid() and patient_id = p_patient and emergency and at > now() - interval '4 hours')
$$;

-- nom et statut d'un dossier protégé, pour afficher l'écran de bris de glace
create or replace function protected_patient(p_patient uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('file_number', file_number, 'confidential', confidential)
  from patients where id = p_patient and clinic_id = current_clinic_id()
$$;

alter table patients enable row level security;
drop policy if exists patients_select on patients;
create policy patients_select on patients for select
  using (clinic_id = current_clinic_id() and can_see_patient(id, confidential, created_by));

-- la politique d'écriture « for all » valait aussi en lecture : on la scinde par opération
drop policy if exists patients_write on patients;
drop policy if exists patients_insert on patients;
drop policy if exists patients_update on patients;
drop policy if exists patients_delete on patients;
create policy patients_insert on patients for insert
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy patients_update on patients for update
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil') and can_see_patient(id, confidential, created_by))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy patients_delete on patients for delete
  using (clinic_id = current_clinic_id() and has_role('admin'));

create or replace function review_access(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administration'; end if;
  update access_log set reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_id and clinic_id = current_clinic_id() and emergency;
end $$;

alter table access_log enable row level security;
drop policy if exists access_log_select on access_log;
create policy access_log_select on access_log for select
  using (clinic_id = current_clinic_id() and (has_role('admin','direction') or user_id = auth.uid()));

grant select on access_log to authenticated;
grant execute on function log_access(uuid, text, text), break_glass(uuid, text), protected_patient(uuid),
  review_access(bigint), session_security(), can_see_patient(uuid, boolean, uuid) to authenticated;
