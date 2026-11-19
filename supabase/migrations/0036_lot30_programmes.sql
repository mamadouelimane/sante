-- Lot 30 : programmes de santé publique — registres et cohortes (tuberculose, VIH, diabète, hypertension, drépanocytose).

create table if not exists program_enrollments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  program text not null check (program in ('tb', 'vih', 'diabete', 'hta', 'drepanocytose')),
  registration_number text,
  enrolled_at date not null default current_date,
  category text,
  details jsonb not null default '{}',
  status text not null default 'actif' check (status in ('actif', 'gueri', 'termine', 'echec', 'decede', 'perdu_de_vue', 'transfere', 'arret')),
  outcome_at date,
  outcome_note text,
  enrolled_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (enrolled_at <= current_date),
  check (status = 'actif' or outcome_at is not null)
);
create unique index if not exists program_one_active on program_enrollments(patient_id, program) where status = 'actif';
create index if not exists program_enrollments_clinic on program_enrollments(clinic_id, program, enrolled_at);

create table if not exists program_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  enrollment_id uuid not null references program_enrollments(id) on delete cascade,
  visit_date date not null default current_date,
  weight numeric(5, 1),
  sys integer, dia integer,
  glucose numeric(4, 2),
  hba1c numeric(4, 1),
  viral_load integer,
  cd4 integer,
  sputum text check (sputum in ('positif', 'negatif', 'non_fait')),
  adherence text check (adherence in ('bonne', 'moyenne', 'mauvaise')),
  treatment text,
  next_visit date,
  notes text,
  seen_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (visit_date <= current_date)
);
create index if not exists program_visits_enrollment on program_visits(enrollment_id, visit_date desc);

-- numéro de registre attribué automatiquement si absent (TB-2026-0001…)
create or replace function program_enrollments_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and coalesce(trim(new.registration_number), '') = '' then
    new.registration_number := upper(new.program) || '-' || to_char(new.enrolled_at, 'YYYY') || '-' || lpad(next_counter(new.clinic_id, 'programme_' || new.program || '_' || to_char(new.enrolled_at, 'YYYY'))::text, 4, '0');
  end if;
  if new.status <> 'actif' and new.outcome_at is null then new.outcome_at := current_date; end if;
  if new.status = 'actif' then new.outcome_at := null; end if;
  return new;
end $$;
drop trigger if exists program_enrollments_before_trg on program_enrollments;
create trigger program_enrollments_before_trg before insert or update on program_enrollments for each row execute function program_enrollments_before();
revoke execute on function program_enrollments_before() from public, anon, authenticated;

alter table program_enrollments enable row level security;
alter table program_visits enable row level security;
drop policy if exists program_enrollments_select on program_enrollments;
drop policy if exists program_enrollments_insert on program_enrollments;
drop policy if exists program_enrollments_update on program_enrollments;
drop policy if exists program_visits_select on program_visits;
drop policy if exists program_visits_insert on program_visits;
create policy program_enrollments_select on program_enrollments for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
create policy program_enrollments_insert on program_enrollments for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
create policy program_enrollments_update on program_enrollments for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')) with check (clinic_id = current_clinic_id());
create policy program_visits_select on program_visits for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
create policy program_visits_insert on program_visits for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
grant select, insert, update on program_enrollments to authenticated;
grant select, insert on program_visits to authenticated;
revoke all on program_enrollments, program_visits from anon;
grant all on program_enrollments, program_visits to service_role;
do $$ declare t text; begin
  foreach t in array array['program_enrollments','program_visits'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;

-- Tableau de bord d'un programme : file active, perdus de vue (aucune visite depuis 90 jours ou rendez-vous dépassé de 30 jours),
-- indicateurs de contrôle (TA < 140/90, HbA1c < 7 % ou glycémie à jeun < 1,26 g/l, charge virale < 1000 copies/ml)
-- et cohortes trimestrielles d'enrôlement avec leurs issues (succès thérapeutique pour la tuberculose).
create or replace function program_dashboard(p_program text) returns jsonb
language sql stable security definer set search_path = public as $$
  with e as (select * from program_enrollments where clinic_id = current_clinic_id() and program = p_program and has_role('admin','medecin','infirmier','direction')),
  lastv as (select distinct on (enrollment_id) v.* from program_visits v join e on e.id = v.enrollment_id order by enrollment_id, visit_date desc, created_at desc),
  lastvl as (select distinct on (enrollment_id) v.enrollment_id, v.viral_load from program_visits v join e on e.id = v.enrollment_id where v.viral_load is not null order by enrollment_id, visit_date desc),
  act as (select e.*, l.visit_date as last_visit, l.next_visit, l.sys, l.dia, l.glucose, l.hba1c from e left join lastv l on l.enrollment_id = e.id where e.status = 'actif')
  select jsonb_build_object(
    'actifs', (select count(*) from act),
    'perdus', (select count(*) from act where coalesce(last_visit, enrolled_at) < current_date - 90 or next_visit < current_date - 30),
    'nouveaux_90j', (select count(*) from e where enrolled_at >= current_date - 90),
    'ta_controlee', (select count(*) from act where sys is not null and sys < 140 and dia < 90),
    'ta_mesuree', (select count(*) from act where sys is not null),
    'glycemie_controlee', (select count(*) from act where (hba1c is not null and hba1c < 7) or (hba1c is null and glucose is not null and glucose < 1.26)),
    'glycemie_mesuree', (select count(*) from act where hba1c is not null or glucose is not null),
    'cv_supprimee', (select count(*) from lastvl l join e on e.id = l.enrollment_id and e.status = 'actif' where l.viral_load < 1000),
    'cv_mesuree', (select count(*) from lastvl l join e on e.id = l.enrollment_id and e.status = 'actif'),
    'cohortes', (select coalesce(jsonb_agg(c order by c.trimestre desc), '[]') from (
        select to_char(date_trunc('quarter', enrolled_at), 'YYYY') || '-T' || extract(quarter from enrolled_at) as trimestre, count(*) as inscrits,
               count(*) filter (where status = 'gueri') as gueris, count(*) filter (where status = 'termine') as termines,
               count(*) filter (where status = 'echec') as echecs, count(*) filter (where status = 'decede') as deces,
               count(*) filter (where status = 'perdu_de_vue') as perdus, count(*) filter (where status = 'transfere') as transferes,
               count(*) filter (where status = 'actif') as en_cours,
               round(100.0 * count(*) filter (where status in ('gueri', 'termine')) / nullif(count(*) filter (where status <> 'transfere'), 0), 1) as succes
        from e group by 1) c)
  );
$$;
revoke execute on function program_dashboard(text) from public, anon;
grant execute on function program_dashboard(text) to authenticated;
