-- PRO11 : sûreté des personnes et des biens : agents de gardiennage et postes, rondes, incidents de sûreté,
-- zones à accès restreint, badges et registre des accès (saisi par le poste de garde, sans matériel imposé).

create table if not exists security_posts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  location text, checkpoints text,
  active boolean not null default true
);
create table if not exists security_guards (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) > 0),
  company text, phone text, card_number text,
  active boolean not null default true
);
create table if not exists security_shifts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  shift_date date not null,
  period text not null check (period in ('jour', 'nuit')),
  post_id uuid not null references security_posts(id) on delete cascade,
  guard_id uuid not null references security_guards(id) on delete cascade,
  unique (shift_date, period, guard_id)
);
create table if not exists security_rounds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  post_id uuid references security_posts(id) on delete set null,
  guard_id uuid references security_guards(id) on delete set null,
  round_at timestamptz not null default now(),
  checked text,
  anomalies text,
  recorded_by uuid references profiles(id) default auth.uid()
);
create table if not exists security_incidents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null,
  occurred_at timestamptz not null default now(),
  location text not null check (length(trim(location)) > 0),
  kind text not null check (kind in ('agression_physique', 'agression_verbale', 'vol', 'intrusion', 'degradation', 'fugue', 'objet_suspect', 'incendie', 'autre')),
  severity text not null default 'mineur' check (severity in ('mineur', 'serieux', 'grave')),
  description text not null check (length(trim(description)) > 0),
  persons text,
  staff_victim boolean not null default false,
  injured boolean not null default false,
  police_called boolean not null default false,
  status text not null default 'ouvert' check (status in ('ouvert', 'clos')),
  follow_up text,
  closed_at timestamptz,
  declared_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create table if not exists access_zones (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  restricted boolean not null default true,
  notes text
);
create table if not exists access_badges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null check (length(trim(number)) > 0),
  holder_name text not null check (length(trim(holder_name)) > 0),
  profile_id uuid references profiles(id) on delete set null,
  holder_kind text not null default 'personnel' check (holder_kind in ('personnel', 'prestataire', 'stagiaire', 'visiteur')),
  zone_ids uuid[] not null default '{}',
  valid_until date,
  status text not null default 'actif' check (status in ('actif', 'perdu', 'desactive')),
  created_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create table if not exists zone_access_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  zone_id uuid not null references access_zones(id) on delete cascade,
  badge_id uuid references access_badges(id) on delete set null,
  person text not null check (length(trim(person)) > 0),
  direction text not null default 'entree' check (direction in ('entree', 'sortie')),
  reason text,
  authorized boolean not null,
  at timestamptz not null default now(),
  recorded_by uuid references profiles(id) default auth.uid()
);
create index if not exists access_log_zone on zone_access_log(zone_id, at desc);

create or replace function security_incident_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'SUR-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'surete')::text, 4, '0');
  else
    if old.status = 'clos' and new.status = 'clos' and (new.description <> old.description or new.kind <> old.kind or new.occurred_at <> old.occurred_at) then raise exception 'Incident clos : il ne peut plus être modifié.'; end if;
    new.number := old.number; new.declared_by := old.declared_by;
    if new.status = 'clos' and old.status <> 'clos' then
      if coalesce(trim(new.follow_up), '') = '' then raise exception 'Indiquez les suites données avant de clore l''incident.'; end if;
      new.closed_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists security_incidents_before on security_incidents;
create trigger security_incidents_before before insert or update on security_incidents for each row execute function security_incident_before();

-- registre des accès : l'autorisation se déduit du badge (actif, valide, zone autorisée)
create or replace function zone_access_log_before() returns trigger language plpgsql security definer set search_path = public as $$
declare b record; z record;
begin
  select * into z from access_zones where id = new.zone_id;
  if new.badge_id is null then
    new.authorized := not coalesce(z.restricted, true) or coalesce(new.authorized, false);
  else
    select * into b from access_badges where id = new.badge_id;
    new.person := coalesce(nullif(trim(new.person), ''), b.holder_name);
    new.authorized := b.status = 'actif' and (b.valid_until is null or b.valid_until >= current_date) and (not z.restricted or new.zone_id = any(b.zone_ids));
  end if;
  return new;
end $$;
drop trigger if exists access_log_before on zone_access_log;
drop trigger if exists zone_access_log_before on zone_access_log;
drop function if exists access_log_before();
create trigger zone_access_log_before before insert on zone_access_log for each row execute function zone_access_log_before();

do $$ declare t text; begin
  foreach t in array array['security_posts', 'security_guards', 'security_shifts', 'security_rounds', 'access_zones', 'access_badges', 'zone_access_log', 'security_incidents'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'', ''accueil''))', t || '_read', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''technique''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;
-- le poste d'accueil tient le registre des accès et enregistre les rondes ; tout agent déclare un incident et suit le sien
drop policy if exists access_log_accueil on zone_access_log;
create policy access_log_accueil on zone_access_log for insert to authenticated with check (clinic_id = (select current_clinic_id()) and has_role('accueil'));
drop policy if exists security_rounds_accueil on security_rounds;
create policy security_rounds_accueil on security_rounds for insert to authenticated with check (clinic_id = (select current_clinic_id()) and has_role('accueil'));
drop policy if exists security_incidents_declare on security_incidents;
create policy security_incidents_declare on security_incidents for insert to authenticated with check (clinic_id = (select current_clinic_id()) and declared_by = auth.uid());
drop policy if exists security_incidents_mine on security_incidents;
create policy security_incidents_mine on security_incidents for select to authenticated using (clinic_id = (select current_clinic_id()) and (declared_by = auth.uid() or has_role('qualite', 'rh')));
revoke delete on zone_access_log, security_incidents from authenticated;

