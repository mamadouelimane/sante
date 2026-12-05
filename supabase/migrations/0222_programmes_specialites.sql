-- Programmes de soins des spécialités, sur le modèle de l'ophtalmologie :
--  * suivis de maladies chroniques avec des cibles fixées par le médecin pour chaque patient (hypertension, diabète, VIH…),
--  * parcours d'interventions jusqu'au résultat, avec les complications (amygdalectomie, prothèse de hanche, fistule…),
--  * dépistages d'une population (le dépistage se calcule à partir du dossier : pas de table).
-- Les programmes eux-mêmes sont décrits dans l'application (src/lib/care-programs.ts) ; ces tables en gardent les données.
-- Aucune cible n'est imposée : chaque cible est fixée patient par patient par le médecin.

create table if not exists care_followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  program text not null check (program ~ '^[a-z0-9_]{2,40}$'),
  targets jsonb not null default '{}',
  treatment text,
  follow_months int not null default 3 check (follow_months between 1 and 24),
  active boolean not null default true,
  closed_reason text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists care_followups_active on care_followups (patient_id, program) where active;
create index if not exists care_followups_program on care_followups (clinic_id, program) where active;

create table if not exists care_measures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  followup_id uuid not null references care_followups(id) on delete cascade,
  measured_on date not null default current_date,
  values jsonb not null check (jsonb_typeof(values) = 'object' and values <> '{}'),
  note text,
  measured_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (measured_on <= current_date)
);
create index if not exists care_measures_followup on care_measures (followup_id, measured_on desc);

create table if not exists care_procedures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  program text not null check (program ~ '^[a-z0-9_]{2,40}$'),
  side text,
  pre_value numeric,
  technique text,
  procedure_on date,
  operator_id uuid references profiles(id) on delete set null,
  complications text[] not null default '{}',
  outcome_value numeric,
  outcome_choice text,
  outcome_on date,
  status text not null default 'en_attente' check (status in ('en_attente', 'realise', 'resultat', 'annule')),
  notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (status not in ('realise', 'resultat') or procedure_on is not null),
  check (status <> 'resultat' or (outcome_on is not null and (outcome_value is not null or outcome_choice is not null))),
  check (outcome_on is null or procedure_on is null or outcome_on >= procedure_on),
  check (procedure_on is null or procedure_on <= current_date + 1)
);
create index if not exists care_procedures_program on care_procedures (clinic_id, program, status);

-- la mesure appartient au même établissement que le suivi
create or replace function care_measures_before() returns trigger language plpgsql security definer set search_path = public as $$
declare f care_followups;
begin
  select * into f from care_followups where id = new.followup_id;
  if f.id is null or f.clinic_id <> new.clinic_id then raise exception 'Suivi introuvable'; end if;
  if not f.active then raise exception 'Ce suivi est clos'; end if;
  return new;
end $$;
drop trigger if exists care_measures_before on care_measures;
create trigger care_measures_before before insert on care_measures for each row execute function care_measures_before();

