-- Lots PRO6 et PRO7 : recrutement (postes ouverts, candidatures, entretiens), évaluations annuelles (objectifs,
-- appréciation, besoins de formation, signatures), internes, étudiants et stagiaires (affectation, encadrant,
-- gardes, évaluation de fin de stage, attestation). Rejouable.
create table if not exists job_openings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  title text not null check (length(trim(title)) >= 3),
  department_id uuid references departments(id) on delete set null,
  contract_type text not null default 'cdi' check (contract_type in ('cdi','cdd','vacation','stage')),
  positions integer not null default 1 check (positions between 1 and 50),
  description text,
  opened_on date not null default current_date,
  closes_on date,
  status text not null default 'ouvert' check (status in ('ouvert','pourvu','annule')),
  created_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists job_candidates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  opening_id uuid not null references job_openings(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) >= 3),
  phone text, email text, source text,
  stage text not null default 'recue' check (stage in ('recue','preselection','entretien','retenue','refusee')),
  interview_at timestamptz,
  score numeric(4,1) check (score between 0 and 20),
  notes text,
  created_at timestamptz not null default now()
);
create table if not exists appraisals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  employee_id uuid not null references employees(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  evaluator_id uuid references profiles(id) on delete set null default auth.uid(),
  objectives_review text,
  next_objectives text,
  rating text check (rating in ('insuffisant','a_ameliorer','satisfaisant','tres_bien','excellent')),
  training_needs text,
  employee_comment text,
  evaluator_signed_at timestamptz,
  employee_signed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (employee_id, year)
);
create table if not exists trainees (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  full_name text not null check (length(trim(full_name)) >= 3),
  kind text not null check (kind in ('interne','resident','externe','etudiant_infirmier','etudiant_sage_femme','stagiaire')),
  school text,
  level text,
  department_id uuid references departments(id) on delete set null,
  supervisor_id uuid references profiles(id) on delete set null,
  starts_on date not null,
  ends_on date not null,
  phone text,
  final_rating text check (final_rating in ('insuffisant','a_ameliorer','satisfaisant','tres_bien','excellent')),
  final_comment text,
  evaluated_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create table if not exists trainee_duties (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  trainee_id uuid not null references trainees(id) on delete cascade,
  duty_date date not null,
  kind text not null default 'garde' check (kind in ('garde','astreinte')),
  department_id uuid references departments(id) on delete set null,
  unique (trainee_id, duty_date)
);
do $$ declare t text; begin
  foreach t in array array['job_openings','job_candidates','appraisals','trainees','trainee_duties'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- l'évaluateur et l'agent évalué accèdent à l'évaluation ; l'encadrant et les médecins voient les stagiaires
drop policy if exists appraisals_people on appraisals;
create policy appraisals_people on appraisals for select using (clinic_id = (select current_clinic_id()) and (evaluator_id = auth.uid() or exists (select 1 from employees e where e.id = employee_id and e.profile_id = auth.uid())));
drop policy if exists trainees_clinical on trainees;
create policy trainees_clinical on trainees for select using (clinic_id = (select current_clinic_id()) and has_role('medecin','infirmier'));
drop policy if exists trainee_duties_clinical on trainee_duties;
create policy trainee_duties_clinical on trainee_duties for select using (clinic_id = (select current_clinic_id()) and has_role('medecin','infirmier'));
drop policy if exists trainees_supervisor on trainees;
create policy trainees_supervisor on trainees for update using (clinic_id = (select current_clinic_id()) and supervisor_id = auth.uid()) with check (clinic_id = (select current_clinic_id()) and supervisor_id = auth.uid());

-- Commentaire et signature de l'agent évalué (après la signature de l'évaluateur).
create or replace function sign_my_appraisal(p_id uuid, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
declare a appraisals;
begin
  select ap.* into a from appraisals ap join employees e on e.id = ap.employee_id where ap.id = p_id and e.profile_id = auth.uid();
  if a.id is null then raise exception 'Évaluation introuvable'; end if;
  if a.evaluator_signed_at is null then raise exception 'L''évaluateur n''a pas encore signé'; end if;
  if a.employee_signed_at is not null then raise exception 'Déjà signée'; end if;
  update appraisals set employee_comment = nullif(trim(p_comment), ''), employee_signed_at = now(), updated_at = now() where id = a.id;
end $$;
grant execute on function sign_my_appraisal(uuid, text) to authenticated;

create or replace function seed_demo_hr_more(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare o uuid; d uuid; sup uuid; t uuid; i integer;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from job_openings where clinic_id = p_clinic) then return 0; end if;
  select id into d from departments where clinic_id = p_clinic and code = 'URG';
  insert into job_openings (clinic_id, title, department_id, contract_type, positions, description, closes_on) values (p_clinic, 'Infirmier(e) d''urgence', d, 'cdi', 2, 'Diplôme d''État, expérience aux urgences appréciée', current_date + 20) returning id into o;
  insert into job_candidates (clinic_id, opening_id, full_name, phone, source, stage, score, interview_at) values
    (p_clinic, o, 'Astou Faye', '77 111 11 11', 'Candidature spontanée', 'entretien', null, now() + interval '2 days'),
    (p_clinic, o, 'Babacar Sène', '77 222 22 22', 'Annonce', 'preselection', null, null),
    (p_clinic, o, 'Ndèye Coumba Diallo', '77 333 33 33', 'Annonce', 'retenue', 16.5, now() - interval '3 days'),
    (p_clinic, o, 'Alioune Badji', '77 444 44 44', 'Recommandation', 'refusee', 9, now() - interval '5 days');
  insert into job_openings (clinic_id, title, department_id, contract_type, positions, closes_on) values (p_clinic, 'Technicien(ne) de laboratoire', (select id from departments where clinic_id = p_clinic and code = 'LAB'), 'cdd', 1, current_date + 35);
  insert into appraisals (clinic_id, employee_id, year, evaluator_id, objectives_review, next_objectives, rating, training_needs, evaluator_signed_at)
    select p_clinic, e.id, extract(year from current_date)::int, (select id from profiles where clinic_id = p_clinic and role = 'rh' limit 1),
      'Objectifs de l''année atteints ; bonne implication dans le service', 'Encadrer les nouveaux arrivants', 'tres_bien', 'Formation aux gestes d''urgence', now() - interval '10 days'
    from employees e where e.clinic_id = p_clinic and e.status = 'actif' order by e.hire_date limit 6;
  select id into sup from profiles where clinic_id = p_clinic and role = 'medecin' and active order by created_at limit 1;
  for i in 1..6 loop
    insert into trainees (clinic_id, full_name, kind, school, level, department_id, supervisor_id, starts_on, ends_on)
    values (p_clinic, (array['Mame Diarra Ndiaye','Serigne Mbacké Sy','Rokhaya Thiam','Pape Modou Gueye','Fatoumata Camara','Lamine Diatta'])[i],
      (array['interne','interne','externe','etudiant_infirmier','etudiant_sage_femme','resident'])[i], (array['Faculté de médecine (UCAD)','Faculté de médecine (UCAD)','Faculté de médecine (UCAD)','ENDSS','ENDSS','DES de pédiatrie'])[i],
      (array['5e année','6e année','4e année','2e année','3e année','2e année du DES'])[i],
      (select id from departments where clinic_id = p_clinic and code = (array['MI','CGD','PED','MI','GYN','PED'])[i]), sup, current_date - 30 * i, current_date + 90 - 10 * i)
    returning id into t;
    if i <= 2 then
      insert into trainee_duties (clinic_id, trainee_id, duty_date, kind, department_id) select p_clinic, t, current_date + g, 'garde', (select id from departments where clinic_id = p_clinic and code = 'URG') from generate_series(i, 20, 4) g on conflict do nothing;
    end if;
  end loop;
  return 1;
end $$;
revoke execute on function seed_demo_hr_more(uuid) from public, anon, authenticated;
grant execute on function seed_demo_hr_more(uuid) to service_role;
select seed_demo_hr_more(id) from clinics where is_demo;
