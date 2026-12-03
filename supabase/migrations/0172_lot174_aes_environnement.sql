-- Lot 174 : hygiène — accidents d'exposition au sang (AES) du personnel et surveillance microbiologique de l'environnement.
-- Délai cible de prise en charge et calendrier du suivi sérologique : fixés par l'établissement, vides par défaut. Rejouable.
create table if not exists ipc_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  aes_target_hours integer check (aes_target_hours between 1 and 168),
  aes_followup_weeks integer[] not null default '{}',
  updated_at timestamptz not null default now()
);
create table if not exists blood_exposures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  staff_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  occurred_at timestamptz not null,
  kind text not null check (kind in ('piqure', 'coupure', 'projection_muqueuse', 'projection_peau_lesee', 'morsure', 'autre')),
  circumstances text not null check (length(circumstances) >= 5),
  device text,
  source_patient_id uuid references patients(id) on delete set null,
  source_known boolean not null default false,
  first_aid boolean not null default false,
  declared_at timestamptz not null default now(),
  seen_at timestamptz, seen_by uuid references profiles(id) on delete set null,
  pep text check (pep in ('non_indique', 'debute', 'refuse')), pep_at timestamptz,
  closed_at timestamptz, close_note text
);
create table if not exists blood_exposure_followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  exposure_id uuid not null references blood_exposures(id) on delete cascade,
  label text not null, due_on date not null, done_on date
);
create table if not exists env_samples (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('eau', 'air', 'surface')),
  location text not null check (length(location) >= 2),
  zone_id uuid references hygiene_zones(id) on delete set null,
  sampled_on date not null default current_date,
  result text, conform boolean,
  action text, action_done_on date,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['ipc_settings', 'blood_exposure_followups', 'env_samples'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''qualite'',''medecin'',''infirmier'',''technique'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''qualite'',''medecin'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''qualite'',''medecin''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- AES : donnée de santé du personnel — chacun déclare et voit les siens ; référents (administrateur, qualité, médecin) voient tout
alter table blood_exposures enable row level security;
drop policy if exists blood_exposures_select on blood_exposures;
drop policy if exists blood_exposures_insert on blood_exposures;
drop policy if exists blood_exposures_update on blood_exposures;
create policy blood_exposures_select on blood_exposures for select using (clinic_id = (select current_clinic_id()) and (staff_id = auth.uid() or has_role('admin','qualite','medecin')));
create policy blood_exposures_insert on blood_exposures for insert with check (clinic_id = (select current_clinic_id()) and staff_id = auth.uid());
create policy blood_exposures_update on blood_exposures for update using (clinic_id = (select current_clinic_id()) and has_role('admin','qualite','medecin'));
grant select, insert, update on blood_exposures to authenticated;
grant all on blood_exposures to service_role;
drop policy if exists blood_exposure_followups_select on blood_exposure_followups;
create policy blood_exposure_followups_select on blood_exposure_followups for select using (clinic_id = (select current_clinic_id())
  and (has_role('admin','qualite','medecin') or exists (select 1 from blood_exposures e where e.id = exposure_id and e.staff_id = auth.uid())));

-- Prise en charge par le référent : vu, prophylaxie, calendrier du suivi sérologique selon les réglages
create or replace function blood_exposure_care(p_id uuid, p_pep text) returns void
language plpgsql security definer set search_path = public as $$
declare e blood_exposures; s ipc_settings; w integer;
begin
  if not has_role('admin','qualite','medecin') then raise exception 'Réservé au référent AES'; end if;
  select * into e from blood_exposures where id = p_id and clinic_id = (select current_clinic_id()) for update;
  if e.id is null then raise exception 'Déclaration introuvable'; end if;
  if e.seen_at is not null then raise exception 'Prise en charge déjà enregistrée'; end if;
  if p_pep not in ('non_indique', 'debute', 'refuse') then raise exception 'Décision de prophylaxie à préciser'; end if;
  update blood_exposures set seen_at = now(), seen_by = auth.uid(), pep = p_pep, pep_at = case when p_pep = 'debute' then now() end where id = e.id;
  select * into s from ipc_settings where clinic_id = e.clinic_id;
  insert into blood_exposure_followups (clinic_id, exposure_id, label, due_on) values (e.clinic_id, e.id, 'Sérologies initiales', current_date);
  foreach w in array coalesce(s.aes_followup_weeks, '{}') loop
    insert into blood_exposure_followups (clinic_id, exposure_id, label, due_on) values (e.clinic_id, e.id, 'Contrôle à ' || w || ' semaines', (e.occurred_at at time zone 'UTC')::date + w * 7);
  end loop;
end $$;
revoke all on function blood_exposure_care(uuid, text) from public, anon;
grant execute on function blood_exposure_care(uuid, text) to authenticated;
-- Le service technique note la réalisation des actions correctives
drop policy if exists env_samples_tech on env_samples;
create policy env_samples_tech on env_samples for update using (clinic_id = (select current_clinic_id()) and has_role('technique')) with check (clinic_id = (select current_clinic_id()) and has_role('technique'));
