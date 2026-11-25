-- Lot 108 : bloc opératoire.
--  * Vacations par spécialité (jours et heures réservés par salle), libération à J-2, indicateurs d'utilisation
--    (occupation, retard du premier patient, temps entre deux patients, dépassements, annulations le jour même).
--  * Fiches de préférences par chirurgien et intervention (installation, plateaux, consommables, implants).
--  * Consentement éclairé signé et marquage du site avant une intervention programmée.
--  * Comptage des compresses, aiguilles et instruments : un écart non résolu bloque la fin de l'intervention.
--  * Traçabilité des implants (GS1 : référence, lot, série) et recherche des patients en cas de rappel.
--  * Parcours ERAS (observance item par item), score d'Apgar chirurgical, surveillance des infections du site
--    opératoire à 30 jours (90 avec implant), revue de morbidité et mortalité.

-- ---------------------------------------------------------------- interventions : temps et annulations
alter table surgeries add column if not exists side text check (side in ('gauche', 'droite', 'bilateral', 'sans_objet'));
alter table surgeries add column if not exists site_marked boolean not null default false;
alter table surgeries add column if not exists in_room_at timestamptz;
alter table surgeries add column if not exists incision_at timestamptz;
alter table surgeries add column if not exists closure_at timestamptz;
alter table surgeries add column if not exists out_room_at timestamptz;
alter table surgeries add column if not exists cancelled_at timestamptz;
alter table surgeries add column if not exists cancel_category text check (cancel_category in ('patient', 'non_a_jeun', 'materiel', 'anesthesie', 'chirurgien', 'salle', 'urgence_prioritaire', 'administratif', 'autre'));
alter table surgeries add column if not exists specialty text;

-- ---------------------------------------------------------------- 1. vacations
create table if not exists theatre_blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  theatre_id uuid not null references theatres(id) on delete cascade,
  weekday int not null check (weekday between 1 and 7),          -- 1 = lundi
  start_time time not null,
  end_time time not null check (end_time > start_time),
  specialty text not null,
  surgeon_id uuid references profiles(id) on delete set null,
  release_hours int not null default 48 check (release_hours between 0 and 336),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
select apply_tenant_policies('theatre_blocks', array['admin', 'direction', 'medecin']::staff_role[]);

-- occupation des vacations sur une période : minutes réservées, minutes programmées, libération
create or replace function theatre_block_days(p_from date, p_to date)
returns table(block_id uuid, day date, theatre_id uuid, theatre text, specialty text, start_at timestamptz, end_at timestamptz, block_min int, booked_min int, released boolean)
language sql stable security definer set search_path = public as $$
  select b.id, d::date, b.theatre_id, t.name, b.specialty,
    (d::date + b.start_time) at time zone 'UTC', (d::date + b.end_time) at time zone 'UTC',
    (extract(epoch from (b.end_time - b.start_time)) / 60)::int,
    coalesce((select sum(extract(epoch from (least(s.scheduled_at + make_interval(mins => s.duration_min), (d::date + b.end_time) at time zone 'UTC')
                                              - greatest(s.scheduled_at, (d::date + b.start_time) at time zone 'UTC'))) / 60)::int
              from surgeries s where s.theatre_id = b.theatre_id and s.status <> 'annulee'
                and s.scheduled_at < (d::date + b.end_time) at time zone 'UTC' and s.scheduled_at + make_interval(mins => s.duration_min) > (d::date + b.start_time) at time zone 'UTC'), 0),
    -- vacation libérée : aucune intervention programmée à moins de release_hours du début
    not exists (select 1 from surgeries s where s.theatre_id = b.theatre_id and s.status <> 'annulee'
                  and s.scheduled_at < (d::date + b.end_time) at time zone 'UTC' and s.scheduled_at + make_interval(mins => s.duration_min) > (d::date + b.start_time) at time zone 'UTC')
      and now() > (d::date + b.start_time) at time zone 'UTC' - make_interval(hours => b.release_hours)
  from theatre_blocks b join theatres t on t.id = b.theatre_id
    cross join generate_series(p_from, p_to, interval '1 day') d
  where b.clinic_id = current_clinic_id() and b.active and extract(isodow from d) = b.weekday
$$;

