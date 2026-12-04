-- Lots SUP3 et SUP4 : déchets d'activités de soins (production par service et par filière, entreposage, enlèvements
-- avec bordereau de suivi) et consommation de solution hydroalcoolique par service (litres pour 1 000 journées
-- d'hospitalisation). Délai d'entreposage et objectif fixés par l'établissement. Rejouable.
create table if not exists waste_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  max_storage_hours integer check (max_storage_hours between 1 and 2000),
  sha_target_l_per_1000 numeric(6,1) check (sha_target_l_per_1000 >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists waste_removals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  removed_at timestamptz not null default now(),
  provider text not null check (length(trim(provider)) >= 2),
  manifest_no text not null check (length(trim(manifest_no)) >= 2),
  treatment text not null check (treatment in ('incineration','banalisation','enfouissement','autre')),
  streams text[] not null,
  total_kg numeric(10,1) not null default 0,
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists waste_productions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  department_id uuid not null references departments(id) on delete cascade,
  stream text not null check (stream in ('dasri','piquants','anatomiques','chimiques','medicaments','daom')),
  containers integer check (containers >= 0),
  weight_kg numeric(8,1) not null check (weight_kg > 0),
  recorded_at timestamptz not null default now(),
  removal_id uuid references waste_removals(id) on delete set null,
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists sha_consumption (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  department_id uuid not null references departments(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  liters numeric(8,2) not null check (liters >= 0),
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  primary key (department_id, month)
);
create index if not exists waste_productions_open on waste_productions (clinic_id, recorded_at) where removal_id is null;
do $$ declare t text; begin
  foreach t in array array['waste_settings','waste_removals','waste_productions','sha_consumption'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite'',''direction'',''infirmier'',''pharmacie''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- les services déclarent leur production de déchets
drop policy if exists waste_productions_service on waste_productions;
create policy waste_productions_service on waste_productions for insert with check (clinic_id = (select current_clinic_id()) and has_role('infirmier','pharmacie'));

-- Enlèvement : rattache toutes les productions en attente des filières enlevées et totalise le poids.
create or replace function record_waste_removal(p_provider text, p_manifest text, p_treatment text, p_streams text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := (select current_clinic_id()); r uuid; kg numeric;
begin
  if not has_role('admin','technique','qualite') then raise exception 'Réservé à l''hygiène et aux services techniques'; end if;
  if coalesce(array_length(p_streams, 1), 0) = 0 then raise exception 'Choisissez au moins une filière'; end if;
  if not exists (select 1 from waste_productions where clinic_id = c and removal_id is null and stream = any(p_streams)) then raise exception 'Aucun déchet en attente pour ces filières'; end if;
  insert into waste_removals (clinic_id, provider, manifest_no, treatment, streams) values (c, p_provider, p_manifest, p_treatment, p_streams) returning id into r;
  update waste_productions set removal_id = r where clinic_id = c and removal_id is null and stream = any(p_streams);
  select sum(weight_kg) into kg from waste_productions where removal_id = r;
  update waste_removals set total_kg = kg where id = r;
  return r;
end $$;
grant execute on function record_waste_removal(text, text, text, text[]) to authenticated;

-- Journées d'hospitalisation par service sur une période.
create or replace function department_patient_days(p_from date, p_to date) returns table (department_id uuid, days numeric)
language sql stable security invoker set search_path = public as $$
  select w.department_id, sum(greatest(0, extract(epoch from (least(coalesce(a.discharged_at, now()), (p_to + 1)::timestamptz) - greatest(a.admitted_at, p_from::timestamptz))) / 86400))::numeric(12,1)
  from admissions a join wards w on w.id = a.ward_id
  where a.clinic_id = (select current_clinic_id()) and w.department_id is not null and a.admitted_at < (p_to + 1)::timestamptz and coalesce(a.discharged_at, now()) > p_from::timestamptz
  group by w.department_id
$$;
grant execute on function department_patient_days(date, date) to authenticated;

create or replace function seed_demo_waste(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare d record; i integer; n integer := 0; m integer; r uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from waste_productions where clinic_id = p_clinic) then return 0; end if;
  insert into waste_settings (clinic_id, max_storage_hours, sha_target_l_per_1000) values (p_clinic, 72, 20) on conflict do nothing;
  for d in select dep.id, dep.code from departments dep where dep.clinic_id = p_clinic and exists (select 1 from wards w where w.department_id = dep.id) limit 12 loop
    for i in 0..20 loop
      insert into waste_productions (clinic_id, department_id, stream, containers, weight_kg, recorded_at) values
        (p_clinic, d.id, 'dasri', 1 + (abs(hashtext(d.code || i)) % 3), 3 + (abs(hashtext(d.code || i)) % 8), now() - make_interval(days => i, hours => 2)),
        (p_clinic, d.id, 'piquants', 1, 0.5 + (abs(hashtext(d.code || i || 'p')) % 3) / 2.0, now() - make_interval(days => i, hours => 3)),
        (p_clinic, d.id, 'daom', 2, 8 + (abs(hashtext(d.code || i || 'o')) % 10), now() - make_interval(days => i, hours => 4));
      n := n + 3;
    end loop;
    for m in 0..5 loop
      insert into sha_consumption (clinic_id, department_id, month, liters) values (p_clinic, d.id, (date_trunc('month', current_date) - make_interval(months => m))::date, 4 + (abs(hashtext(d.code || m)) % 12)) on conflict do nothing;
    end loop;
  end loop;
  -- enlèvements passés tous les 2 jours (les déchets des dernières 80 heures restent en attente)
  for i in reverse 20..4 by 2 loop
    insert into waste_removals (clinic_id, removed_at, provider, manifest_no, treatment, streams) values (p_clinic, now() - make_interval(days => i - 1), 'Prestataire de collecte (fictif)', 'BSD-' || to_char(current_date - i, 'YYMMDD'), 'incineration', array['dasri','piquants']) returning id into r;
    update waste_productions set removal_id = r where clinic_id = p_clinic and removal_id is null and stream in ('dasri','piquants') and recorded_at < now() - make_interval(days => i - 1);
    update waste_removals set total_kg = coalesce((select sum(weight_kg) from waste_productions where removal_id = r), 0) where id = r;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_waste(uuid) from public, anon, authenticated;
grant execute on function seed_demo_waste(uuid) to service_role;
select seed_demo_waste(id) from clinics where is_demo;
