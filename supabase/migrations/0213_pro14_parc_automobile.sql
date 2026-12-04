-- PRO14 : parc automobile et ambulances. Les ambulances du SAMU existent (régulation, disponibilité) ;
-- ajout de la gestion du parc : véhicules, conducteurs et permis, ordres de mission et kilométrage,
-- carburant et consommation, entretiens, échéances d'assurance et de visite technique.

create table if not exists vehicles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  plate text not null check (length(trim(plate)) > 0),
  kind text not null default 'service' check (kind in ('ambulance', 'service', 'liaison', 'utilitaire', 'moto', 'autre')),
  brand text, model text, year integer check (year between 1950 and 2100),
  fuel text not null default 'gasoil' check (fuel in ('gasoil', 'essence', 'electrique', 'hybride')),
  ambulance_id uuid references ambulances(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  odometer integer not null default 0 check (odometer >= 0),
  insurance_until date, inspection_until date,
  service_every_km integer check (service_every_km > 0),
  last_service_km integer,
  status text not null default 'disponible' check (status in ('disponible', 'en_mission', 'en_panne', 'reforme')),
  notes text,
  created_at timestamptz not null default now(),
  unique (clinic_id, plate)
);
create table if not exists vehicle_drivers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  employee_id uuid references employees(id) on delete set null,
  phone text, license_number text, license_categories text, license_until date,
  active boolean not null default true
);
create table if not exists vehicle_trips (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  driver_id uuid references vehicle_drivers(id) on delete set null,
  purpose text not null check (length(trim(purpose)) > 0),
  destination text,
  departure_at timestamptz not null default now(),
  return_at timestamptz,
  odometer_out integer check (odometer_out >= 0),
  odometer_in integer,
  status text not null default 'en_cours' check (status in ('en_cours', 'termine', 'annule')),
  authorized_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, number),
  check (odometer_in is null or odometer_out is null or odometer_in >= odometer_out)
);
create table if not exists vehicle_fuel (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  filled_on date not null default current_date,
  liters numeric(8,2) not null check (liters > 0),
  amount integer not null check (amount >= 0),
  odometer integer check (odometer >= 0),
  station text, voucher text,
  recorded_by uuid references profiles(id) default auth.uid()
);
create table if not exists vehicle_services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  service_on date not null default current_date,
  kind text not null check (kind in ('vidange', 'revision', 'pneus', 'freins', 'reparation', 'carrosserie', 'visite_technique', 'equipement_sanitaire', 'autre')),
  odometer integer check (odometer >= 0),
  cost integer not null default 0 check (cost >= 0),
  garage text, description text,
  recorded_by uuid references profiles(id) default auth.uid()
);

create or replace function vehicle_trips_before() returns trigger language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from vehicles where id = new.vehicle_id;
  if tg_op = 'INSERT' then
    if v.status in ('en_panne', 'reforme') then raise exception 'Ce véhicule n''est pas disponible (%).', replace(v.status, '_', ' '); end if;
    if exists (select 1 from vehicle_trips where vehicle_id = new.vehicle_id and status = 'en_cours') then raise exception 'Ce véhicule est déjà en mission.'; end if;
    if new.driver_id is not null and exists (select 1 from vehicle_drivers d where d.id = new.driver_id and d.license_until < current_date) then raise exception 'Le permis du conducteur est expiré.'; end if;
    new.number := 'OM-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'ordre_mission')::text, 4, '0');
    new.odometer_out := coalesce(new.odometer_out, v.odometer);
    if new.odometer_out < v.odometer then raise exception 'Le kilométrage de départ (%) est inférieur au compteur connu (%).', new.odometer_out, v.odometer; end if;
  else
    new.number := old.number;
    if old.status <> 'en_cours' and new.status <> old.status then raise exception 'Mission close.'; end if;
    if new.status = 'termine' and old.status = 'en_cours' then
      if new.odometer_in is null then raise exception 'Indiquez le kilométrage au retour.'; end if;
      new.return_at := coalesce(new.return_at, now());
    end if;
  end if;
  return new;
end $$;
drop trigger if exists vehicle_trips_before on vehicle_trips;
create trigger vehicle_trips_before before insert or update on vehicle_trips for each row execute function vehicle_trips_before();

create or replace function vehicle_trips_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'en_cours' then
    update vehicles set status = 'en_mission' where id = new.vehicle_id and status = 'disponible';
  elsif tg_op = 'UPDATE' and old.status = 'en_cours' then
    update vehicles set status = case when status = 'en_mission' then 'disponible' else status end,
      odometer = greatest(odometer, coalesce(new.odometer_in, odometer)) where id = new.vehicle_id;
  end if;
  return null;
end $$;
drop trigger if exists vehicle_trips_after on vehicle_trips;
create trigger vehicle_trips_after after insert or update on vehicle_trips for each row execute function vehicle_trips_after();

-- un entretien met à jour le compteur et, pour une vidange ou une révision, le dernier entretien
create or replace function vehicle_services_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update vehicles set odometer = greatest(odometer, coalesce(new.odometer, odometer)),
    last_service_km = case when new.kind in ('vidange', 'revision') and new.odometer is not null then new.odometer else last_service_km end,
    inspection_until = case when new.kind = 'visite_technique' then greatest(coalesce(inspection_until, new.service_on), new.service_on + 365) else inspection_until end
  where id = new.vehicle_id;
  return null;
