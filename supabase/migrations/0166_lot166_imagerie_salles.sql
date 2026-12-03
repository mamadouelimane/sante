-- Lot 166 : imagerie — liste de travail par appareil en temps réel (arrivée du patient, début d'examen) et indisponibilités
-- des appareils (panne, maintenance) avec examens à reprogrammer. Rejouable. Aucune colonne ajoutée à imaging_orders.
create table if not exists imaging_tracking (
  order_id uuid primary key references imaging_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  arrived_at timestamptz,
  started_at timestamptz,
  updated_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists imaging_downtimes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  device_id uuid not null references imaging_devices(id) on delete cascade,
  kind text not null check (kind in ('panne', 'maintenance')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  reason text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create index if not exists imaging_downtimes_dev on imaging_downtimes (device_id, starts_at);
do $$ declare t text; begin
  foreach t in array array['imaging_tracking', 'imaging_downtimes'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''imagerie'',''medecin'',''accueil'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''imagerie'',''medecin'',''accueil''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Pas de nouvel examen planifié sur un appareil indisponible à cette heure
create or replace function imaging_orders_downtime_check() returns trigger language plpgsql as $$
declare d imaging_downtimes;
begin
  if new.status = 'planifiee' and new.device_id is not null and new.scheduled_at is not null
     and (tg_op = 'INSERT' or new.device_id is distinct from old.device_id or new.scheduled_at is distinct from old.scheduled_at) then
    select * into d from imaging_downtimes where device_id = new.device_id and starts_at <= new.scheduled_at and (ends_at is null or ends_at > new.scheduled_at) limit 1;
    if d.id is not null then
      raise exception 'Appareil indisponible à cette heure (%)', case d.kind when 'panne' then 'panne' else 'maintenance' end;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists imaging_orders_downtime on imaging_orders;
create trigger imaging_orders_downtime before insert or update of device_id, scheduled_at, status on imaging_orders for each row execute function imaging_orders_downtime_check();

-- Reprogrammer un examen sur un autre appareil de la même modalité (ou plus tard)
create or replace function imaging_reassign(p_order uuid, p_device uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare o imaging_orders; d imaging_devices;
begin
  if not has_role('admin','imagerie','medecin','accueil') then raise exception 'Réservé au service d''imagerie'; end if;
  select * into o from imaging_orders where id = p_order and clinic_id = (select current_clinic_id()) for update;
  if o.id is null or o.status <> 'planifiee' then raise exception 'Examen non planifié'; end if;
  select * into d from imaging_devices where id = p_device and clinic_id = o.clinic_id and active;
  if d.id is null then raise exception 'Appareil introuvable'; end if;
  if d.modality is distinct from o.modality then raise exception 'Cet appareil ne fait pas ce type d''examen'; end if;
  update imaging_orders set device_id = d.id, scheduled_at = coalesce(p_at, o.scheduled_at) where id = o.id;
end $$;
revoke all on function imaging_reassign(uuid, uuid, timestamptz) from public, anon;
grant execute on function imaging_reassign(uuid, uuid, timestamptz) to authenticated;
