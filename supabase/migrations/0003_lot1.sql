-- Gravity Santé — préproduction, lot 1 : couverture des patients, organismes payeurs,
-- unités d'hospitalisation, lits, admissions, urgences.
-- Idempotent : peut être rejoué sans erreur.

-- ---------------------------------------------------------------- organismes payeurs (CSU, IPM, assurances, État)
create table if not exists payers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  kind text not null default 'csu' check (kind in ('csu','ipm','assurance','etat')),
  rate integer not null default 80 check (rate between 0 and 100),
  delay_days integer not null default 60 check (delay_days >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, name)
);
create index if not exists payers_clinic_idx on payers(clinic_id, active);

-- ---------------------------------------------------------------- patients : identité nationale, couverture, données de sécurité
alter table patients add column if not exists nin text;
alter table patients add column if not exists payer_id uuid references payers(id) on delete set null;
alter table patients add column if not exists coverage_rate integer not null default 0;
alter table patients add column if not exists member_number text;
alter table patients add column if not exists rights_until date;
alter table patients add column if not exists allergies text[] not null default '{}';
alter table patients add column if not exists conditions text[] not null default '{}';
alter table patients add column if not exists blood_group text;
do $$ begin
  alter table patients add constraint patients_coverage_rate check (coverage_rate between 0 and 100);
exception when duplicate_object then null; end $$;
create index if not exists patients_clinic_nin_idx on patients(clinic_id, nin);

-- ---------------------------------------------------------------- unités d'hospitalisation et lits
create table if not exists wards (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  kind text not null default 'medecine'
    check (kind in ('medecine','chirurgie','maternite','pediatrie','reanimation','urgences','autre')),
  daily_rate integer not null default 10000 check (daily_rate >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, name)
);

create table if not exists beds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  ward_id uuid not null references wards(id) on delete cascade,
  room text,
  number text not null,
  status text not null default 'libre' check (status in ('libre','occupe','nettoyage','bloque')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ward_id, number)
);
create index if not exists beds_clinic_idx on beds(clinic_id, ward_id, status);

-- ---------------------------------------------------------------- admissions (séjours)
create table if not exists admissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  ward_id uuid not null references wards(id) on delete restrict,
  bed_id uuid references beds(id) on delete set null,
  doctor_id uuid references profiles(id) on delete set null,
  source text not null default 'consultation' check (source in ('consultation','urgences','programmee','reference','autre')),
  reason text,
  diagnosis text,
  admitted_at timestamptz not null default now(),
  discharged_at timestamptz,
  status text not null default 'en_cours' check (status in ('en_cours','sortie','transfere','decede')),
  discharge_summary text,
  rights_checked boolean not null default false,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create index if not exists admissions_clinic_idx on admissions(clinic_id, status, admitted_at desc);
create index if not exists admissions_patient_idx on admissions(patient_id);
-- un lit ne porte qu'un séjour en cours ; un patient n'a qu'un séjour en cours
create unique index if not exists admissions_one_per_bed on admissions(bed_id) where status = 'en_cours' and bed_id is not null;
create unique index if not exists admissions_one_per_patient on admissions(patient_id) where status = 'en_cours';

create or replace function admissions_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if tg_op = 'INSERT' then
    if new.number = 0 then new.number := next_counter(new.clinic_id, 'admission'); end if;
    if new.bed_id is not null then
      select status into v_status from beds where id = new.bed_id and clinic_id = new.clinic_id for update;
      if v_status is null then raise exception 'Lit introuvable'; end if;
      if v_status <> 'libre' then raise exception 'Ce lit n''est pas libre (%).', v_status; end if;
      select ward_id into new.ward_id from beds where id = new.bed_id;
    end if;
  elsif tg_op = 'UPDATE' then
    if old.status = 'en_cours' and new.status <> 'en_cours' and new.discharged_at is null then
      new.discharged_at := now();
    end if;
    if new.bed_id is distinct from old.bed_id and new.bed_id is not null and new.status = 'en_cours' then
      select status into v_status from beds where id = new.bed_id for update;
      if v_status <> 'libre' then raise exception 'Le lit de destination n''est pas libre.'; end if;
      select ward_id into new.ward_id from beds where id = new.bed_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists admissions_before_trg on admissions;
create trigger admissions_before_trg before insert or update on admissions
  for each row execute function admissions_before();

