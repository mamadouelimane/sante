-- Lot SVC4 : schéma dentaire (odontogramme, numérotation internationale FDI). Chaque constat sur une dent est
-- conservé : l'état actuel d'une dent est le dernier constat. Rejouable.
create table if not exists dental_findings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  tooth integer not null check ((tooth between 11 and 18) or (tooth between 21 and 28) or (tooth between 31 and 38) or (tooth between 41 and 48)
                                 or (tooth between 51 and 55) or (tooth between 61 and 65) or (tooth between 71 and 75) or (tooth between 81 and 85)),
  status text not null check (status in ('saine','carie','obturee','devitalisee','couronne','a_extraire','absente','implant','fracturee')),
  note text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  recorded_at timestamptz not null default now()
);
create index if not exists dental_findings_patient on dental_findings (patient_id, tooth, recorded_at desc);
alter table dental_findings enable row level security;
drop policy if exists dental_findings_select on dental_findings;
drop policy if exists dental_findings_insert on dental_findings;
create policy dental_findings_select on dental_findings for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'));
create policy dental_findings_insert on dental_findings for insert with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin'));
grant select, insert on dental_findings to authenticated;
grant all on dental_findings to service_role;
