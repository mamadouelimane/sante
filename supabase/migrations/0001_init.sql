-- Gravity Santé : schéma initial (Supabase / Postgres 15+)
-- Multi-cliniques : chaque ligne porte clinic_id ; l'accès est contrôlé par RLS.
-- Montants en FCFA entiers (le XOF n'a pas de centimes).

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------- types
do $$ begin
  create type staff_role as enum ('admin','medecin','infirmier','accueil','labo','caisse');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- cliniques et personnel
create table if not exists clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  email text,
  logo_url text,
  currency text not null default 'XOF',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists departments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, name)
);
create index if not exists departments_clinic_idx on departments(clinic_id);

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  role staff_role not null default 'accueil',
  department_id uuid references departments(id) on delete set null,
  consultation_fee integer not null default 0 check (consultation_fee >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists profiles_clinic_idx on profiles(clinic_id, role);

-- ---------------------------------------------------------------- catalogue
create table if not exists services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  department_id uuid references departments(id) on delete set null,
  name text not null,
  price integer not null default 0 check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists services_clinic_idx on services(clinic_id, active);

create table if not exists packages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  price integer not null default 0 check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists packages_clinic_idx on packages(clinic_id);

create table if not exists package_services (
  package_id uuid not null references packages(id) on delete cascade,
  service_id uuid not null references services(id) on delete restrict,
  clinic_id uuid not null references clinics(id) on delete cascade,
  primary key (package_id, service_id)
);

create table if not exists lab_tests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  price integer not null default 0 check (price >= 0),
  -- [{ "name": "Hémoglobine", "unit": "g/dL", "min": 12, "max": 16 }]
  parameters jsonb not null default '[]',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lab_tests_clinic_idx on lab_tests(clinic_id);

-- ---------------------------------------------------------------- compteurs sans trou
create table if not exists counters (
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null,
  value integer not null default 0,
  primary key (clinic_id, kind)
);

create or replace function next_counter(p_clinic uuid, p_kind text)
returns integer language plpgsql as $$
declare v integer;
begin
  insert into counters(clinic_id, kind, value) values (p_clinic, p_kind, 1)
  on conflict (clinic_id, kind) do update set value = counters.value + 1
  returning value into v;
  return v;
end $$;

-- ---------------------------------------------------------------- patients
create table if not exists patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  file_number text not null,
  first_name text not null,
  last_name text not null,
  sex text check (sex in ('F','M')),
  birth_date date,
  phone text,
  address text,
  emergency_contact text,
  insurance text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, file_number)
);
create index if not exists patients_clinic_name_idx on patients(clinic_id, last_name, first_name);
create index if not exists patients_clinic_phone_idx on patients(clinic_id, phone);

create or replace function patients_set_file_number() returns trigger language plpgsql as $$
begin
  if new.file_number is null or new.file_number = '' then
    new.file_number := 'P' || to_char(now(),'YY') || '-' || lpad(next_counter(new.clinic_id,'patient')::text, 5, '0');
  end if;
  return new;
end $$;
drop trigger if exists patients_file_number on patients;
create trigger patients_file_number before insert on patients
  for each row execute function patients_set_file_number();

-- ---------------------------------------------------------------- rendez-vous
create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  doctor_id uuid not null references profiles(id) on delete restrict,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'prevu'
    check (status in ('prevu','arrive','vu','annule','absent')),
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_duree check (end_at > start_at),
  -- un médecin ne peut pas avoir deux RDV qui se chevauchent (hors annulés / absents)
  constraint appointments_no_overlap exclude using gist (
    doctor_id with =, tstzrange(start_at, end_at) with &&
  ) where (status not in ('annule','absent'))
);
create index if not exists appointments_clinic_day_idx on appointments(clinic_id, start_at);
create index if not exists appointments_patient_idx on appointments(patient_id);

-- ---------------------------------------------------------------- consultations externes (OPD)
create table if not exists opd_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  doctor_id uuid references profiles(id) on delete set null,
  appointment_id uuid references appointments(id) on delete set null,
  visit_date date not null default (now() at time zone 'utc')::date,
  queue_number integer not null default 0,
  status text not null default 'attente' check (status in ('attente','en_cours','terminee','annulee')),
  reason text,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opd_clinic_day_idx on opd_visits(clinic_id, visit_date, status);
create index if not exists opd_patient_idx on opd_visits(patient_id);

create or replace function opd_set_queue_number() returns trigger language plpgsql as $$
begin
  if new.queue_number = 0 then
    select coalesce(max(queue_number),0) + 1 into new.queue_number
      from opd_visits where clinic_id = new.clinic_id and visit_date = new.visit_date;
  end if;
  return new;
end $$;
drop trigger if exists opd_queue on opd_visits;
create trigger opd_queue before insert on opd_visits
  for each row execute function opd_set_queue_number();

