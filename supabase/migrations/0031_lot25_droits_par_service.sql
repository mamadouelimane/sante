-- Lot 25 : droits par service — un soignant à « accès limité » ne voit que les patients de ses unités,
-- les patients présents aux urgences, ses propres patients du jour et ceux dont il a la charge ;
-- au-delà, accès d'urgence justifié (bris de glace, 4 heures), enregistré et revu.

alter table profiles add column if not exists unit_scope boolean not null default false;
alter table profiles add column if not exists ward_ids uuid[] not null default '{}';

-- unités de l'utilisateur connecté si son accès est limité ; null = accès à tout l'établissement
create or replace function staff_scope_wards() returns uuid[]
language sql stable security definer set search_path = public as $$
  select case when p.unit_scope and p.role not in ('admin', 'direction') then p.ward_ids end
  from profiles p where p.id = auth.uid();
$$;
revoke execute on function staff_scope_wards() from public, anon;
grant execute on function staff_scope_wards() to authenticated;

-- le patient relève-t-il du périmètre de l'utilisateur ?
create or replace function patient_in_scope(p_patient uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admissions a where a.patient_id = p_patient and a.status = 'en_cours'
                   and (a.ward_id = any(staff_scope_wards()) or a.doctor_id = auth.uid()))
      or exists (select 1 from er_visits e where e.patient_id = p_patient and e.status <> 'sorti')
      or exists (select 1 from opd_visits v where v.patient_id = p_patient and v.doctor_id = auth.uid() and v.visit_date >= current_date - 1)
      or exists (select 1 from appointments r where r.patient_id = p_patient and r.doctor_id = auth.uid()
                   and r.start_at >= current_date - 1 and r.start_at < current_date + 2);
$$;
revoke execute on function patient_in_scope(uuid) from public, anon;
grant execute on function patient_in_scope(uuid) to authenticated;

-- règle de visibilité d'un dossier : confidentialité (lot 4) ET périmètre de service (lot 25)
create or replace function can_see_patient(p_patient uuid, p_confidential boolean, p_created_by uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_glass boolean;
  v_scope uuid[];
begin
  if has_role('admin') then return true; end if;
  v_scope := staff_scope_wards();
  -- cas courant (dossier ordinaire, accès non limité) : aucune autre lecture
  if not p_confidential and v_scope is null then return true; end if;
  v_glass := exists (select 1 from access_log where user_id = auth.uid() and patient_id = p_patient and emergency and at > now() - interval '4 hours');
  if p_confidential and p_created_by is distinct from auth.uid() and not v_glass then return false; end if;
  if v_scope is null or p_created_by = auth.uid() or v_glass then return true; end if;
  return patient_in_scope(p_patient);
end $$;

-- écran d'accès refusé : dossier protégé ou hors des unités de l'utilisateur
create or replace function protected_patient(p_patient uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('file_number', file_number, 'confidential', confidential,
         'out_of_scope', staff_scope_wards() is not null and not patient_in_scope(id) and created_by is distinct from auth.uid())
  from patients where id = p_patient and clinic_id = current_clinic_id()
$$;

-- séjours : limités aux unités de l'utilisateur (et aux séjours dont il est le médecin)
drop policy if exists admissions_select on admissions;
create policy admissions_select on admissions for select using (
  clinic_id = current_clinic_id()
  and (staff_scope_wards() is null or ward_id = any(staff_scope_wards()) or doctor_id = auth.uid()
       or exists (select 1 from access_log l where l.user_id = auth.uid() and l.patient_id = admissions.patient_id and l.emergency and l.at > now() - interval '4 hours'))
);

-- un utilisateur limité ne peut pas étendre lui-même son périmètre (profils modifiables par l'administrateur seul, déjà en place)
create or replace function profiles_scope_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unit_scope and new.role in ('admin', 'direction') then new.unit_scope := false; end if;
  if new.ward_ids <> '{}' and exists (select 1 from unnest(new.ward_ids) w where not exists (select 1 from wards where id = w and clinic_id = new.clinic_id)) then
    raise exception 'Unité inconnue dans cet établissement';
  end if;
  return new;
end $$;
drop trigger if exists profiles_scope_check_trg on profiles;
create trigger profiles_scope_check_trg before insert or update of unit_scope, ward_ids, role on profiles for each row execute function profiles_scope_check();
revoke execute on function profiles_scope_check() from public, anon, authenticated;

-- revue des accès hors périmètre (la page Sécurité liste déjà les bris de glace)
create index if not exists access_log_glass on access_log(user_id, patient_id, at desc) where emergency;

-- performance : le cas courant (dossier ordinaire, accès non limité) est évalué une seule fois par requête
create or replace function staff_unrestricted() returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin') or staff_scope_wards() is null;
$$;
revoke execute on function staff_unrestricted() from public, anon;
grant execute on function staff_unrestricted() to authenticated;
drop policy if exists patients_select on patients;
create policy patients_select on patients for select using (
  clinic_id = (select current_clinic_id())
  and ((not confidential and (select staff_unrestricted())) or can_see_patient(id, confidential, created_by))
);

-- la politique d'écriture « for all » valait aussi en lecture : on la scinde par opération (comme pour les patients)
drop policy if exists admissions_write on admissions;
drop policy if exists admissions_insert on admissions;
drop policy if exists admissions_update on admissions;
drop policy if exists admissions_delete on admissions;
create policy admissions_insert on admissions for insert
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy admissions_update on admissions for update
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')
         and (staff_scope_wards() is null or ward_id = any(staff_scope_wards()) or doctor_id = auth.uid()))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy admissions_delete on admissions for delete
  using (clinic_id = current_clinic_id() and has_role('admin'));
