-- Lots PRO1 et PRO2 : accompagnants (garde-malades) et visiteurs, dépôts de valeurs et objets des patients. Rejouable.
-- Règles de visite par unité, fixées par l'établissement.
create table if not exists ward_visit_rules (
  ward_id uuid primary key references wards(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  visit_from time, visit_to time,
  max_visitors integer check (max_visitors between 0 and 20),
  companions_allowed integer not null default 1 check (companions_allowed between 0 and 5),
  check ((visit_from is null) = (visit_to is null))
);
create table if not exists companions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) >= 3),
  phone text, relationship text,
  id_document text,
  badge text not null,
  meals boolean not null default false,
  lodging boolean not null default false,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  visitor_name text not null check (length(trim(visitor_name)) >= 3),
  phone text,
  arrived_at timestamptz not null default now(),
  left_at timestamptz,
  warnings text[] not null default '{}',
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists patient_valuables (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  kind text not null check (kind in ('valeurs','objet_trouve')),
  items text not null check (length(trim(items)) >= 3),
  cash_amount integer not null default 0 check (cash_amount >= 0),
  location text,
  witness text,
  deposited_at timestamptz not null default now(),
  deposited_by uuid references profiles(id) on delete set null default auth.uid(),
  returned_at timestamptz,
  returned_to text,
  returned_by uuid references profiles(id) on delete set null,
  check (returned_at is null or length(trim(coalesce(returned_to, ''))) >= 3)
);
create index if not exists companions_adm on companions (admission_id) where ended_at is null;
create index if not exists visits_open on visits (admission_id) where left_at is null;
do $$ declare t text; begin
  foreach t in array array['ward_visit_rules','companions','visits','patient_valuables'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_rw', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''accueil'',''infirmier'',''medecin'',''direction'',''caisse''))
      with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''accueil'',''infirmier'',''medecin'',''caisse''))', t || '_rw', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
drop policy if exists ward_visit_rules_rw on ward_visit_rules;
drop policy if exists ward_visit_rules_r on ward_visit_rules;
drop policy if exists ward_visit_rules_w on ward_visit_rules;
create policy ward_visit_rules_r on ward_visit_rules for select using (clinic_id = (select current_clinic_id()));
create policy ward_visit_rules_w on ward_visit_rules for all using (clinic_id = (select current_clinic_id()) and has_role('admin')) with check (clinic_id = (select current_clinic_id()) and has_role('admin'));

-- Accompagnant : badge numéroté, nombre maximal par unité ; fin automatique à la sortie du patient.
create or replace function companions_before() returns trigger language plpgsql security definer set search_path = public as $$
declare a admissions; lim integer; n integer;
begin
  select * into a from admissions where id = new.admission_id;
  if a.status <> 'en_cours' then raise exception 'Le patient n''est pas hospitalisé'; end if;
  select companions_allowed into lim from ward_visit_rules where ward_id = a.ward_id;
  select count(*) into n from companions where admission_id = a.id and ended_at is null;
  if n >= coalesce(lim, 1) then raise exception 'Nombre maximal d''accompagnants atteint pour cette unité (%)', coalesce(lim, 1); end if;
  new.badge := 'ACC-' || lpad(next_counter(new.clinic_id, 'badge_accompagnant')::text, 5, '0');
  return new;
end $$;
drop trigger if exists companions_before on companions;
create trigger companions_before before insert on companions for each row execute function companions_before();
create or replace function admissions_end_companions() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'en_cours' and old.status = 'en_cours' then
    update companions set ended_at = now() where admission_id = new.id and ended_at is null;
    update visits set left_at = now() where admission_id = new.id and left_at is null;
  end if;
  return null;
end $$;
drop trigger if exists admissions_end_companions on admissions;
create trigger admissions_end_companions after update of status on admissions for each row execute function admissions_end_companions();

-- Visite : avertissements (hors horaires, isolement, nombre de visiteurs) enregistrés avec la visite.
create or replace function visits_before() returns trigger language plpgsql security definer set search_path = public as $$
declare a admissions; r ward_visit_rules; n integer; w text[] := '{}'; t time := (now() at time zone 'Africa/Dakar')::time;
begin
  select * into a from admissions where id = new.admission_id;
  if a.status <> 'en_cours' then raise exception 'Le patient n''est pas hospitalisé'; end if;
  select * into r from ward_visit_rules where ward_id = a.ward_id;
  if r.visit_from is not null and not (t between r.visit_from and r.visit_to) then w := w || ('hors des heures de visite (' || to_char(r.visit_from, 'HH24:MI') || '–' || to_char(r.visit_to, 'HH24:MI') || ')'); end if;
  if exists (select 1 from isolation_precautions where patient_id = a.patient_id and ended_at is null) then w := w || 'patient en isolement : port des protections, visite limitée'::text; end if;
  select count(*) into n from visits where admission_id = a.id and left_at is null;
  if r.max_visitors is not null and n >= r.max_visitors then raise exception 'Nombre maximal de visiteurs présents atteint (%)', r.max_visitors; end if;
  new.warnings := w;
  return new;
end $$;
drop trigger if exists visits_before on visits;
create trigger visits_before before insert on visits for each row execute function visits_before();

create or replace function patient_valuables_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'DEP-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'depot')::text, 4, '0');
  elsif old.returned_at is not null then raise exception 'Dépôt déjà restitué';
  elsif new.returned_at is not null then new.returned_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists patient_valuables_before on patient_valuables;
create trigger patient_valuables_before before insert or update on patient_valuables for each row execute function patient_valuables_before();

-- Démonstration : horaires de visite usuels, accompagnants des patients hospitalisés.
create or replace function seed_demo_companions(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare a record; n integer := 0;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from companions where clinic_id = p_clinic) then return 0; end if;
  insert into ward_visit_rules (ward_id, clinic_id, visit_from, visit_to, max_visitors, companions_allowed)
    select id, p_clinic, '12:00', '20:00', 3, case when kind in ('pediatrie','maternite') then 2 when kind = 'reanimation' then 0 else 1 end from wards where clinic_id = p_clinic on conflict do nothing;
  for a in select ad.id from admissions ad join wards w on w.id = ad.ward_id where ad.clinic_id = p_clinic and ad.status = 'en_cours' and w.kind <> 'reanimation' limit 15 loop
    insert into companions (clinic_id, admission_id, full_name, phone, relationship, meals, lodging)
    values (p_clinic, a.id, (array['Fatou Ndiaye','Moussa Diop','Awa Sarr','Ibrahima Fall','Mariama Ba'])[1 + n % 5], '77 000 00 ' || lpad(n::text, 2, '0'), (array['Fille','Fils','Épouse','Frère','Mère'])[1 + n % 5], n % 2 = 0, n % 3 = 0);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_companions(uuid) from public, anon, authenticated;
grant execute on function seed_demo_companions(uuid) to service_role;
select seed_demo_companions(id) from clinics where is_demo;
