-- PRO15 : patrimoine immobilier : bâtiments, locaux et surfaces, affectation aux services, état, travaux
-- (budget, dépenses, avancement, entreprise). Données de démonstration indicatives.

create table if not exists re_buildings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  code text not null check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  site text,
  built_year integer check (built_year between 1800 and 2100),
  levels integer check (levels between 1 and 100),
  ownership text not null default 'propriete' check (ownership in ('propriete', 'location', 'mise_a_disposition')),
  condition text not null default 'bon' check (condition in ('bon', 'moyen', 'degrade', 'vetuste')),
  notes text,
  unique (clinic_id, code)
);
create table if not exists re_premises (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  building_id uuid not null references re_buildings(id) on delete cascade,
  code text not null check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  level text,
  kind text not null default 'soins' check (kind in ('soins', 'hebergement', 'bloc', 'plateau_technique', 'consultation', 'bureau', 'technique', 'stockage', 'circulation', 'sanitaire', 'autre')),
  area_m2 numeric(8,2) not null check (area_m2 > 0),
  department_id uuid references departments(id) on delete set null,
  status text not null default 'en_service' check (status in ('en_service', 'en_travaux', 'ferme', 'vacant')),
  unique (building_id, code)
);
create table if not exists re_works (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null,
  building_id uuid references re_buildings(id) on delete set null,
  premise_id uuid references re_premises(id) on delete set null,
  title text not null check (length(trim(title)) > 0),
  kind text not null default 'rehabilitation' check (kind in ('construction', 'extension', 'rehabilitation', 'mise_aux_normes', 'entretien', 'amenagement')),
  contractor text,
  budget integer not null default 0 check (budget >= 0),
  spent integer not null default 0 check (spent >= 0),
  funding text,
  planned_start date, planned_end date, actual_end date,
  progress integer not null default 0 check (progress between 0 and 100),
  status text not null default 'projet' check (status in ('projet', 'en_cours', 'suspendu', 'receptionne', 'abandonne')),
  notes text,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, number),
  check (planned_end is null or planned_start is null or planned_end >= planned_start)
);

create or replace function re_works_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'TRV-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'travaux')::text, 3, '0');
  else
    new.number := old.number;
    if old.status in ('receptionne', 'abandonne') and new.status <> old.status then raise exception 'Chantier clos.'; end if;
  end if;
  if new.status = 'receptionne' then new.progress := 100; new.actual_end := coalesce(new.actual_end, current_date); end if;
  return new;
end $$;
drop trigger if exists re_works_before on re_works;
create trigger re_works_before before insert or update on re_works for each row execute function re_works_before();

-- un local passe en travaux pendant le chantier qui le concerne, et revient en service à la réception
create or replace function re_works_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.premise_id is null then return null; end if;
  if new.status = 'en_cours' then update re_premises set status = 'en_travaux' where id = new.premise_id and status = 'en_service';
  elsif new.status in ('receptionne', 'abandonne') then update re_premises set status = 'en_service' where id = new.premise_id and status = 'en_travaux';
  end if;
  return null;
end $$;
drop trigger if exists re_works_after on re_works;
create trigger re_works_after after insert or update of status on re_works for each row execute function re_works_after();

do $$ declare t text; begin
  foreach t in array array['re_buildings', 're_premises', 're_works'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'', ''comptable'', ''achats'', ''qualite''))', t || '_read', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;

create or replace function seed_demo_real_estate(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; c uuid; d uuid; dep record; i integer := 0; v_prem uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from re_buildings where clinic_id = p_clinic) then return 0; end if;
  insert into re_buildings(clinic_id, code, name, site, built_year, levels, condition) values (p_clinic, 'A', 'Bâtiment principal (urgences, bloc, réanimation)', 'Site principal', 1998, 3, 'moyen') returning id into a;
  insert into re_buildings(clinic_id, code, name, site, built_year, levels, condition) values (p_clinic, 'B', 'Pavillon d''hospitalisation', 'Site principal', 2006, 2, 'bon') returning id into b;
  insert into re_buildings(clinic_id, code, name, site, built_year, levels, condition) values (p_clinic, 'C', 'Pavillon mère-enfant', 'Site principal', 2015, 2, 'bon') returning id into c;
  insert into re_buildings(clinic_id, code, name, site, built_year, levels, condition) values (p_clinic, 'T', 'Bâtiment technique et logistique', 'Site principal', 1985, 1, 'degrade') returning id into d;
  for dep in select id, name, code from departments where clinic_id = p_clinic and active order by sort, name limit 18 loop
    i := i + 1;
    insert into re_premises(clinic_id, building_id, code, name, level, kind, area_m2, department_id)
      values (p_clinic, case when i % 3 = 0 then c when i % 3 = 1 then b else a end, coalesce(dep.code, 'L' || i) || '-' || i, dep.name, case when i % 2 = 0 then 'R+1' else 'RDC' end,
        case when i % 4 = 0 then 'consultation' else 'hebergement' end, 120 + (i * 37) % 380, dep.id);
  end loop;
  insert into re_premises(clinic_id, building_id, code, name, level, kind, area_m2) values
    (p_clinic, a, 'BLOC', 'Bloc opératoire (4 salles)', 'R+1', 'bloc', 640), (p_clinic, a, 'URG', 'Accueil des urgences', 'RDC', 'soins', 420),
    (p_clinic, d, 'BUA', 'Blanchisserie', 'RDC', 'technique', 260), (p_clinic, d, 'CUI', 'Cuisine centrale', 'RDC', 'technique', 310),
    (p_clinic, d, 'MAG', 'Magasin central', 'RDC', 'stockage', 380), (p_clinic, a, 'ADM', 'Direction et administration', 'R+2', 'bureau', 290);
  select id into v_prem from re_premises where building_id = d and code = 'CUI';
  insert into re_works(clinic_id, number, building_id, premise_id, title, kind, contractor, budget, spent, funding, planned_start, planned_end, progress, status) values
    (p_clinic, '', d, v_prem, 'Réfection de la cuisine centrale et mise aux normes d''hygiène', 'mise_aux_normes', 'Entreprise de BTP (démo)', 85000000, 41000000, 'Budget d''investissement', current_date - 60, current_date + 45, 55, 'en_cours'),
    (p_clinic, '', a, null, 'Étanchéité de la toiture du bâtiment A', 'rehabilitation', 'Entreprise d''étanchéité (démo)', 32000000, 0, 'Budget d''entretien', current_date + 30, current_date + 75, 0, 'projet'),
    (p_clinic, '', c, null, 'Extension de la néonatalogie (8 berceaux)', 'extension', 'Entreprise de BTP (démo)', 210000000, 210000000, 'Partenaire technique et financier', current_date - 400, current_date - 60, 100, 'receptionne');
  return 1;
end $$;
revoke execute on function seed_demo_real_estate(uuid) from public, anon, authenticated;
grant execute on function seed_demo_real_estate(uuid) to service_role;
select seed_demo_real_estate(id) from clinics where is_demo;