-- ---------------------------------------------------------------- 2. fiches de préférences
create table if not exists preference_cards (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgeon_id uuid not null references profiles(id) on delete cascade,
  procedure text not null,
  positioning text,
  sets uuid[] not null default '{}',             -- plateaux stériles (module Stérilisation)
  instruments text,
  consumables text,                               -- une ligne par consommable : quantité × libellé
  implants text,
  notes text,
  updated_at timestamptz not null default now(),
  unique (clinic_id, surgeon_id, procedure)
);
select apply_tenant_policies('preference_cards', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 3. consentement
create table if not exists surgical_consents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null unique references surgeries(id) on delete cascade,
  signer_name text not null check (length(trim(signer_name)) >= 3),
  relationship text not null default 'patient' check (relationship in ('patient', 'parent', 'tuteur', 'representant')),
  risks_explained text not null check (length(trim(risks_explained)) >= 10),
  alternatives text,
  interpreter text,
  signature text,                                 -- image de la signature (data URL), facultative si empreinte ou croix attestée
  witness text,
  explained_by uuid references profiles(id) on delete set null default auth.uid(),
  signed_at timestamptz not null default now()
);
select apply_tenant_policies('surgical_consents', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 4. comptage
create table if not exists surgical_counts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgeries(id) on delete cascade,
  item text not null check (item in ('compresses', 'champs', 'aiguilles', 'lames', 'instruments', 'autre')),
  initial int not null check (initial >= 0),
  added int not null default 0 check (added >= 0),
  final int check (final >= 0),
  resolution text,                                -- écart : recherche faite, radiographie, décision
  counted_by uuid references profiles(id) on delete set null default auth.uid(),
  verified_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (surgery_id, item)
);
select apply_tenant_policies('surgical_counts', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 5. implants
create table if not exists surgery_implants (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgeries(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  description text not null,
  manufacturer text,
  gtin text, lot text, serial text, expiry date,
  site text,
  implanted_at timestamptz not null default now(),
  implanted_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists surgery_implants_lot on surgery_implants(clinic_id, gtin, lot);
select apply_tenant_policies('surgery_implants', array['admin', 'medecin', 'infirmier']::staff_role[]);

create or replace function implant_recall(p_query text)
returns table(implant_id uuid, patient_id uuid, patient text, file_number text, phone text, description text, gtin text, lot text, serial text, implanted_at timestamptz, surgery_id uuid)
language sql stable security definer set search_path = public as $$
  select i.id, p.id, p.first_name || ' ' || p.last_name, p.file_number, p.phone, i.description, i.gtin, i.lot, i.serial, i.implanted_at, i.surgery_id
  from surgery_implants i join patients p on p.id = i.patient_id
  where i.clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction', 'qualite')
    and length(trim(p_query)) >= 3 and (i.lot ilike trim(p_query) or i.gtin = trim(p_query) or i.serial ilike trim(p_query) or i.description ilike '%' || trim(p_query) || '%' or i.manufacturer ilike '%' || trim(p_query) || '%')
  order by i.implanted_at desc
$$;

-- ---------------------------------------------------------------- 6. ERAS
create table if not exists eras_pathways (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null,
  items text[] not null,
  active boolean not null default true,
  unique (clinic_id, name)
);
create table if not exists surgery_eras (
  surgery_id uuid primary key references surgeries(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pathway_id uuid not null references eras_pathways(id) on delete restrict,
  items jsonb not null default '{}',              -- item → true (fait) / false (non fait)
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
select apply_tenant_policies('eras_pathways', array['admin', 'medecin']::staff_role[]);
select apply_tenant_policies('surgery_eras', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 7. score d'Apgar chirurgical (Gawande 2007)
create or replace function surgical_apgar(p_surgery uuid) returns int
language sql stable security definer set search_path = public as $$
  with r as (select * from anesthesia_records where surgery_id = p_surgery order by created_at desc limit 1),
  ev as (select min(round((e.sys + 2 * e.dia) / 3.0)) as map, min(e.hr) as hr from anesthesia_events e join r on r.id = e.record_id where e.sys is not null or e.hr is not null)
  select case when (select count(*) from r) = 0 or ((select map from ev) is null and (select hr from ev) is null and (select blood_loss_ml from r) is null) then null else
    (case when (select blood_loss_ml from r) is null then 3 when (select blood_loss_ml from r) > 1000 then 0 when (select blood_loss_ml from r) > 600 then 1 when (select blood_loss_ml from r) > 100 then 2 else 3 end)
    + (case when (select map from ev) is null then 3 when (select map from ev) < 40 then 0 when (select map from ev) < 55 then 1 when (select map from ev) < 70 then 2 else 3 end)
    + (case when (select hr from ev) is null then 2 when (select hr from ev) > 85 then 0 when (select hr from ev) > 75 then 1 when (select hr from ev) > 65 then 2 when (select hr from ev) > 55 then 3 else 4 end) end
$$;

-- ---------------------------------------------------------------- 8. infections du site opératoire et revue de morbidité-mortalité
create table if not exists ssi_followups (
  surgery_id uuid primary key references surgeries(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  due_on date not null,
  contacted_on date, method text check (method in ('consultation', 'telephone', 'hospitalisation')),
  infection boolean, depth text check (depth in ('superficielle', 'profonde', 'organe_espace')),
  criteria text, contacted_by uuid references profiles(id) on delete set null
);
create table if not exists mm_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid references surgeries(id) on delete set null,
  kind text not null check (kind in ('complication', 'reprise', 'deces', 'infection', 'autre')),
  clavien int check (clavien between 1 and 5),
  description text not null,
  status text not null default 'a_revoir' check (status in ('a_revoir', 'revu')),
  reviewed_on date, analysis text, avoidable text check (avoidable in ('evitable', 'peut_etre', 'non')), actions text,
  created_at timestamptz not null default now()
);
select apply_tenant_policies('ssi_followups', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('mm_cases', array['admin', 'medecin', 'direction', 'qualite']::staff_role[]);

create or replace function ssi_record(p_surgery uuid, p_method text, p_infection boolean, p_depth text, p_criteria text) returns void
language plpgsql security definer set search_path = public as $$
declare s surgeries;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into s from surgeries where id = p_surgery and clinic_id = current_clinic_id();
  if s.id is null then raise exception 'Intervention introuvable'; end if;
  if p_infection and (p_depth is null or coalesce(trim(p_criteria), '') = '') then raise exception 'Infection : précisez la profondeur et les critères (pus, germe, signes)'; end if;
  update ssi_followups set contacted_on = current_date, method = p_method, infection = p_infection, depth = case when p_infection then p_depth end,
    criteria = nullif(trim(p_criteria), ''), contacted_by = auth.uid() where surgery_id = s.id;
  if not found then raise exception 'Aucun suivi prévu pour cette intervention'; end if;
  if p_infection then
    insert into mm_cases(clinic_id, surgery_id, kind, description) values (s.clinic_id, s.id, 'infection', 'Infection du site opératoire (' || p_depth || ') : ' || trim(p_criteria));
  end if;
end $$;

create or replace function mm_review(p_case uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'direction', 'qualite') then raise exception 'Réservé au comité'; end if;
  if coalesce(trim(p->>'analysis'), '') = '' or coalesce(trim(p->>'actions'), '') = '' or (p->>'avoidable') is null then
    raise exception 'Indiquez l''analyse, le caractère évitable et les actions'; end if;
  update mm_cases set status = 'revu', reviewed_on = coalesce((p->>'reviewed_on')::date, current_date), analysis = trim(p->>'analysis'), avoidable = p->>'avoidable',
    actions = trim(p->>'actions'), clavien = coalesce((p->>'clavien')::int, clavien) where id = p_case and clinic_id = current_clinic_id();
  if not found then raise exception 'Dossier introuvable'; end if;
end $$;

-- ---------------------------------------------------------------- garde-fous de l'intervention
create or replace function surgeries_safety() returns trigger language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if tg_op = 'UPDATE' and new.status = 'en_cours' and old.status = 'programmee' then
    if new.urgency <> 'urgente' and not exists (select 1 from surgical_consents where surgery_id = new.id) then
      raise exception 'Consentement éclairé non signé : à recueillir avant une intervention programmée';
    end if;
    new.in_room_at := coalesce(new.in_room_at, new.started_at, now());
  end if;
  if tg_op = 'UPDATE' and new.status = 'terminee' and old.status <> 'terminee' then
    if not exists (select 1 from surgical_counts where surgery_id = new.id) then
      raise exception 'Comptage des compresses, aiguilles et instruments non enregistré';
    end if;
    for c in select * from surgical_counts where surgery_id = new.id loop
      if c.final is null then raise exception 'Comptage final manquant (%)', c.item; end if;
      if c.final <> c.initial + c.added and coalesce(trim(c.resolution), '') = '' then
        raise exception 'Écart de comptage (%) : % attendus, % comptés. Recherche et résolution obligatoires avant la fin', c.item, c.initial + c.added, c.final;
      end if;
    end loop;
    new.out_room_at := coalesce(new.out_room_at, new.ended_at, now());
  end if;
  if tg_op = 'UPDATE' and new.status = 'annulee' and old.status <> 'annulee' then new.cancelled_at := now(); end if;
  return new;
end $$;
drop trigger if exists surgeries_safety_trg on surgeries;
create trigger surgeries_safety_trg before update on surgeries for each row execute function surgeries_safety();

create or replace function surgeries_after_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'terminee' and old.status <> 'terminee' then
    insert into ssi_followups(clinic_id, surgery_id, due_on)
      values (new.clinic_id, new.id, (coalesce(new.ended_at, now()) + case when exists (select 1 from surgery_implants where surgery_id = new.id) then interval '90 days' else interval '30 days' end)::date)
      on conflict do nothing;
    if coalesce(trim(new.complications), '') not in ('', 'aucune', 'Aucune', 'néant', 'Néant') then
      insert into mm_cases(clinic_id, surgery_id, kind, description) values (new.clinic_id, new.id, 'complication', trim(new.complications));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists surgeries_after_done_trg on surgeries;
create trigger surgeries_after_done_trg after update on surgeries for each row execute function surgeries_after_done();

-- ---------------------------------------------------------------- indicateurs
create or replace function theatre_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from surgeries where clinic_id = current_clinic_id() and scheduled_at >= p_from and scheduled_at < p_to + 1),
  done as (select *, coalesce(in_room_at, started_at) as t_in, coalesce(out_room_at, ended_at) as t_out from s where status = 'terminee'),
  firsts as (select distinct on (theatre_id, scheduled_at::date) * from done order by theatre_id, scheduled_at::date, scheduled_at),
  turn as (select extract(epoch from (d.t_in - lag(d.t_out) over (partition by d.theatre_id, d.scheduled_at::date order by d.t_in))) / 60 as gap from done d),
  blk as (select * from theatre_block_days(p_from, p_to)),
  used as (select sum(extract(epoch from (least(d.t_out, b.end_at) - greatest(d.t_in, b.start_at))) / 60) as m
           from blk b join done d on d.theatre_id = b.theatre_id and d.t_in < b.end_at and d.t_out > b.start_at)
  select jsonb_build_object(
    'scheduled', (select count(*) from s),
    'done', (select count(*) from done),
    'block_min', (select coalesce(sum(block_min), 0) from blk),
    'used_min', (select coalesce(m, 0)::int from used),
    'released', (select count(*) from blk where released),
    'first_cases', (select count(*) from firsts),
    'first_on_time', (select count(*) from firsts where t_in <= scheduled_at + interval '15 minutes'),
    'turnover_median', (select percentile_cont(0.5) within group (order by gap) from turn where gap between 0 and 240),
    'overruns', (select count(*) from done where t_out > scheduled_at + make_interval(mins => duration_min + 30)),
    'cancel_same_day', (select count(*) from s where status = 'annulee' and cancelled_at::date = scheduled_at::date),
    'cancel_by', (select coalesce(jsonb_object_agg(coalesce(cancel_category, 'autre'), n), '{}') from (select cancel_category, count(*) n from s where status = 'annulee' group by 1) x),
    'checklist_full', (select count(*) from done where (checklist -> 'sign_out' ->> 'done')::boolean),
    'consent', (select count(*) from done where exists (select 1 from surgical_consents c where c.surgery_id = done.id)),
    'ssi_due', (select count(*) from ssi_followups f join surgeries x on x.id = f.surgery_id where x.clinic_id = current_clinic_id() and f.contacted_on is null and f.due_on <= current_date),
    'ssi_followed', (select count(*) from ssi_followups f join done on done.id = f.surgery_id where f.contacted_on is not null),
    'ssi_infected', (select count(*) from ssi_followups f join done on done.id = f.surgery_id where f.infection),
    'apgar_low', (select count(*) from done where surgical_apgar(done.id) <= 4),
    'eras_items', (select coalesce(sum((select count(*) from jsonb_each(e.items))), 0) from surgery_eras e join done on done.id = e.surgery_id),
    'eras_done', (select coalesce(sum((select count(*) from jsonb_each(e.items) j where j.value = 'true'::jsonb)), 0) from surgery_eras e join done on done.id = e.surgery_id),
    'mm_open', (select count(*) from mm_cases where clinic_id = current_clinic_id() and status = 'a_revoir'))
$$;

-- ---------------------------------------------------------------- droits
grant select, insert, update, delete on theatre_blocks, preference_cards, surgical_consents, surgical_counts, surgery_implants, eras_pathways, surgery_eras, ssi_followups, mm_cases to authenticated;
grant all on theatre_blocks, preference_cards, surgical_consents, surgical_counts, surgery_implants, eras_pathways, surgery_eras, ssi_followups, mm_cases to service_role;
revoke insert, update, delete on ssi_followups from authenticated;
revoke update, delete on mm_cases from authenticated;
do $$ declare t text; begin
  foreach t in array array['theatre_blocks', 'preference_cards', 'surgical_consents', 'surgical_counts', 'surgery_implants', 'eras_pathways', 'surgery_eras', 'ssi_followups', 'mm_cases'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function theatre_block_days(date, date), theatre_indicators(date, date), implant_recall(text), surgical_apgar(uuid), ssi_record(uuid, text, boolean, text, text), mm_review(uuid, jsonb) from public, anon;
grant execute on function theatre_block_days(date, date), theatre_indicators(date, date), implant_recall(text), surgical_apgar(uuid), ssi_record(uuid, text, boolean, text, text), mm_review(uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------- données de démonstration
insert into eras_pathways(clinic_id, name, items)
  select c.id, x.n, x.i from clinics c, (values
    ('Chirurgie digestive (ERAS Society)', array['Information et éducation préopératoires', 'Jeûne court (solides 6 h, liquides clairs 2 h)', 'Boisson sucrée 2 h avant', 'Pas de préparation colique systématique',
      'Antibioprophylaxie dans l''heure avant l''incision', 'Prévention thromboembolique', 'Prévention des nausées et vomissements', 'Normothermie peropératoire',
      'Remplissage restrictif (bilan équilibré)', 'Analgésie sans morphine si possible', 'Pas de sonde gastrique laissée', 'Alimentation orale dès J0', 'Lever le jour même', 'Retrait de la sonde urinaire à J1']),
    ('Césarienne (ERAS Society)', array['Information préopératoire', 'Jeûne court et boisson sucrée', 'Antibioprophylaxie avant l''incision', 'Prévention de l''hypotension après rachianesthésie',
      'Normothermie', 'Peau à peau et allaitement précoces', 'Alimentation dès les 2 premières heures', 'Lever dans les 6 heures', 'Retrait de la sonde urinaire avant 12 h', 'Prévention thromboembolique adaptée']),
    ('Orthopédie (prothèse de hanche ou de genou)', array['Information et éducation préopératoires', 'Jeûne court et boisson sucrée', 'Antibioprophylaxie dans l''heure', 'Acide tranexamique',
      'Anesthésie locorégionale ou infiltration', 'Prévention thromboembolique', 'Pas de drain ni de sonde urinaire systématiques', 'Lever et kinésithérapie à J0']))
    as x(n, i)
  on conflict do nothing;
do $$ declare c uuid; t1 uuid; t2 uuid;
begin
  for c in select id from clinics loop
    select id into t1 from theatres where clinic_id = c and name = 'Salle 1';
    select id into t2 from theatres where clinic_id = c and name = 'Salle 2';
    if t1 is not null and not exists (select 1 from theatre_blocks where clinic_id = c) then
      insert into theatre_blocks(clinic_id, theatre_id, weekday, start_time, end_time, specialty) values
        (c, t1, 1, '08:00', '14:00', 'Chirurgie générale'), (c, t1, 3, '08:00', '14:00', 'Chirurgie générale'), (c, t1, 5, '08:00', '14:00', 'Orthopédie'),
        (c, t1, 2, '08:00', '14:00', 'Gynécologie-obstétrique'), (c, t1, 4, '08:00', '14:00', 'Urologie');
      if t2 is not null then
        insert into theatre_blocks(clinic_id, theatre_id, weekday, start_time, end_time, specialty) values
          (c, t2, 1, '08:00', '13:00', 'ORL'), (c, t2, 2, '08:00', '13:00', 'Orthopédie'), (c, t2, 4, '08:00', '13:00', 'Chirurgie pédiatrique');
      end if;
    end if;
  end loop;
end $$;