-- notes cliniques séparées : seuls les soignants y ont accès
create table if not exists opd_notes (
  visit_id uuid primary key references opd_visits(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  vitals jsonb not null default '{}',
  notes text,
  diagnosis text,
  prescription text,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- laboratoire
create table if not exists lab_orders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete set null,
  doctor_id uuid references profiles(id) on delete set null,
  status text not null default 'demandee' check (status in ('demandee','prelevee','resultats','validee','annulee')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lab_orders_clinic_idx on lab_orders(clinic_id, status, created_at);
create index if not exists lab_orders_patient_idx on lab_orders(patient_id);

create table if not exists lab_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references lab_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  test_id uuid references lab_tests(id) on delete set null,
  test_name text not null,
  price integer not null default 0,
  parameters jsonb not null default '[]'
);
create index if not exists lab_order_items_order_idx on lab_order_items(order_id);

-- résultats séparés : visibles par les soignants et le labo, pas par l'accueil ni la caisse
create table if not exists lab_results (
  order_id uuid primary key references lab_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  -- { "<item_id>": { "<parametre>": "valeur" } }
  results jsonb not null default '{}',
  comment text,
  validated_by uuid references profiles(id) on delete set null,
  validated_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- facturation
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  visit_id uuid references opd_visits(id) on delete set null,
  lab_order_id uuid references lab_orders(id) on delete set null,
  issued_at timestamptz not null default now(),
  subtotal integer not null default 0,
  discount integer not null default 0 check (discount >= 0),
  total integer not null default 0,
  paid integer not null default 0,
  status text not null default 'impayee' check (status in ('impayee','partielle','payee','annulee')),
  cancel_reason text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create index if not exists invoices_clinic_date_idx on invoices(clinic_id, issued_at);
create index if not exists invoices_patient_idx on invoices(patient_id);

create or replace function invoices_set_number() returns trigger language plpgsql as $$
begin
  if new.number = 0 then
    new.number := next_counter(new.clinic_id, 'invoice');
  end if;
  return new;
end $$;
drop trigger if exists invoices_number on invoices;
create trigger invoices_number before insert on invoices
  for each row execute function invoices_set_number();

create table if not exists invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('consultation','service','forfait','examen','autre')),
  ref_id uuid,
  label text not null,
  quantity integer not null default 1 check (quantity > 0),
  unit_price integer not null default 0 check (unit_price >= 0)
);
create index if not exists invoice_items_invoice_idx on invoice_items(invoice_id);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  amount integer not null check (amount > 0),
  method text not null check (method in ('especes','wave','orange_money','carte','assurance','autre')),
  reference text,
  received_by uuid references profiles(id) on delete set null,
  paid_at timestamptz not null default now()
);
create index if not exists payments_invoice_idx on payments(invoice_id);
create index if not exists payments_clinic_date_idx on payments(clinic_id, paid_at);

-- recalcul des totaux et du statut d'une facture
create or replace function recompute_invoice(p_invoice uuid) returns void language plpgsql as $$
declare v_sub integer; v_paid integer; v_inv invoices%rowtype;
begin
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then return; end if;
  select coalesce(sum(quantity * unit_price),0) into v_sub from invoice_items where invoice_id = p_invoice;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = p_invoice;
  update invoices set
    subtotal = v_sub,
    total = greatest(v_sub - v_inv.discount, 0),
    paid = v_paid,
    status = case
      when v_inv.status = 'annulee' then 'annulee'
      when v_paid >= greatest(v_sub - v_inv.discount, 0) and greatest(v_sub - v_inv.discount,0) > 0 then 'payee'
      when v_paid > 0 then 'partielle'
      else 'impayee' end,
    updated_at = now()
  where id = p_invoice;
end $$;

create or replace function trg_invoice_children() returns trigger language plpgsql as $$
begin
  perform recompute_invoice(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $$;
drop trigger if exists invoice_items_recompute on invoice_items;
create trigger invoice_items_recompute after insert or update or delete on invoice_items
  for each row execute function trg_invoice_children();
drop trigger if exists payments_recompute on payments;
create trigger payments_recompute after insert or update or delete on payments
  for each row execute function trg_invoice_children();

create or replace function trg_invoice_discount() returns trigger language plpgsql as $$
begin
  if new.discount is distinct from old.discount then
    perform recompute_invoice(new.id);
  end if;
  return null;
end $$;
drop trigger if exists invoices_discount on invoices;
create trigger invoices_discount after update of discount on invoices
  for each row execute function trg_invoice_discount();

-- pas de trop-perçu
create or replace function trg_payment_guard() returns trigger language plpgsql as $$
declare v_total integer; v_paid integer; v_status text;
begin
  select total, status into v_total, v_status from invoices where id = new.invoice_id;
  if v_status = 'annulee' then raise exception 'Facture annulée : paiement impossible'; end if;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = new.invoice_id and id <> new.id;
  if v_paid + new.amount > v_total then
    raise exception 'Le paiement dépasse le reste à payer (% FCFA)', v_total - v_paid;
  end if;
  return new;
end $$;
drop trigger if exists payments_guard on payments;
create trigger payments_guard before insert or update on payments
  for each row execute function trg_payment_guard();

-- ---------------------------------------------------------------- journal d'audit
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid,
  action text not null,
  table_name text not null,
  row_id text,
  at timestamptz not null default now()
);
create index if not exists audit_clinic_idx on audit_log(clinic_id, at desc);

