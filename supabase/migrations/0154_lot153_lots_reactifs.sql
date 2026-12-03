-- Lot 153 : lots de réactifs du laboratoire (ISO 15189) — stock, péremption et stabilité après ouverture, mise en service,
-- lot rattaché à chaque résultat lors de la validation technique, traçabilité inverse (rappel de lot). Rejouable.

create table if not exists lab_reagent_lots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 2 and 120),
  manufacturer text,
  lot_number text not null check (length(trim(lot_number)) between 1 and 60),
  expiry date not null,
  stability_days integer check (stability_days between 1 and 730),
  opened_at date,
  quantity integer not null default 0 check (quantity >= 0),
  test_ids uuid[] not null default '{}',
  status text not null default 'en_stock' check (status in ('en_stock', 'en_service', 'epuise', 'retire')),
  received_at date not null default current_date,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, name, lot_number)
);
create index if not exists lab_reagent_lots_service_idx on lab_reagent_lots (clinic_id, status);
alter table lab_reagent_lots enable row level security;
drop policy if exists lab_reagent_lots_select on lab_reagent_lots;
drop policy if exists lab_reagent_lots_write on lab_reagent_lots;
create policy lab_reagent_lots_select on lab_reagent_lots for select using (clinic_id = (select current_clinic_id()) and has_role('admin','labo','qualite'));
create policy lab_reagent_lots_write on lab_reagent_lots for insert with check (clinic_id = (select current_clinic_id()) and has_role('admin','labo') and status = 'en_stock');
grant select, insert on lab_reagent_lots to authenticated;
revoke all on lab_reagent_lots from anon;
grant all on lab_reagent_lots to service_role;
drop trigger if exists lab_reagent_lots_audit on lab_reagent_lots;
create trigger lab_reagent_lots_audit after insert or update or delete on lab_reagent_lots for each row execute function trg_audit();

-- péremption effective : la plus proche entre la date du fabricant et la fin de stabilité après ouverture
create or replace function reagent_expiry(l lab_reagent_lots) returns date language sql immutable as $$
  select least(l.expiry, case when l.opened_at is not null and l.stability_days is not null then l.opened_at + l.stability_days end)
$$;

-- changement de statut : un lot périmé ne peut pas être mis en service ; l'ouverture est datée à la mise en service
create or replace function reagent_set_status(p_lot uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare l lab_reagent_lots;
begin
  if not has_role('admin','labo') then raise exception 'Réservé au laboratoire'; end if;
  if p_status not in ('en_service', 'epuise', 'retire') then raise exception 'Statut inconnu'; end if;
  select * into l from lab_reagent_lots where id = p_lot and clinic_id = (select current_clinic_id()) for update;
  if l.id is null then raise exception 'Lot introuvable'; end if;
  if p_status = 'en_service' then
    if l.status <> 'en_stock' then raise exception 'Seul un lot en stock peut être mis en service'; end if;
    if l.expiry < current_date then raise exception 'Lot périmé : mise en service impossible'; end if;
    update lab_reagent_lots set status = 'en_service', opened_at = coalesce(opened_at, current_date) where id = l.id;
  else
    update lab_reagent_lots set status = p_status where id = l.id;
  end if;
end $$;
revoke all on function reagent_set_status(uuid, text) from public, anon;
grant execute on function reagent_set_status(uuid, text) to authenticated;

-- chaque résultat garde les lots de réactifs en service au moment de sa validation technique
alter table lab_result_values add column if not exists reagent_lot_ids uuid[] not null default '{}';
create index if not exists lab_result_values_reagent_idx on lab_result_values using gin (reagent_lot_ids);
create or replace function lab_result_values_reagents() returns trigger language plpgsql security definer set search_path = public as $$
declare bad text;
begin
  if new.tech_at is not null and (tg_op = 'INSERT' or old.tech_at is null) and new.test_id is not null then
    select string_agg(l.name || ' lot ' || l.lot_number, ', ') into bad from lab_reagent_lots l
      where l.clinic_id = new.clinic_id and l.status = 'en_service' and new.test_id = any(l.test_ids) and reagent_expiry(l) < current_date;
    if bad is not null then raise exception 'Réactif périmé en service (%) : retirez-le et mettez un lot valide en service avant de valider', bad; end if;
    new.reagent_lot_ids := coalesce(array(select l.id from lab_reagent_lots l
      where l.clinic_id = new.clinic_id and l.status = 'en_service' and new.test_id = any(l.test_ids)), '{}');
  end if;
  return new;
end $$;
drop trigger if exists lab_result_values_reagents on lab_result_values;
create trigger lab_result_values_reagents before insert or update of tech_at on lab_result_values for each row execute function lab_result_values_reagents();
