-- Lot SVC3 : ordonnance de lunettes (ophtalmologie). Réfraction de chaque œil, addition, écart pupillaire, type de
-- verres ; ordonnance imprimable. Rejouable.
create table if not exists optical_prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  prescriber_id uuid references profiles(id) on delete set null default auth.uid(),
  od_sphere numeric(5,2) check (od_sphere between -30 and 30 and mod(od_sphere * 4, 1) = 0),
  od_cylinder numeric(5,2) check (od_cylinder between -10 and 10 and mod(od_cylinder * 4, 1) = 0),
  od_axis integer check (od_axis between 0 and 180),
  og_sphere numeric(5,2) check (og_sphere between -30 and 30 and mod(og_sphere * 4, 1) = 0),
  og_cylinder numeric(5,2) check (og_cylinder between -10 and 10 and mod(og_cylinder * 4, 1) = 0),
  og_axis integer check (og_axis between 0 and 180),
  addition numeric(4,2) check (addition between 0 and 4 and mod(addition * 4, 1) = 0),
  pupillary_distance numeric(4,1) check (pupillary_distance between 40 and 80),
  lens_type text not null default 'unifocal' check (lens_type in ('unifocal','progressif','double_foyer')),
  usage text not null default 'permanent' check (usage in ('permanent','loin','pres')),
  options text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  check ((od_cylinder is null or od_cylinder = 0) = (od_axis is null) or od_axis is not null),
  check ((og_cylinder is null or og_cylinder = 0) = (og_axis is null) or og_axis is not null),
  check (od_sphere is not null or og_sphere is not null)
);
create index if not exists optical_prescriptions_patient on optical_prescriptions (patient_id, created_at desc);
alter table optical_prescriptions enable row level security;
drop policy if exists optical_prescriptions_select on optical_prescriptions;
drop policy if exists optical_prescriptions_insert on optical_prescriptions;
create policy optical_prescriptions_select on optical_prescriptions for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'));
create policy optical_prescriptions_insert on optical_prescriptions for insert with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin'));
grant select, insert on optical_prescriptions to authenticated;
grant all on optical_prescriptions to service_role;
