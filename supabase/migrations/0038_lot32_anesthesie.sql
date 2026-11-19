-- Lot 32 : anesthésie — consultation pré-anesthésique (CPA) et feuille d'anesthésie per-opératoire (constantes, médicaments, événements),
-- surveillance en salle de réveil et autorisation de sortie (score d'Aldrete).

create table if not exists anesthesia_consults (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgeries(id) on delete cascade,
  consulted_at timestamptz not null default now(),
  anesthetist_id uuid references profiles(id) on delete set null default auth.uid(),
  weight numeric(5, 1), height integer,
  asa integer not null check (asa between 1 and 5),
  mallampati integer check (mallampati between 1 and 4),
  mouth_opening_ok boolean, neck_mobility_ok boolean,
  difficult_airway boolean not null default false,
  allergies text, history text, current_treatments text,
  fasting_instructions text, premedication text,
  planned_technique text not null check (planned_technique in ('generale', 'rachianesthesie', 'peridurale', 'locoregionale', 'locale', 'sedation')),
  blood_ordered integer not null default 0 check (blood_ordered >= 0),
  consent boolean not null default false,
  fit_for_surgery boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  unique (surgery_id)
);

create table if not exists anesthesia_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgeries(id) on delete cascade unique,
  technique text,
  induction_at timestamptz,
  intubation text,
  end_at timestamptz,
  blood_loss_ml integer check (blood_loss_ml >= 0),
  fluids_ml integer check (fluids_ml >= 0),
  urine_ml integer check (urine_ml >= 0),
  incidents text,
  -- salle de réveil (SSPI) : score d'Aldrete à l'entrée et à la sortie (sortie autorisée à partir de 9/10)
  pacu_in_at timestamptz,
  pacu_out_at timestamptz,
  aldrete_in integer check (aldrete_in between 0 and 10),
  aldrete_out integer check (aldrete_out between 0 and 10),
  pacu_released_by uuid references profiles(id) on delete set null,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (pacu_out_at is null or (aldrete_out is not null and aldrete_out >= 9))
);

create table if not exists anesthesia_events (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  record_id uuid not null references anesthesia_records(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('constantes', 'medicament', 'evenement')),
  sys integer, dia integer, hr integer, spo2 integer, etco2 integer, temp numeric(3, 1),
  drug text, dose text, route text,
  note text,
  by_user uuid references profiles(id) on delete set null default auth.uid(),
  check (kind <> 'medicament' or (drug is not null and dose is not null)),
  check (kind <> 'constantes' or coalesce(sys, hr, spo2) is not null)
);
create index if not exists anesthesia_events_record on anesthesia_events(record_id, at);

alter table anesthesia_consults enable row level security;
alter table anesthesia_records enable row level security;
alter table anesthesia_events enable row level security;
do $$ declare t text; begin
  foreach t in array array['anesthesia_consults','anesthesia_records','anesthesia_events'] loop
    execute format('drop policy if exists %1$s_select on %1$s', t);
    execute format('drop policy if exists %1$s_insert on %1$s', t);
    execute format('drop policy if exists %1$s_update on %1$s', t);
    execute format('create policy %1$s_select on %1$s for select using (clinic_id = current_clinic_id() and has_role(''admin'',''medecin'',''infirmier'',''direction''))', t);
    execute format('create policy %1$s_insert on %1$s for insert with check (clinic_id = current_clinic_id() and has_role(''admin'',''medecin'',''infirmier''))', t);
    execute format('create policy %1$s_update on %1$s for update using (clinic_id = current_clinic_id() and has_role(''admin'',''medecin'',''infirmier'')) with check (clinic_id = current_clinic_id())', t);
    execute format('grant select, insert, update on %1$s to authenticated', t);
    execute format('revoke all on %1$s from anon', t);
    execute format('grant all on %1$s to service_role', t);
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;

-- la CPA reporte la classe ASA et la technique prévue sur l'intervention
create or replace function anesthesia_consults_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update surgeries set asa = new.asa,
    anesthesia = case when new.planned_technique in ('generale', 'rachianesthesie', 'peridurale', 'locale', 'sedation') then new.planned_technique else anesthesia end
  where id = new.surgery_id;
  return new;
end $$;
drop trigger if exists anesthesia_consults_after_trg on anesthesia_consults;
create trigger anesthesia_consults_after_trg after insert or update on anesthesia_consults for each row execute function anesthesia_consults_after();
revoke execute on function anesthesia_consults_after() from public, anon, authenticated;

-- sortie de salle de réveil : score d'Aldrete ≥ 9 exigé (contrôlé par la contrainte), auteur enregistré
create or replace function anesthesia_records_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.pacu_out_at is not null and (tg_op = 'INSERT' or old.pacu_out_at is null) then new.pacu_released_by := auth.uid(); end if;
  if new.end_at is not null and new.induction_at is not null and new.end_at < new.induction_at then raise exception 'Fin d''anesthésie antérieure à l''induction'; end if;
  return new;
end $$;
drop trigger if exists anesthesia_records_before_trg on anesthesia_records;
create trigger anesthesia_records_before_trg before insert or update on anesthesia_records for each row execute function anesthesia_records_before();
revoke execute on function anesthesia_records_before() from public, anon, authenticated;
