-- Lot TEC3 : énergie et fluides. Compteurs (électricité, eau, carburant, oxygène…) relevés par index ou par
-- quantités consommées, coût unitaire fixé par l'établissement ; journal des coupures de courant et du démarrage
-- du groupe électrogène. Rejouable.
create table if not exists utility_meters (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 2),
  kind text not null check (kind in ('electricite','eau','carburant','oxygene','gaz','autre')),
  unit text not null check (length(trim(unit)) between 1 and 10),
  mode text not null default 'index' check (mode in ('index','quantite')),
  unit_cost numeric(12,2) check (unit_cost >= 0),
  location text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists meter_readings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  meter_id uuid not null references utility_meters(id) on delete cascade,
  read_on date not null,
  value numeric(14,2) not null check (value >= 0),
  note text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (meter_id, read_on)
);
create table if not exists power_outages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  started_at timestamptz not null,
  ended_at timestamptz,
  scope text not null default 'general' check (scope in ('general','partielle')),
  generator_started boolean,
  generator_delay_s integer check (generator_delay_s between 0 and 3600),
  cause text,
  notes text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);
create index if not exists meter_readings_m on meter_readings (meter_id, read_on);
create index if not exists power_outages_c on power_outages (clinic_id, started_at desc);
do $$ declare t text; begin
  foreach t in array array['utility_meters','meter_readings','power_outages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''direction'',''comptable''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Un index ne peut pas baisser (sauf remplacement du compteur noté en remarque).
create or replace function meter_readings_check() returns trigger language plpgsql security definer set search_path = public as $$
declare m utility_meters; prev numeric; nxt numeric;
begin
  select * into m from utility_meters where id = new.meter_id;
  if m.mode = 'index' and coalesce(new.note, '') not ilike '%remplac%' then
    select value into prev from meter_readings where meter_id = new.meter_id and read_on < new.read_on order by read_on desc limit 1;
    select value into nxt from meter_readings where meter_id = new.meter_id and read_on > new.read_on order by read_on limit 1;
    if prev is not null and new.value < prev then raise exception 'Index inférieur au relevé précédent (%) : vérifiez, ou indiquez « compteur remplacé » en remarque', prev; end if;
    if nxt is not null and new.value > nxt then raise exception 'Index supérieur au relevé suivant (%)', nxt; end if;
  end if;
  return new;
end $$;
drop trigger if exists meter_readings_check on meter_readings;
create trigger meter_readings_check before insert or update on meter_readings for each row execute function meter_readings_check();

-- Consommation par compteur et par mois (différence d'index, ou somme des quantités).
create or replace function meter_monthly(p_from date, p_to date)
returns table (meter_id uuid, month date, consumption numeric)
language sql stable security invoker set search_path = public as $$
  with r as (
    select m.id as meter_id, m.mode, x.read_on, x.value,
      x.value - lag(x.value) over (partition by m.id order by x.read_on) as delta
    from utility_meters m join meter_readings x on x.meter_id = m.id
    where m.clinic_id = (select current_clinic_id())
  )
  select meter_id, date_trunc('month', read_on)::date, sum(case when mode = 'index' then greatest(coalesce(delta, 0), 0) else value end)
  from r where read_on between p_from and p_to group by 1, 2 order by 1, 2
$$;
grant execute on function meter_monthly(date, date) to authenticated;

-- Démonstration : quatre compteurs sur 12 mois et des coupures de courant (valeurs fictives).
create or replace function seed_demo_energy(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare m uuid; i integer; v numeric; n integer := 0; t timestamptz;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from utility_meters where clinic_id = p_clinic) then return 0; end if;
  insert into utility_meters (clinic_id, name, kind, unit, mode, unit_cost, location) values (p_clinic, 'Compteur électrique principal', 'electricite', 'kWh', 'index', 120, 'Poste de livraison') returning id into m;
  v := 1250000;
  for i in reverse 12..0 loop v := v + 52000 + (abs(hashtext(m::text || i)) % 9000); insert into meter_readings (clinic_id, meter_id, read_on, value) values (p_clinic, m, (date_trunc('month', current_date) - make_interval(months => i))::date, v); n := n + 1; end loop;
  insert into utility_meters (clinic_id, name, kind, unit, mode, unit_cost, location) values (p_clinic, 'Compteur d''eau', 'eau', 'm³', 'index', 750, 'Entrée principale') returning id into m;
  v := 84000;
  for i in reverse 12..0 loop v := v + 2600 + (abs(hashtext(m::text || i)) % 700); insert into meter_readings (clinic_id, meter_id, read_on, value) values (p_clinic, m, (date_trunc('month', current_date) - make_interval(months => i))::date, v); n := n + 1; end loop;
  insert into utility_meters (clinic_id, name, kind, unit, mode, unit_cost, location) values (p_clinic, 'Gasoil du groupe électrogène', 'carburant', 'L', 'quantite', 800, 'Local du groupe') returning id into m;
  for i in reverse 12..1 loop insert into meter_readings (clinic_id, meter_id, read_on, value, note) values (p_clinic, m, (date_trunc('month', current_date) - make_interval(months => i) + interval '27 days')::date, 400 + (abs(hashtext(m::text || i)) % 900), 'Consommation du mois'); n := n + 1; end loop;
  insert into utility_meters (clinic_id, name, kind, unit, mode, unit_cost, location) values (p_clinic, 'Oxygène médical (bouteilles B50)', 'oxygene', 'bouteilles', 'quantite', 25000, 'Centrale d''oxygène') returning id into m;
  for i in reverse 12..1 loop insert into meter_readings (clinic_id, meter_id, read_on, value, note) values (p_clinic, m, (date_trunc('month', current_date) - make_interval(months => i) + interval '27 days')::date, 60 + (abs(hashtext(m::text || i)) % 40), 'Bouteilles consommées'); n := n + 1; end loop;
  for i in 1..18 loop
    t := now() - make_interval(days => (abs(hashtext(p_clinic::text || i)) % 170) + 2, hours => abs(hashtext(i || 'h')) % 20);
    insert into power_outages (clinic_id, started_at, ended_at, scope, generator_started, generator_delay_s, cause)
    values (p_clinic, t, t + make_interval(mins => 5 + (abs(hashtext(i || 'd')) % 180)), case when i % 5 = 0 then 'partielle' else 'general' end,
      i % 9 <> 0, case when i % 9 <> 0 then 8 + (abs(hashtext(i || 'g')) % 40) end, case when i % 3 = 0 then 'Délestage du réseau' else 'Coupure du réseau' end);
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_energy(uuid) from public, anon, authenticated;
grant execute on function seed_demo_energy(uuid) to service_role;
select seed_demo_energy(id) from clinics where is_demo;
