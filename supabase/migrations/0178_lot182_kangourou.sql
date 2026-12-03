-- Lot 182 : néonatologie — méthode mère kangourou : critères de sortie fixés par l'établissement (poids, prise de poids,
-- heures de portage ; vides par défaut) et délai de suivi après la sortie. Rejouable.
create table if not exists kmc_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  min_weight_g integer check (min_weight_g between 500 and 4000),
  min_gain_gkgd numeric check (min_gain_gkgd between 0 and 50),
  min_hours numeric check (min_hours between 0 and 24),
  followup_days integer check (followup_days between 1 and 60),
  updated_at timestamptz not null default now()
);
alter table kmc_settings enable row level security;
drop policy if exists kmc_settings_select on kmc_settings;
drop policy if exists kmc_settings_write on kmc_settings;
create policy kmc_settings_select on kmc_settings for select using (clinic_id = (select current_clinic_id()));
create policy kmc_settings_write on kmc_settings for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin'));
grant select, insert, update on kmc_settings to authenticated;
grant all on kmc_settings to service_role;
