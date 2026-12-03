-- Lot 181 : urgences — unité d'hospitalisation de courte durée (UHCD) : début et fin de l'observation tracés, durée maximale
-- et délai d'alerte fixés par l'établissement (vides par défaut : pas d'alerte). Rejouable.
create table if not exists er_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  uhcd_max_hours integer check (uhcd_max_hours between 1 and 168),
  uhcd_alert_hours integer check (uhcd_alert_hours between 1 and 48),
  updated_at timestamptz not null default now()
);
create table if not exists er_observations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  er_visit_id uuid not null references er_visits(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome text
);
create unique index if not exists er_observations_open on er_observations (er_visit_id) where ended_at is null;
do $$ declare t text; begin
  foreach t in array array['er_settings', 'er_observations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
drop policy if exists er_settings_write on er_settings;
create policy er_settings_write on er_settings for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','direction'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','direction'));
grant insert, update on er_settings to authenticated;

create or replace function er_visits_observation() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'observation' and (tg_op = 'INSERT' or old.status is distinct from 'observation') then
    insert into er_observations (clinic_id, er_visit_id) values (new.clinic_id, new.id) on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.status = 'observation' and new.status <> 'observation' then
    update er_observations set ended_at = now(), outcome = coalesce(new.orientation, new.status) where er_visit_id = new.id and ended_at is null;
  end if;
  return null;
end $$;
drop trigger if exists er_visits_observation on er_visits;
create trigger er_visits_observation after insert or update of status on er_visits for each row execute function er_visits_observation();
-- patients déjà en observation : début repris à la dernière mise à jour du passage
insert into er_observations (clinic_id, er_visit_id, started_at)
select v.clinic_id, v.id, v.updated_at from er_visits v where v.status = 'observation' and not exists (select 1 from er_observations o where o.er_visit_id = v.id and o.ended_at is null);