end $$;
drop trigger if exists vehicle_services_after on vehicle_services;
create trigger vehicle_services_after after insert on vehicle_services for each row execute function vehicle_services_after();

create or replace function vehicle_fuel_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.odometer is not null then update vehicles set odometer = greatest(odometer, new.odometer) where id = new.vehicle_id; end if;
  return null;
end $$;
drop trigger if exists vehicle_fuel_after on vehicle_fuel;
create trigger vehicle_fuel_after after insert on vehicle_fuel for each row execute function vehicle_fuel_after();

do $$ declare t text; begin
  foreach t in array array['vehicles', 'vehicle_drivers', 'vehicle_trips', 'vehicle_fuel', 'vehicle_services'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'', ''achats'', ''comptable'', ''medecin'', ''infirmier'', ''accueil''))', t || '_read', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;

create or replace function seed_demo_fleet(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare r record; v uuid; d1 uuid; d2 uuid; i integer := 0;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from vehicles where clinic_id = p_clinic) then return 0; end if;
  for r in select id, plate, call_sign from ambulances where clinic_id = p_clinic and active order by call_sign loop
    i := i + 1;
    insert into vehicles(clinic_id, plate, kind, brand, model, year, ambulance_id, odometer, insurance_until, inspection_until, service_every_km, last_service_km)
      values (p_clinic, coalesce(r.plate, 'DK-AMB-' || i), 'ambulance', 'Toyota', 'Hiace ambulance', 2019 + i, r.id, 84000 + i * 9000, current_date + 20 * i, current_date + 90 * i, 10000, 80000 + i * 7000)
      on conflict (clinic_id, plate) do nothing;
  end loop;
  insert into vehicles(clinic_id, plate, kind, brand, model, year, odometer, insurance_until, inspection_until, service_every_km, last_service_km) values
    (p_clinic, 'DK-2318-BF', 'liaison', 'Toyota', 'Land Cruiser', 2018, 152300, current_date + 150, current_date - 5, 10000, 145000),
    (p_clinic, 'DK-7741-AH', 'service', 'Peugeot', '301', 2021, 60050, current_date + 200, current_date + 220, 15000, 60000),
    (p_clinic, 'DK-0925-CK', 'utilitaire', 'Renault', 'Master', 2017, 198400, current_date + 12, current_date + 60, 10000, 186000);
  insert into vehicle_drivers(clinic_id, full_name, phone, license_number, license_categories, license_until) values
    (p_clinic, 'Moussa Ka', '77 200 00 01', 'SN-PC-118842', 'B, C, D', current_date + 900) returning id into d1;
  insert into vehicle_drivers(clinic_id, full_name, phone, license_number, license_categories, license_until) values
    (p_clinic, 'Alioune Badara Thiam', '77 200 00 02', 'SN-PC-204417', 'B, D', current_date + 400) returning id into d2;
  insert into vehicle_drivers(clinic_id, full_name, phone, license_number, license_categories, license_until) values
    (p_clinic, 'Samba Diallo', '77 200 00 03', 'SN-PC-099120', 'B', current_date - 15);
  select id into v from vehicles where clinic_id = p_clinic and plate = 'DK-7741-AH';
  insert into vehicle_trips(clinic_id, number, vehicle_id, driver_id, purpose, destination, departure_at, odometer_out) values (p_clinic, '', v, d1, 'Dépôt des prélèvements au laboratoire de référence', 'Dakar Plateau', now() - interval '20 days', 60100);
  update vehicle_trips set status = 'termine', odometer_in = 60148, return_at = departure_at + interval '3 hours' where vehicle_id = v and status = 'en_cours';
  insert into vehicle_trips(clinic_id, number, vehicle_id, driver_id, purpose, destination, departure_at) values (p_clinic, '', v, d2, 'Réunion au ministère de la Santé', 'Fann Résidence', now() - interval '2 hours');
  for i in 1..6 loop
    insert into vehicle_fuel(clinic_id, vehicle_id, filled_on, liters, amount, odometer, station)
      select p_clinic, x.id, current_date - i * 9, 45 + i, (45 + i) * 755, x.odometer - (6 - i) * 420, 'Station (démo)' from vehicles x where x.clinic_id = p_clinic and x.kind = 'ambulance' order by plate limit 1;
  end loop;
  insert into vehicle_services(clinic_id, vehicle_id, service_on, kind, odometer, cost, garage, description)
    select p_clinic, x.id, current_date - 40, 'vidange', x.last_service_km, 65000, 'Garage partenaire (démo)', 'Vidange et filtres' from vehicles x where x.clinic_id = p_clinic and x.kind = 'ambulance';
  return 1;
end $$;
revoke execute on function seed_demo_fleet(uuid) from public, anon, authenticated;
grant execute on function seed_demo_fleet(uuid) to service_role;
select seed_demo_fleet(id) from clinics where is_demo;