create or replace function seed_demo_security(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare p1 uuid; p2 uuid; p3 uuid; g uuid[]; z1 uuid; z2 uuid; z3 uuid; v_by uuid; i integer;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from security_posts where clinic_id = p_clinic) then return 0; end if;
  select id into v_by from profiles where clinic_id = p_clinic and role = 'technique' limit 1;
  insert into security_posts(clinic_id, name, location, checkpoints) values (p_clinic, 'Entrée principale', 'Portail avenue', 'Portail, parking, hall') returning id into p1;
  insert into security_posts(clinic_id, name, location, checkpoints) values (p_clinic, 'Urgences', 'Sas des ambulances', 'Sas, salle d''attente, zone de tri') returning id into p2;
  insert into security_posts(clinic_id, name, location, checkpoints) values (p_clinic, 'Ronde intérieure', 'Bâtiments A et B', 'Pharmacie, maternité, morgue, local technique, issues de secours') returning id into p3;
  insert into security_guards(clinic_id, full_name, company, phone, card_number) values
    (p_clinic, 'Ousmane Diatta', 'Société de gardiennage (démo)', '77 100 00 01', 'CP-0101'), (p_clinic, 'Abdou Karim Sow', 'Société de gardiennage (démo)', '77 100 00 02', 'CP-0102'),
    (p_clinic, 'Mamadou Lamine Faye', 'Société de gardiennage (démo)', '77 100 00 03', 'CP-0103'), (p_clinic, 'Ibrahima Ndour', 'Société de gardiennage (démo)', '77 100 00 04', 'CP-0104'),
    (p_clinic, 'Cheikh Tidiane Mbaye', 'Société de gardiennage (démo)', '77 100 00 05', 'CP-0105'), (p_clinic, 'Pape Malick Gueye', 'Société de gardiennage (démo)', '77 100 00 06', 'CP-0106');
  select array_agg(id order by card_number) into g from security_guards where clinic_id = p_clinic;
  for i in 0..6 loop
    insert into security_shifts(clinic_id, shift_date, period, post_id, guard_id) values
      (p_clinic, current_date + i, 'jour', p1, g[1 + (i % 2)]), (p_clinic, current_date + i, 'jour', p2, g[3]),
      (p_clinic, current_date + i, 'nuit', p1, g[4 + (i % 2)]), (p_clinic, current_date + i, 'nuit', p3, g[6]);
  end loop;
  insert into security_rounds(clinic_id, post_id, guard_id, round_at, checked, anomalies, recorded_by) values
    (p_clinic, p3, g[6], now() - interval '6 hours', 'Pharmacie, maternité, morgue, local technique, issues de secours', 'Issue de secours du bâtiment B entrouverte, refermée', v_by),
    (p_clinic, p3, g[6], now() - interval '3 hours', 'Pharmacie, maternité, morgue, local technique, issues de secours', null, v_by);
  insert into access_zones(clinic_id, name, restricted, notes) values (p_clinic, 'Pharmacie centrale', true, 'Stupéfiants') returning id into z1;
  insert into access_zones(clinic_id, name, restricted, notes) values (p_clinic, 'Maternité et néonatalogie', true, 'Prévention des enlèvements de nouveau-nés') returning id into z2;
  insert into access_zones(clinic_id, name, restricted) values (p_clinic, 'Salle des serveurs', true) returning id into z3;
  insert into access_zones(clinic_id, name, restricted) values (p_clinic, 'Hall et consultations', false);
  insert into access_badges(clinic_id, number, holder_name, profile_id, holder_kind, zone_ids, valid_until)
    select p_clinic, 'BDG-' || lpad(row_number() over (order by p.email)::text, 4, '0'), p.full_name, p.id, 'personnel',
      case p.role when 'pharmacie' then array[z1] when 'infirmier' then array[z2] when 'medecin' then array[z1, z2] when 'admin' then array[z1, z2, z3] when 'technique' then array[z3] else '{}'::uuid[] end, null
    from profiles p where p.clinic_id = p_clinic and p.email like 'demo%' and p.active;
  insert into access_badges(clinic_id, number, holder_name, holder_kind, zone_ids, valid_until, status) values
    (p_clinic, 'PRE-0001', 'Technicien ascenseurs (prestataire)', 'prestataire', array[z3], current_date + 30, 'actif'),
    (p_clinic, 'PRE-0002', 'Ancien prestataire informatique', 'prestataire', array[z3], current_date - 10, 'actif'),
    (p_clinic, 'BDG-9001', 'Badge déclaré perdu', 'personnel', array[z1], null, 'perdu');
  insert into security_incidents(clinic_id, occurred_at, location, kind, severity, description, persons, staff_victim, police_called, status, follow_up, declared_by) values
    (p_clinic, now() - interval '20 days', 'Urgences, salle d''attente', 'agression_verbale', 'serieux', 'Accompagnant menaçant envers l''infirmière d''accueil après une longue attente (exemple de démonstration)', 'Accompagnant d''un patient', true, false, 'clos', 'Entretien avec le cadre, rappel du règlement intérieur, signalement à la direction', v_by),
    (p_clinic, now() - interval '6 days', 'Parking', 'vol', 'mineur', 'Vol d''un rétroviseur sur un véhicule de service (exemple de démonstration)', null, false, true, 'ouvert', null, v_by),
    (p_clinic, now() - interval '1 day', 'Maternité', 'intrusion', 'serieux', 'Personne non identifiée dans le couloir de la néonatalogie hors heures de visite, raccompagnée (exemple de démonstration)', null, false, false, 'ouvert', null, v_by);
  return 1;
end $$;
revoke execute on function seed_demo_security(uuid) from public, anon, authenticated;
grant execute on function seed_demo_security(uuid) to service_role;
select seed_demo_security(id) from clinics where is_demo;