do $$ declare t text; begin
  foreach t in array array['care_followups', 'care_measures', 'care_procedures'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- démonstration
create or replace function seed_demo_care_programs(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; doc uuid; f uuid; i int;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from care_followups where clinic_id = p_clinic) then return 0; end if;
  select id into doc from profiles where clinic_id = p_clinic and role = 'medecin' and active order by email limit 1;
  -- suivis : hypertendus et diabétiques déjà au dossier
  for r in select distinct on (d.patient_id) d.patient_id, d.code from diagnoses d join patients p on p.id = d.patient_id
           where d.clinic_id = p_clinic and d.status = 'actif' and p.deceased_at is null and not p.confidential and (d.code like 'I10%' or d.code like 'E11%') limit 24 loop
    insert into care_followups(clinic_id, patient_id, program, targets, treatment, follow_months, created_by)
      values (p_clinic, r.patient_id, case when r.code like 'I10%' then 'hta' else 'diabete' end,
              case when r.code like 'I10%' then '{"pas":140,"pad":90}'::jsonb else '{"hba1c":7}'::jsonb end,
              case when r.code like 'I10%' then 'Amlodipine 5 mg' else 'Metformine 1 g matin et soir' end, 3, doc)
      on conflict do nothing returning id into f;
    if f is not null then
      for i in 0..2 loop
        insert into care_measures(clinic_id, followup_id, measured_on, values, measured_by)
          values (p_clinic, f, current_date - (30 + i * 90 + (n % 5) * 20),
                  case when r.code like 'I10%' then jsonb_build_object('pas', 128 + ((n + i) % 5) * 8, 'pad', 78 + ((n + i) % 4) * 5)
                       else jsonb_build_object('hba1c', 6.4 + ((n + i) % 5) * 0.6) end, doc);
      end loop;
      n := n + 1;
    end if;
  end loop;
  -- parcours : quelques amygdalectomies, prothèses de hanche et cures de hernie
  for r in select z.id, row_number() over (order by z.id) k from (select id from patients where clinic_id = p_clinic and deceased_at is null and not confidential order by id offset 30 limit 18) z loop
    insert into care_procedures(clinic_id, patient_id, program, side, technique, procedure_on, operator_id, complications, outcome_choice, outcome_on, status, created_by)
      values (p_clinic, r.id, (array['amygdalectomie', 'prothese_hanche', 'hernie'])[1 + (r.k % 3)::int],
              case (r.k % 3)::int when 1 then (array['droite', 'gauche'])[1 + (r.k % 2)::int] when 2 then 'droite' end,
              (array['dissection', 'pth', 'lichtenstein'])[1 + (r.k % 3)::int],
              case when r.k <= 15 then current_date - (r.k * 8)::int end, case when r.k <= 15 then doc end,
              case when r.k in (4, 11) then array[(array['hemorragie_secondaire', 'luxation', 'hematome'])[1 + (r.k % 3)::int]] else '{}' end,
              case when r.k <= 12 then (array[(array['simples', 'autonome', 'gueri'])[1 + (r.k % 3)::int], (array['hemorragie', 'aide', 'douleur'])[1 + (r.k % 3)::int]])[case when r.k in (4, 11) then 2 else 1 end] end,
              case when r.k <= 12 then current_date - (r.k * 8)::int + least(30, (r.k * 8)::int) end,
              case when r.k <= 12 then 'resultat' when r.k <= 15 then 'realise' else 'en_attente' end, doc);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_care_programs(uuid) from public, anon, authenticated;
grant execute on function seed_demo_care_programs(uuid) to service_role;
select seed_demo_care_programs(id) from clinics where is_demo;

-- dépistage : population repérée dans le dossier et date du dernier examen attendu
create or replace function care_screening(p_icd text[], p_min_age int, p_max_age int, p_max_age_months int, p_sex text,
  p_forms text[], p_form_fields text[], p_lab text[], p_imaging text[])
returns table(patient_id uuid, first_name text, last_name text, file_number text, phone text, birth_date date, last_done date)
language sql stable security definer set search_path = public as $$
  with c as (select (select current_clinic_id()) id),
  pop as (
    select p.id, p.first_name, p.last_name, p.file_number, p.phone, p.birth_date
    from patients p, c
    where p.clinic_id = c.id and p.deceased_at is null and not p.confidential
      and has_role('admin', 'medecin', 'infirmier', 'direction')
      and (p_sex is null or p.sex = p_sex)
      and (p_min_age is null or p.birth_date <= current_date - make_interval(years => p_min_age))
      and (p_max_age is null or p.birth_date > current_date - make_interval(years => p_max_age + 1))
      and (p_max_age_months is null or p.birth_date > current_date - make_interval(months => p_max_age_months))
      and (p_min_age is null and p_max_age is null and p_max_age_months is null or p.birth_date is not null)
      and (coalesce(cardinality(p_icd), 0) = 0 or exists (select 1 from diagnoses d where d.patient_id = p.id and d.status = 'actif' and d.code like any (select x || '%' from unnest(p_icd) x)))
    limit 5000
  )
  select pop.id, pop.first_name, pop.last_name, pop.file_number, pop.phone, pop.birth_date,
    greatest(
      (select max(e.created_at)::date from specialty_exams e join unnest(p_forms, p_form_fields) as f(form, field) on f.form = e.form
        where e.patient_id = pop.id and (coalesce(f.field, '') = '' or coalesce(e.data ->> f.field, '') <> '')),
      (select max(r.validated_at)::date from lab_orders o join lab_order_items i on i.order_id = o.id join lab_results r on r.order_id = o.id
        where o.patient_id = pop.id and r.validated_at is not null and coalesce(cardinality(p_lab), 0) > 0 and i.test_name ilike any (p_lab)),
      (select max(coalesce(io.performed_at, io.created_at))::date from imaging_orders io
        where io.patient_id = pop.id and io.status in ('realisee', 'validee') and coalesce(cardinality(p_imaging), 0) > 0 and io.exam_name ilike any (p_imaging))
    )
  from pop;
$$;
revoke execute on function care_screening(text[], int, int, int, text, text[], text[], text[], text[]) from public, anon;
grant execute on function care_screening(text[], int, int, int, text, text[], text[], text[], text[]) to authenticated;
