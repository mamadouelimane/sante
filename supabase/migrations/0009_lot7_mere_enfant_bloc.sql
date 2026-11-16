-- Gravity Santé — lot 7 : santé de la mère et de l'enfant, bloc opératoire.
-- Idempotent.

-- ---------------------------------------------------------------- mère-enfant
alter table patients add column if not exists mother_id uuid references patients(id) on delete set null;

create table if not exists pregnancies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete restrict,
  lmp date not null,                         -- date des dernières règles
  edd date not null,                         -- terme prévu (DDR + 280 j)
  gravida integer not null default 1 check (gravida between 1 and 25),
  para integer not null default 0 check (para between 0 and 25),
  risk_factors text[] not null default '{}',
  status text not null default 'en_cours' check (status in ('en_cours','accouchee','interrompue')),
  closed_at timestamptz,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists pregnancies_one_open on pregnancies(patient_id) where status = 'en_cours';
create index if not exists pregnancies_idx on pregnancies(clinic_id, status, edd);

create table if not exists anc_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  visit_date date not null default current_date,
  ga_weeks integer,
  weight numeric(5,1),
  sys integer, dia integer,
  fundal_height integer,                     -- hauteur utérine (cm)
  fetal_hr integer,                          -- bruits du cœur fœtal (/min)
  presentation text,
  edema boolean not null default false,
  proteinuria text check (proteinuria in ('negative','traces','+','++','+++')),
  hb numeric(4,1),
  td_dose integer check (td_dose between 1 and 5),       -- vaccin antitétanique (dose n°)
  ipt_dose integer check (ipt_dose between 1 and 6),     -- traitement préventif du paludisme (SP)
  iron_folate boolean not null default false,
  llin boolean not null default false,                   -- moustiquaire imprégnée remise
  hiv_test text check (hiv_test in ('negatif','positif','refuse')),
  syphilis_test text check (syphilis_test in ('negatif','positif','refuse')),
  danger_signs text[] not null default '{}',
  notes text,
  next_visit date,
  seen_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists anc_visits_idx on anc_visits(pregnancy_id, visit_date);

create table if not exists deliveries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  delivered_at timestamptz not null default now(),
  ga_weeks integer,
  mode text not null check (mode in ('voie_basse','ventouse_forceps','cesarienne')),
  amtsl boolean not null default true,       -- délivrance active (ocytocine) : GATPA
  blood_loss_ml integer check (blood_loss_ml between 0 and 10000),
  perineum text,
  complications text[] not null default '{}',
  attendant_id uuid references profiles(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  unique (pregnancy_id)
);

create table if not exists newborns (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  delivery_id uuid not null references deliveries(id) on delete cascade,
  patient_id uuid references patients(id) on delete set null,   -- dossier créé pour l'enfant vivant
  rank integer not null default 1,
  sex text check (sex in ('F','M')),
  alive boolean not null default true,
  weight_g integer check (weight_g between 200 and 7000),
  apgar1 integer check (apgar1 between 0 and 10),
  apgar5 integer check (apgar5 between 0 and 10),
  resuscitated boolean not null default false,
  breastfed_1h boolean not null default false,
  vitamin_k boolean not null default false,
  bcg boolean not null default false,
  polio0 boolean not null default false,
  hepb0 boolean not null default false,
  notes text
);

-- clôture automatique de la grossesse à l'accouchement
create or replace function deliveries_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update pregnancies set status = 'accouchee', closed_at = new.delivered_at where id = new.pregnancy_id;
  return null;
end $$;
drop trigger if exists deliveries_after_trg on deliveries;
create trigger deliveries_after_trg after insert on deliveries for each row execute function deliveries_after();

-- ---------------------------------------------------------------- bloc opératoire
create table if not exists theatres (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  active boolean not null default true,
  unique (clinic_id, name)
);

