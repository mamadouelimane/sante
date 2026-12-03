-- Lot 176 : morgue — casiers déclarés (occupation), documents remis à la levée, frais de séjour selon le tarif de
-- l'établissement (aucun tarif par défaut : sans tarif, pas de frais calculés). Rejouable.
create table if not exists mortuary_drawers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (length(code) between 1 and 20),
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists mortuary_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  daily_fee integer check (daily_fee between 0 and 1000000),
  free_days integer check (free_days between 0 and 60),
  updated_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['mortuary_drawers', 'mortuary_settings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''direction'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''direction''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
alter table mortuary_stays add column if not exists documents text[] not null default '{}';
alter table mortuary_stays add column if not exists fee integer;

-- Durée facturable : jours entamés, moins les jours gratuits ; frais calculés à la levée si un tarif est fixé
create or replace function mortuary_fee(p_received timestamptz, p_released timestamptz, p_clinic uuid) returns integer language sql stable as $$
  select case when s.daily_fee is null then null
    else greatest(0, ceil(extract(epoch from (p_released - p_received)) / 86400)::int - coalesce(s.free_days, 0)) * s.daily_fee end
  from mortuary_settings s where s.clinic_id = p_clinic;
$$;
create or replace function mortuary_stays_extra() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from mortuary_drawers where clinic_id = new.clinic_id)
       and not exists (select 1 from mortuary_drawers where clinic_id = new.clinic_id and code = new.drawer and active) then
      raise exception 'Casier inconnu ou hors service : choisissez un casier déclaré';
    end if;
  elsif new.released_at is not null and old.released_at is null then
    new.fee := mortuary_fee(new.received_at, new.released_at, new.clinic_id);
  end if;
  return new;
end $$;
drop trigger if exists mortuary_stays_extra on mortuary_stays;
create trigger mortuary_stays_extra before insert or update of released_at on mortuary_stays for each row execute function mortuary_stays_extra();
