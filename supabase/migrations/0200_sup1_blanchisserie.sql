-- Lot SUP1 : blanchisserie et lingerie. Articles de linge, dotations par service, collecte du linge sale (poids,
-- linge infectieux à part), livraisons de linge propre, rebuts, cycles de lavage tracés. Les exigences de
-- désinfection (température, durée) et le coût au kilo sont saisis par l'établissement : aucun seuil imposé. Rejouable.
create table if not exists linen_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 2),
  category text not null check (category in ('literie','tenue_patient','tenue_personnel','bloc','autre')),
  unit_weight_g integer check (unit_weight_g between 1 and 20000),
  unit_cost integer check (unit_cost >= 0),
  active boolean not null default true,
  unique (clinic_id, name)
);
create table if not exists linen_allocations (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  department_id uuid not null references departments(id) on delete cascade,
  item_id uuid not null references linen_items(id) on delete cascade,
  par_level integer not null check (par_level >= 0),
  primary key (department_id, item_id)
);
create table if not exists linen_movements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('collecte','livraison','rebut','achat')),
  department_id uuid references departments(id) on delete set null,
  item_id uuid references linen_items(id) on delete set null,
  quantity integer check (quantity > 0),
  bags integer check (bags >= 0),
  weight_kg numeric(8,1) check (weight_kg >= 0),
  category text check (category in ('normal','souille','infectieux')),
  reason text,
  at timestamptz not null default now(),
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  check (kind <> 'collecte' or (weight_kg > 0 and category is not null and department_id is not null)),
  check (kind = 'collecte' or (item_id is not null and quantity is not null)),
  check (kind <> 'rebut' or length(trim(coalesce(reason, ''))) >= 3)
);
create table if not exists wash_cycles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  machine text not null,
  program text,
  category text not null check (category in ('normal','souille','infectieux')),
  load_kg numeric(6,1) not null check (load_kg > 0),
  temperature_c numeric(4,1) not null check (temperature_c between 0 and 100),
  duration_min integer not null check (duration_min between 1 and 600),
  compliant boolean,
  started_at timestamptz not null default now(),
  operator uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists laundry_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  min_temp_c numeric(4,1), min_duration_min integer,
  infectious_min_temp_c numeric(4,1), infectious_min_duration_min integer,
  cost_per_kg integer check (cost_per_kg >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists linen_movements_c on linen_movements (clinic_id, at desc);
create index if not exists wash_cycles_c on wash_cycles (clinic_id, started_at desc);
do $$ declare t text; begin
  foreach t in array array['linen_items','linen_allocations','linen_movements','wash_cycles','laundry_settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats'',''direction'',''qualite'',''infirmier''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- le service de soins déclare lui-même son linge sale à collecter
drop policy if exists linen_movements_collect on linen_movements;
create policy linen_movements_collect on linen_movements for insert with check (clinic_id = (select current_clinic_id()) and kind = 'collecte' and has_role('infirmier'));

-- Conformité d'un cycle selon les exigences saisies par l'établissement (inconnue tant qu'elles ne le sont pas).
create or replace function wash_cycles_compliance() returns trigger language plpgsql security definer set search_path = public as $$
declare s laundry_settings; t numeric; d integer;
begin
  select * into s from laundry_settings where clinic_id = new.clinic_id;
  t := case when new.category = 'infectieux' then coalesce(s.infectious_min_temp_c, s.min_temp_c) else s.min_temp_c end;
  d := case when new.category = 'infectieux' then coalesce(s.infectious_min_duration_min, s.min_duration_min) else s.min_duration_min end;
  new.compliant := case when t is null and d is null then null else (t is null or new.temperature_c >= t) and (d is null or new.duration_min >= d) end;
  return new;
end $$;
drop trigger if exists wash_cycles_compliance on wash_cycles;
create trigger wash_cycles_compliance before insert or update on wash_cycles for each row execute function wash_cycles_compliance();

-- Journées d'hospitalisation sur une période (pour les ratios par journée).
create or replace function patient_days(p_from date, p_to date) returns numeric
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(greatest(0, extract(epoch from (least(coalesce(discharged_at, now()), (p_to + 1)::timestamptz) - greatest(admitted_at, p_from::timestamptz))) / 86400)), 0)::numeric(12,1)
  from admissions where clinic_id = (select current_clinic_id()) and admitted_at < (p_to + 1)::timestamptz and coalesce(discharged_at, now()) > p_from::timestamptz
$$;
grant execute on function patient_days(date, date) to authenticated;

create or replace function seed_demo_laundry(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare d record; i integer; n integer := 0; it uuid; drap uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from linen_items where clinic_id = p_clinic) then return 0; end if;
  insert into linen_items (clinic_id, name, category, unit_weight_g, unit_cost) values
    (p_clinic, 'Drap', 'literie', 700, 6000), (p_clinic, 'Alèse', 'literie', 300, 3500), (p_clinic, 'Taie d''oreiller', 'literie', 150, 1500), (p_clinic, 'Couverture', 'literie', 1500, 12000),
    (p_clinic, 'Chemise de patient', 'tenue_patient', 250, 4000), (p_clinic, 'Tenue de bloc (haut et pantalon)', 'bloc', 450, 9000), (p_clinic, 'Champ opératoire', 'bloc', 400, 7500), (p_clinic, 'Blouse du personnel', 'tenue_personnel', 400, 8000);
  insert into laundry_settings (clinic_id, min_temp_c, min_duration_min, infectious_min_temp_c, infectious_min_duration_min, cost_per_kg) values (p_clinic, 60, 30, 80, 15, 450) on conflict do nothing;
  select id into drap from linen_items where clinic_id = p_clinic and name = 'Drap';
  for d in select dep.id, dep.code from departments dep where dep.clinic_id = p_clinic and exists (select 1 from wards w where w.department_id = dep.id) limit 12 loop
    insert into linen_allocations (clinic_id, department_id, item_id, par_level) select p_clinic, d.id, li.id, case li.category when 'literie' then 40 when 'tenue_patient' then 25 else 10 end from linen_items li where li.clinic_id = p_clinic and li.category in ('literie','tenue_patient') on conflict do nothing;
    for i in 1..30 loop
      insert into linen_movements (clinic_id, kind, department_id, weight_kg, bags, category, at) values
        (p_clinic, 'collecte', d.id, 8 + (abs(hashtext(d.code || i)) % 15), 2 + (abs(hashtext(d.code || i)) % 3), case when i % 9 = 0 then 'infectieux' when i % 4 = 0 then 'souille' else 'normal' end, now() - make_interval(days => i, hours => 3));
      insert into linen_movements (clinic_id, kind, department_id, item_id, quantity, at) values (p_clinic, 'livraison', d.id, drap, 10 + (abs(hashtext(d.code || i || 'l')) % 10), now() - make_interval(days => i, hours => -4));
      n := n + 2;
    end loop;
  end loop;
  for i in 1..60 loop
    insert into wash_cycles (clinic_id, machine, program, category, load_kg, temperature_c, duration_min, started_at)
    values (p_clinic, case when i % 2 = 0 then 'Laveuse-essoreuse 1 (60 kg)' else 'Laveuse-essoreuse 2 (40 kg)' end, case when i % 7 = 0 then 'Linge infectieux' else 'Linge hôtelier' end,
      case when i % 7 = 0 then 'infectieux' else 'normal' end, 30 + (i % 25), case when i % 7 = 0 then 80 else case when i = 23 then 55 else 60 end end, case when i % 7 = 0 then 20 else 35 end, now() - make_interval(hours => i * 11));
  end loop;
  insert into linen_movements (clinic_id, kind, item_id, quantity, reason, at) values (p_clinic, 'rebut', drap, 12, 'Draps déchirés ou tachés', now() - interval '9 days');
  return n;
end $$;
revoke execute on function seed_demo_laundry(uuid) from public, anon, authenticated;
grant execute on function seed_demo_laundry(uuid) to service_role;
select seed_demo_laundry(id) from clinics where is_demo;
