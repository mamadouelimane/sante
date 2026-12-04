-- PRO13 : gestion des lits renforcée.
-- Existant : tableau des lits, capacité, demandes de lit, sorties prévues et anticipées, transferts entre services,
-- références vers d'autres établissements. Ajouts : niveau de tension hospitalière (seuils propres à
-- l'établissement, désactivé tant qu'ils ne sont pas saisis) avec journal des mesures, et transfert d'un patient
-- hospitalisé vers un autre hôpital (recherche de place, accord, transport, documents, départ libérant le lit).

create table if not exists hospital_tension_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  enabled boolean not null default false,
  vigilance_pct integer check (vigilance_pct between 1 and 200),
  tension_pct integer check (tension_pct between 1 and 200),
  crisis_pct integer check (crisis_pct between 1 and 200),
  waiting_tension integer check (waiting_tension >= 0),
  updated_at timestamptz not null default now(),
  check (vigilance_pct is null or tension_pct is null or vigilance_pct < tension_pct),
  check (tension_pct is null or crisis_pct is null or tension_pct < crisis_pct)
);
create table if not exists hospital_tension_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  at timestamptz not null default now(),
  level text not null check (level in ('normal', 'vigilance', 'tension', 'crise')),
  occupancy_pct integer, free_beds integer, waiting integer,
  measures text[] not null default '{}',
  notes text,
  declared_by uuid references profiles(id) default auth.uid()
);
create table if not exists external_transfers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null,
  admission_id uuid not null references admissions(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  facility_id uuid references partner_facilities(id) on delete set null,
  facility_name text,
  reason text not null check (length(trim(reason)) > 0),
  specialty text,
  urgency text not null default 'normale' check (urgency in ('urgente', 'normale')),
  status text not null default 'recherche' check (status in ('recherche', 'accepte', 'refuse', 'parti', 'annule')),
  contacted_name text, contacted_at timestamptz,
  refusal_reason text,
  transport text check (transport in ('ambulance', 'samu', 'famille', 'autre')),
  departure_at timestamptz,
  doc_letter boolean not null default false,
  doc_summary boolean not null default false,
  doc_imaging boolean not null default false,
  doc_consent boolean not null default false,
  belongings_returned boolean not null default false,
  requested_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, number),
  check (facility_id is not null or facility_name is not null)
);
create unique index if not exists external_transfers_open on external_transfers(admission_id) where status in ('recherche', 'accepte');

create or replace function external_transfers_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'TRE-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'transfert_ext')::text, 4, '0');
    if not exists (select 1 from admissions where id = new.admission_id and status = 'en_cours') then raise exception 'Le patient n''est plus hospitalisé.'; end if;
  else
    new.number := old.number;
    if old.status in ('parti', 'annule', 'refuse') and new.status <> old.status then raise exception 'Ce transfert est clos.'; end if;
    if new.status = 'refuse' and coalesce(trim(new.refusal_reason), '') = '' then raise exception 'Indiquez le motif du refus.'; end if;
    if new.status = 'accepte' and coalesce(trim(new.contacted_name), '') = '' then raise exception 'Indiquez le médecin qui a accepté le patient.'; end if;
    if new.status = 'parti' then
      if old.status <> 'accepte' then raise exception 'Le départ suppose l''accord de l''établissement d''accueil.'; end if;
      if new.transport is null then raise exception 'Indiquez le mode de transport.'; end if;
      if not (new.doc_letter and new.doc_summary) then raise exception 'La lettre de transfert et le résumé médical doivent accompagner le patient.'; end if;
      new.departure_at := coalesce(new.departure_at, now());
    end if;
    if new.status = 'accepte' and old.status <> 'accepte' then new.contacted_at := coalesce(new.contacted_at, now()); end if;
  end if;
  return new;
end $$;
drop trigger if exists external_transfers_before on external_transfers;
create trigger external_transfers_before before insert or update on external_transfers for each row execute function external_transfers_before();

do $$ declare t text; begin
  foreach t in array array['hospital_tension_settings', 'hospital_tension_log', 'external_transfers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''medecin'', ''infirmier'', ''accueil'', ''direction''))', t || '_read', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
  end loop;
end $$;
drop policy if exists hospital_tension_settings_write on hospital_tension_settings;
create policy hospital_tension_settings_write on hospital_tension_settings for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction')) with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
drop policy if exists hospital_tension_log_insert on hospital_tension_log;
create policy hospital_tension_log_insert on hospital_tension_log for insert to authenticated with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction', 'medecin', 'infirmier'));
drop policy if exists external_transfers_write on external_transfers;
create policy external_transfers_write on external_transfers for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'medecin', 'infirmier')) with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'medecin', 'infirmier'));

create or replace function seed_demo_tension(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from hospital_tension_settings where clinic_id = p_clinic) then return 0; end if;
  -- seuils indicatifs pour la démonstration : chaque établissement fixe les siens
  insert into hospital_tension_settings(clinic_id, enabled, vigilance_pct, tension_pct, crisis_pct, waiting_tension) values (p_clinic, true, 85, 95, 100, 5);
  insert into hospital_tension_log(clinic_id, at, level, occupancy_pct, free_beds, waiting, measures, notes) values
    (p_clinic, now() - interval '9 days', 'tension', 96, 4, 7, array['Sorties anticipées', 'Déprogrammation des admissions non urgentes'], 'Afflux de patients en saison des pluies (exemple de démonstration)'),
    (p_clinic, now() - interval '7 days', 'normal', 81, 22, 1, '{}', 'Retour à la normale');
  return 1;
end $$;
revoke execute on function seed_demo_tension(uuid) from public, anon, authenticated;
grant execute on function seed_demo_tension(uuid) to service_role;
select seed_demo_tension(id) from clinics where is_demo;
