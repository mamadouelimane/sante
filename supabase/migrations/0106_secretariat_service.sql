-- Secrétariat des services médicaux : périmètre par service, circuit des comptes rendus (mise en forme → signature → envoi),
-- listes de travail. S'appuie sur les rôles, les services (departments), les comptes rendus signés et le registre d'intégrité existants.

-- 1. Périmètre : une secrétaire est rattachée à un ou plusieurs services
create table if not exists secretariat_scopes (
  profile_id uuid not null references profiles(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  created_at timestamptz not null default now(),
  primary key (profile_id, department_id)
);
alter table secretariat_scopes enable row level security;
grant select, insert, delete on secretariat_scopes to authenticated;
grant all on secretariat_scopes to service_role;
drop policy if exists secretariat_scopes_read on secretariat_scopes;
create policy secretariat_scopes_read on secretariat_scopes for select using (clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin', 'direction')));
drop policy if exists secretariat_scopes_write on secretariat_scopes;
create policy secretariat_scopes_write on secretariat_scopes for all using (clinic_id = current_clinic_id() and has_role('admin')) with check (clinic_id = current_clinic_id() and has_role('admin'));

-- Services dont l'utilisateur peut ouvrir le secrétariat : administration et direction tous ;
-- secrétaire son service de rattachement et les services ajoutés ; médecin le sien.
create or replace function my_secretariat_departments() returns setof uuid
language sql stable security definer set search_path = public as $$
  select d.id from departments d where d.clinic_id = current_clinic_id() and (
    has_role('admin', 'direction')
    or (has_role('secretariat') and (exists (select 1 from secretariat_scopes s where s.profile_id = auth.uid() and s.department_id = d.id)
        or exists (select 1 from profiles p where p.id = auth.uid() and p.department_id = d.id)))
    or (has_role('medecin') and exists (select 1 from profiles p where p.id = auth.uid() and p.department_id = d.id)));
$$;
revoke all on function my_secretariat_departments() from public, anon;
grant execute on function my_secretariat_departments() to authenticated, service_role;

-- 2. Circuit des comptes rendus
alter table clinical_reports add column if not exists department_id uuid references departments(id) on delete set null;
alter table clinical_reports add column if not exists workflow text check (workflow in ('a_mettre_en_forme', 'a_signer', 'a_envoyer', 'envoye'));
alter table clinical_reports add column if not exists prepared_by uuid references profiles(id) on delete set null;
alter table clinical_reports add column if not exists prepared_at timestamptz;
alter table clinical_reports add column if not exists sent_at timestamptz;
alter table clinical_reports add column if not exists sent_channel text check (sent_channel in ('portail', 'main_propre', 'courrier', 'email', 'medecin_traitant', 'dossier'));
alter table clinical_reports add column if not exists sent_to text;
create index if not exists clinical_reports_dept_workflow on clinical_reports(clinic_id, department_id, workflow);

-- service du compte rendu : celui de la consultation, sinon celui de l'auteur
create or replace function trg_report_department() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.department_id is null then
    new.department_id := coalesce((select department_id from opd_visits where id = new.visit_id),
                                  (select w.department_id from admissions a join wards w on w.id = a.ward_id where a.id = new.admission_id),
                                  (select department_id from profiles where id = new.author_id));
  end if;
  -- signé alors qu'il passait par le secrétariat : il est maintenant à envoyer
  if tg_op = 'UPDATE' and new.status = 'signe' and old.status = 'brouillon' and new.workflow in ('a_mettre_en_forme', 'a_signer') then
    new.workflow := 'a_envoyer';
  end if;
  return new;
end $$;
drop trigger if exists clinical_reports_department on clinical_reports;
create trigger clinical_reports_department before insert or update on clinical_reports for each row execute function trg_report_department();
update clinical_reports r set department_id = coalesce((select department_id from opd_visits where id = r.visit_id), (select department_id from profiles where id = r.author_id)) where department_id is null;

-- la secrétaire lit les comptes rendus de ses services (secret professionnel partagé ; chaque ouverture est journalisée par l'application)
drop policy if exists clinical_reports_select_secretariat on clinical_reports;
create policy clinical_reports_select_secretariat on clinical_reports for select
  using (clinic_id = current_clinic_id() and has_role('secretariat') and department_id in (select my_secretariat_departments()));
drop policy if exists report_templates_select_secretariat on report_templates;
create policy report_templates_select_secretariat on report_templates for select using (clinic_id = current_clinic_id() and has_role('secretariat'));

create or replace function report_to_secretariat(p_report uuid, p_department uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from clinical_reports where id = p_report and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Compte rendu introuvable'; end if;
  if r.status <> 'brouillon' then raise exception 'Seul un brouillon peut être confié au secrétariat'; end if;
  if r.author_id <> auth.uid() and not has_role('admin') then raise exception 'Seul l''auteur peut confier son compte rendu au secrétariat'; end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and clinic_id = current_clinic_id()) then raise exception 'Service inconnu'; end if;
  if coalesce(p_department, r.department_id) is null then raise exception 'Choisissez le service dont le secrétariat mettra ce compte rendu en forme'; end if;
  update clinical_reports set workflow = 'a_mettre_en_forme', department_id = coalesce(p_department, department_id) where id = p_report;
end $$;

create or replace function secretariat_save_report(p_report uuid, p_title text, p_body text, p_ready boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from clinical_reports where id = p_report and clinic_id = current_clinic_id() for update;
  if r.id is null or not (r.department_id in (select my_secretariat_departments())) or not has_role('secretariat', 'admin') then raise exception 'Accès refusé'; end if;
  if r.status <> 'brouillon' or r.workflow not in ('a_mettre_en_forme', 'a_signer') then raise exception 'Ce compte rendu n''est plus modifiable par le secrétariat'; end if;
  if length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Titre trop court'; end if;
  update clinical_reports set title = trim(p_title), body = coalesce(p_body, ''), prepared_by = auth.uid(), prepared_at = now(),
    workflow = case when p_ready then 'a_signer' else workflow end, updated_at = now() where id = p_report;
  if p_ready and r.author_id is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
    values (r.clinic_id, r.author_id, 'info', 'Compte rendu prêt à signer', 'Mis en forme par le secrétariat : ' || trim(p_title), '/comptes-rendus/' || r.id, r.patient_id);
  end if;
end $$;

create or replace function report_mark_sent(p_report uuid, p_channel text, p_to text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from clinical_reports where id = p_report and clinic_id = current_clinic_id() for update;
  if r.id is null then raise exception 'Compte rendu introuvable'; end if;
  if not (has_role('admin') or r.author_id = auth.uid() or (has_role('secretariat') and r.department_id in (select my_secretariat_departments()))) then raise exception 'Accès refusé'; end if;
  if r.status <> 'signe' then raise exception 'Un compte rendu ne s''envoie qu''une fois signé'; end if;
  update clinical_reports set workflow = 'envoye', sent_at = now(), sent_channel = p_channel, sent_to = nullif(trim(p_to), '') where id = p_report;
end $$;

-- 3. Indicateurs du secrétariat d'un service
create or replace function secretariat_overview(p_dept uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if not (p_dept in (select my_secretariat_departments())) then raise exception 'Accès refusé'; end if;
  return jsonb_build_object(
    'a_mettre_en_forme', (select count(*) from clinical_reports where clinic_id = c and department_id = p_dept and status = 'brouillon' and workflow = 'a_mettre_en_forme'),
    'a_signer', (select count(*) from clinical_reports where clinic_id = c and department_id = p_dept and status = 'brouillon' and workflow = 'a_signer'),
    'a_envoyer', (select count(*) from clinical_reports where clinic_id = c and department_id = p_dept and status = 'signe' and workflow = 'a_envoyer'),
    'delai_envoi_jours', (select round((percentile_cont(0.5) within group (order by extract(epoch from sent_at - created_at) / 86400))::numeric, 1)
                          from clinical_reports where clinic_id = c and department_id = p_dept and sent_at > now() - interval '90 days'),
    'absents_30j', (select count(*) from appointments a join profiles p on p.id = a.doctor_id where a.clinic_id = c and p.department_id = p_dept and a.status = 'absent' and a.start_at > now() - interval '30 days'),
    'rdv_30j', (select count(*) from appointments a join profiles p on p.id = a.doctor_id where a.clinic_id = c and p.department_id = p_dept and a.start_at > now() - interval '30 days' and a.start_at < now()));
end $$;

do $$ declare f text; begin
  foreach f in array array['report_to_secretariat(uuid, uuid)', 'secretariat_save_report(uuid, text, text, boolean)', 'report_mark_sent(uuid, text, text)', 'secretariat_overview(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- 4. Profil type « Secrétaire médicale » : secrétariat de son service + accueil (rendez-vous, arrivées, dossiers administratifs)
insert into staff_templates(code, label, category, role, extra_roles, description, sort)
values ('secretaire_medicale', 'Secrétaire médicale', 'administratif', 'secretariat', '{accueil}',
        'Agenda et accueil du service, mise en forme et envoi des comptes rendus, courriers, relances. Rattachée à un ou plusieurs services.', 45)
on conflict (code) do update set label = excluded.label, role = excluded.role, extra_roles = excluded.extra_roles, description = excluded.description;
