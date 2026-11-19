-- Lot 36 : pré-admission (hospitalisations et interventions programmées) et bracelet patient.
-- Le bracelet n'a pas besoin de table : il s'imprime depuis le dossier (code-barres du n° de dossier,
-- photo d'identité prise dans les pièces jointes). Chaque impression est tracée.

create table if not exists pre_admissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  planned_on date not null,
  kind text not null default 'medecine' check (kind in ('chirurgie', 'medecine', 'maternite', 'examen', 'autre')),
  ward_id uuid references wards(id) on delete set null,
  doctor_id uuid references profiles(id) on delete set null,
  reason text not null check (length(trim(reason)) between 3 and 300),
  expected_days integer check (expected_days between 0 and 120),
  -- éléments cochés à la main (les autres sont vérifiés automatiquement)
  checklist jsonb not null default '{}',
  notes text,
  status text not null default 'prevue' check (status in ('prevue', 'prete', 'admise', 'annulee')),
  admission_id uuid references admissions(id) on delete set null,
  cancel_reason text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pre_admissions_clinic on pre_admissions(clinic_id, planned_on) where status in ('prevue', 'prete');
create index if not exists pre_admissions_patient on pre_admissions(patient_id);
alter table pre_admissions enable row level security;
drop policy if exists pre_admissions_select on pre_admissions;
drop policy if exists pre_admissions_insert on pre_admissions;
drop policy if exists pre_admissions_update on pre_admissions;
create policy pre_admissions_select on pre_admissions for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','caisse','direction')
  and exists (select 1 from patients p where p.id = patient_id));
create policy pre_admissions_insert on pre_admissions for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')
  and exists (select 1 from patients p where p.id = patient_id and p.clinic_id = current_clinic_id()));
create policy pre_admissions_update on pre_admissions for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')) with check (clinic_id = current_clinic_id());
grant select, insert, update on pre_admissions to authenticated;
revoke all on pre_admissions from anon;
grant all on pre_admissions to service_role;
drop trigger if exists pre_admissions_audit on pre_admissions;
create trigger pre_admissions_audit after insert or update or delete on pre_admissions for each row execute function trg_audit();

create or replace function pre_admissions_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.planned_on < current_date then raise exception 'La date prévue est passée'; end if;
    if exists (select 1 from patients where id = new.patient_id and deceased_at is not null) then raise exception 'Patient décédé'; end if;
  else
    if old.status in ('admise', 'annulee') and row(new.*) is distinct from row(old.*) then
      raise exception 'Pré-admission close : elle ne se modifie plus';
    end if;
    if new.status = 'annulee' and old.status <> 'annulee' and length(trim(coalesce(new.cancel_reason, ''))) < 3 then
      raise exception 'Motif d''annulation obligatoire';
    end if;
    if new.status = 'admise' and new.admission_id is null then raise exception 'Admission manquante'; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists pre_admissions_check_trg on pre_admissions;
create trigger pre_admissions_check_trg before insert or update on pre_admissions for each row execute function pre_admissions_check();

-- l'admission du patient clôt sa pré-admission ouverte (au jour prévu, à 3 jours près)
create or replace function admissions_close_preadmission() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update pre_admissions set status = 'admise', admission_id = new.id
   where id = (select id from pre_admissions where patient_id = new.patient_id and clinic_id = new.clinic_id
                 and status in ('prevue', 'prete') and planned_on between new.admitted_at::date - 3 and new.admitted_at::date + 3
               order by abs(planned_on - new.admitted_at::date) limit 1);
  return new;
end $$;
drop trigger if exists admissions_close_preadmission_trg on admissions;
create trigger admissions_close_preadmission_trg after insert on admissions for each row execute function admissions_close_preadmission();
revoke execute on function admissions_close_preadmission() from public, anon, authenticated;

-- ---------------------------------------------------------------- bracelet : trace des impressions
create or replace function log_wristband(p_patient uuid, p_reprint boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','medecin','infirmier','accueil') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  insert into audit_log(clinic_id, user_id, action, table_name, row_id)
    values (current_clinic_id(), auth.uid(), case when p_reprint then 'bracelet_reimpression' else 'bracelet' end, 'patients', p_patient::text);
end $$;
revoke execute on function log_wristband(uuid, boolean) from public, anon;
grant execute on function log_wristband(uuid, boolean) to authenticated;

create or replace function wristband_last_print(p_patient uuid)
returns timestamptz language sql stable security definer set search_path = public as $$
  select max(at) from audit_log
  where clinic_id = current_clinic_id() and table_name = 'patients' and row_id = p_patient::text
    and action in ('bracelet', 'bracelet_reimpression') and has_role('admin','medecin','infirmier','accueil');
$$;
revoke execute on function wristband_last_print(uuid) from public, anon;
grant execute on function wristband_last_print(uuid) to authenticated;