create table if not exists surgeries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  admission_id uuid references admissions(id) on delete set null,
  theatre_id uuid not null references theatres(id) on delete restrict,
  surgeon_id uuid references profiles(id) on delete set null,
  anesthetist text,
  procedure text not null,
  urgency text not null default 'programmee' check (urgency in ('programmee','urgente')),
  scheduled_at timestamptz not null,
  duration_min integer not null default 60 check (duration_min between 10 and 900),
  anesthesia text check (anesthesia in ('generale','rachianesthesie','peridurale','locale','sedation')),
  asa integer check (asa between 1 and 5),
  status text not null default 'programmee' check (status in ('programmee','en_cours','terminee','annulee')),
  started_at timestamptz,
  ended_at timestamptz,
  checklist jsonb not null default '{}',
  report text,
  complications text,
  cancel_reason text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create index if not exists surgeries_idx on surgeries(clinic_id, scheduled_at);

-- numéro, chevauchement de salle, étapes de la check-list OMS obligatoires
create or replace function surgeries_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.number = 0 then new.number := next_counter(new.clinic_id, 'surgery'); end if;
  if new.status in ('programmee','en_cours') and exists (
    select 1 from surgeries s where s.theatre_id = new.theatre_id and s.id <> new.id and s.status in ('programmee','en_cours')
      and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min))
       && tstzrange(new.scheduled_at, new.scheduled_at + make_interval(mins => new.duration_min))) then
    raise exception 'La salle est déjà occupée sur ce créneau';
  end if;
  if tg_op = 'UPDATE' and new.status = 'en_cours' and old.status = 'programmee' then
    if coalesce((new.checklist -> 'sign_in' ->> 'done')::boolean, false) is not true
       or coalesce((new.checklist -> 'time_out' ->> 'done')::boolean, false) is not true then
      raise exception 'Check-list OMS : « avant l''anesthésie » et « avant l''incision » doivent être validées';
    end if;
    new.started_at := coalesce(new.started_at, now());
  end if;
  if tg_op = 'UPDATE' and new.status = 'terminee' and old.status <> 'terminee' then
    if coalesce((new.checklist -> 'sign_out' ->> 'done')::boolean, false) is not true then
      raise exception 'Check-list OMS : « avant la sortie de salle » doit être validée';
    end if;
    if coalesce(trim(new.report), '') = '' then raise exception 'Le compte rendu opératoire est obligatoire'; end if;
    new.ended_at := coalesce(new.ended_at, now());
  end if;
  if new.status = 'annulee' and coalesce(trim(new.cancel_reason), '') = '' then
    raise exception 'Indiquez le motif d''annulation';
  end if;
  return new;
end $$;
drop trigger if exists surgeries_before_trg on surgeries;
create trigger surgeries_before_trg before insert or update on surgeries for each row execute function surgeries_before();

-- salles par défaut (nouvelles cliniques et cliniques existantes)
create or replace function seed_theatres(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into theatres(clinic_id, name) values (p_clinic, 'Salle 1'), (p_clinic, 'Salle 2'), (p_clinic, 'Salle de césarienne')
  on conflict (clinic_id, name) do nothing;
end $$;
do $$ declare c uuid; begin
  for c in select id from clinics where not exists (select 1 from theatres t where t.clinic_id = clinics.id) loop
    perform seed_theatres(c);
  end loop;
end $$;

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
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  return v_clinic;
end $$;

-- ---------------------------------------------------------------- droits
select apply_tenant_policies('pregnancies', array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('anc_visits',  array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('deliveries',  array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('newborns',    array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('theatres',    array['admin']::staff_role[]);
select apply_tenant_policies('surgeries',   array['admin','medecin','infirmier']::staff_role[]);

do $$ declare t text; begin
  foreach t in array array['pregnancies','anc_visits','deliveries','newborns','surgeries'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  foreach t in array array['pregnancies','surgeries'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

grant select, insert, update, delete on pregnancies, anc_visits, deliveries, newborns, theatres, surgeries to authenticated;
grant select, insert, update on pregnancies, anc_visits, deliveries, newborns, theatres, surgeries to service_role;