create or replace function admissions_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'en_cours' and new.bed_id is not null then
    update beds set status = 'occupe' where id = new.bed_id;
  elsif tg_op = 'UPDATE' then
    if old.status = 'en_cours' and new.status <> 'en_cours' and old.bed_id is not null then
      update beds set status = 'nettoyage' where id = old.bed_id;
    elsif new.status = 'en_cours' and new.bed_id is distinct from old.bed_id then
      if old.bed_id is not null then update beds set status = 'nettoyage' where id = old.bed_id; end if;
      if new.bed_id is not null then update beds set status = 'occupe' where id = new.bed_id; end if;
    end if;
  end if;
  return null;
end $$;
drop trigger if exists admissions_after_trg on admissions;
create trigger admissions_after_trg after insert or update on admissions
  for each row execute function admissions_after();

-- ---------------------------------------------------------------- urgences
create table if not exists er_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete restrict,
  arrived_at timestamptz not null default now(),
  triage integer not null check (triage between 1 and 5),
  complaint text not null,
  vitals jsonb not null default '{}',
  box text,
  status text not null default 'attente' check (status in ('attente','en_soins','observation','sorti')),
  orientation text check (orientation in ('domicile','hospitalisation','transfert','decede','parti_sans_soins')),
  seen_at timestamptz,
  left_at timestamptz,
  doctor_id uuid references profiles(id) on delete set null,
  triaged_by uuid references profiles(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists er_clinic_idx on er_visits(clinic_id, status, arrived_at);

create or replace function er_before() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'attente' and new.status in ('en_soins','observation') and new.seen_at is null then new.seen_at := now(); end if;
    if new.status = 'sorti' and old.status <> 'sorti' and new.left_at is null then new.left_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists er_before_trg on er_visits;
create trigger er_before_trg before update on er_visits for each row execute function er_before();

-- ---------------------------------------------------------------- données de référence d'une nouvelle clinique
create or replace function seed_clinic_reference(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w record; v_ward uuid; i integer;
begin
  insert into payers(clinic_id, name, kind, rate, delay_days) values
    (p_clinic, 'Mutuelle de santé (CSU)', 'csu', 80, 60),
    (p_clinic, 'IPM', 'ipm', 80, 45),
    (p_clinic, 'Assurance privée', 'assurance', 90, 30),
    (p_clinic, 'État — Plan Sésame (60 ans et plus)', 'etat', 100, 120),
    (p_clinic, 'État — gratuité des moins de 5 ans', 'etat', 100, 120)
  on conflict (clinic_id, name) do nothing;
  for w in select * from (values
      ('Médecine interne', 'medecine', 10000, 12, 'M'),
      ('Chirurgie générale', 'chirurgie', 10000, 10, 'C'),
      ('Maternité', 'maternite', 10000, 10, 'G'),
      ('Pédiatrie', 'pediatrie', 10000, 10, 'P'),
      ('Réanimation', 'reanimation', 60000, 6, 'R'),
      ('Urgences — observation', 'urgences', 10000, 6, 'U')
    ) as t(name, kind, rate, n, prefix)
  loop
    insert into wards(clinic_id, name, kind, daily_rate) values (p_clinic, w.name, w.kind, w.rate)
      on conflict (clinic_id, name) do nothing;
    select id into v_ward from wards where clinic_id = p_clinic and name = w.name;
    for i in 1..w.n loop
      insert into beds(clinic_id, ward_id, room, number)
        values (p_clinic, v_ward, 'Salle ' || ((i - 1) / 4 + 1), w.prefix || lpad(i::text, 2, '0'))
        on conflict (ward_id, number) do nothing;
    end loop;
  end loop;
end $$;

-- la création d'une clinique installe aussi les données de référence
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  return v_clinic;
end $$;

-- cliniques déjà existantes : installer les données de référence manquantes
do $$ declare c uuid; begin
  for c in select id from clinics where not exists (select 1 from wards w where w.clinic_id = clinics.id) loop
    perform seed_clinic_reference(c);
  end loop;
end $$;

-- ---------------------------------------------------------------- droits (RLS), journal, horodatage
select apply_tenant_policies('payers',     array['admin']::staff_role[]);
select apply_tenant_policies('wards',      array['admin']::staff_role[]);
select apply_tenant_policies('beds',       array['admin','medecin','infirmier','accueil']::staff_role[]);
select apply_tenant_policies('admissions', array['admin','medecin','infirmier','accueil']::staff_role[]);
select apply_tenant_policies('er_visits',  array['admin','medecin','infirmier','accueil']::staff_role[]);

do $$ declare t text; begin
  foreach t in array array['admissions','er_visits','beds'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  foreach t in array array['payers','wards','beds','admissions','er_visits'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

-- droits d'accès des comptes connectés (la RLS filtre ensuite par clinique et par rôle)
grant select, insert, update, delete on payers, wards, beds, admissions, er_visits to authenticated;