create or replace function trg_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  r := coalesce(new, old);
  insert into audit_log(clinic_id, user_id, action, table_name, row_id)
  values (r.clinic_id, auth.uid(), lower(tg_op), tg_table_name,
          coalesce(to_jsonb(r)->>'id', to_jsonb(r)->>'visit_id', to_jsonb(r)->>'order_id'));
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['patients','opd_notes','lab_results','invoices','payments','profiles'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- updated_at
create or replace function trg_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
do $$ declare t text; begin
  foreach t in array array['clinics','departments','profiles','services','packages','lab_tests','patients',
                           'appointments','opd_visits','opd_notes','lab_orders','lab_results','invoices'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RLS : fonctions d'aide
create or replace function current_clinic_id() returns uuid
language sql stable security definer set search_path = public as $$
  select clinic_id from profiles where id = auth.uid() and active
$$;

create or replace function current_staff_role() returns staff_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;

create or replace function has_role(variadic roles staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_staff_role() = any(roles), false)
$$;

-- Création d'une clinique par son premier administrateur (inscription)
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
  return v_clinic;
end $$;

-- ---------------------------------------------------------------- RLS : politiques
alter table clinics enable row level security;
drop policy if exists clinics_select on clinics;
create policy clinics_select on clinics for select using (id = current_clinic_id());
drop policy if exists clinics_update on clinics;
create policy clinics_update on clinics for update using (id = current_clinic_id() and has_role('admin'));

-- Lecture : tout le personnel de la clinique. Écriture : selon le rôle.
create or replace function apply_tenant_policies(t text, writers staff_role[]) returns void
language plpgsql as $$
declare w text := array_to_string(array(select quote_literal(x) || '::staff_role' from unnest(writers) x), ',');
begin
  execute format('alter table %I enable row level security', t);
  execute format('drop policy if exists %I on %I', t || '_select', t);
  execute format('create policy %I on %I for select using (clinic_id = current_clinic_id())', t || '_select', t);
  execute format('drop policy if exists %I on %I', t || '_write', t);
  execute format('create policy %I on %I for all using (clinic_id = current_clinic_id() and has_role(%s)) with check (clinic_id = current_clinic_id() and has_role(%s))',
                 t || '_write', t, w, w);
end $$;

select apply_tenant_policies('departments',     array['admin']::staff_role[]);
select apply_tenant_policies('services',        array['admin']::staff_role[]);
select apply_tenant_policies('packages',        array['admin']::staff_role[]);
select apply_tenant_policies('package_services',array['admin']::staff_role[]);
select apply_tenant_policies('lab_tests',       array['admin']::staff_role[]);
select apply_tenant_policies('profiles',        array['admin']::staff_role[]);
select apply_tenant_policies('patients',        array['admin','medecin','infirmier','accueil']::staff_role[]);
select apply_tenant_policies('appointments',    array['admin','medecin','infirmier','accueil']::staff_role[]);
select apply_tenant_policies('opd_visits',      array['admin','medecin','infirmier','accueil']::staff_role[]);
select apply_tenant_policies('lab_orders',      array['admin','medecin','infirmier','labo']::staff_role[]);
select apply_tenant_policies('lab_order_items', array['admin','medecin','infirmier','labo']::staff_role[]);
select apply_tenant_policies('invoices',        array['admin','accueil','caisse']::staff_role[]);
select apply_tenant_policies('invoice_items',   array['admin','accueil','caisse']::staff_role[]);
select apply_tenant_policies('payments',        array['admin','accueil','caisse']::staff_role[]);

-- Données cliniques : lecture ET écriture réservées aux soignants
alter table opd_notes enable row level security;
drop policy if exists opd_notes_all on opd_notes;
create policy opd_notes_all on opd_notes for all
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));

alter table lab_results enable row level security;
drop policy if exists lab_results_select on lab_results;
create policy lab_results_select on lab_results for select
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','labo'));
drop policy if exists lab_results_write on lab_results;
create policy lab_results_write on lab_results for all
  using (clinic_id = current_clinic_id() and has_role('admin','labo'))
  with check (clinic_id = current_clinic_id() and has_role('admin','labo'));

alter table counters enable row level security;  -- aucune politique : uniquement via les triggers

alter table audit_log enable row level security;
drop policy if exists audit_select on audit_log;
create policy audit_select on audit_log for select using (clinic_id = current_clinic_id() and has_role('admin'));

-- Les triggers de numérotation écrivent dans counters : on les exécute avec les droits du propriétaire
alter function next_counter(uuid, text) security definer set search_path = public;
alter function recompute_invoice(uuid) security definer set search_path = public;
alter function opd_set_queue_number() security definer set search_path = public;
