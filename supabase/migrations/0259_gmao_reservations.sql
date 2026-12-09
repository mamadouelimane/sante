create table public.maintenance_part_reservations (
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  part_id uuid not null references public.spare_parts(id),
  clinic_id uuid not null references public.clinics(id),
  quantity integer not null check (quantity >= 0),
  updated_by uuid not null references public.profiles(id),
  updated_at timestamptz not null default now(),
  primary key(work_order_id,part_id)
);
create index maintenance_reservations_part on public.maintenance_part_reservations(part_id) where quantity > 0;
alter table public.maintenance_part_reservations enable row level security;
revoke all on public.maintenance_part_reservations from anon,authenticated;
grant select on public.maintenance_part_reservations to authenticated;
create policy maintenance_reservations_read on public.maintenance_part_reservations for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','technique','direction')
);

create function public.reserve_maintenance_part(p_order uuid,p_part uuid,p_quantity integer)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); stock integer; reserved bigint;
begin
  if c is null or not has_role('admin','technique') then raise exception 'Accès maintenance requis'; end if;
  if p_quantity is null or p_quantity < 0 then raise exception 'Quantité de réservation invalide'; end if;
  perform id from work_orders where id = p_order and clinic_id = c
    and status in ('ouvert','pris_en_charge','attente_piece') for update;
  if not found then raise exception 'Ordre de travail actif introuvable'; end if;
  select quantity into stock from spare_parts where id = p_part and clinic_id = c for update;
  if not found then raise exception 'Pièce introuvable'; end if;
  select coalesce(sum(r.quantity),0) into reserved from maintenance_part_reservations r
  join work_orders w on w.id = r.work_order_id
  where r.clinic_id = c and r.part_id = p_part and r.work_order_id <> p_order
    and w.status in ('ouvert','pris_en_charge','attente_piece');
  if p_quantity > greatest(stock - reserved,0) then raise exception 'Stock disponible insuffisant'; end if;
  insert into maintenance_part_reservations(work_order_id,part_id,clinic_id,quantity,updated_by)
  values(p_order,p_part,c,p_quantity,auth.uid())
  on conflict(work_order_id,part_id) do update set quantity = excluded.quantity,updated_by = excluded.updated_by,updated_at = now();
end $$;
revoke all on function public.reserve_maintenance_part(uuid,uuid,integer) from public,anon;
grant execute on function public.reserve_maintenance_part(uuid,uuid,integer) to authenticated;

create function public.consume_maintenance_reservation() returns trigger
language plpgsql security definer set search_path = public as $$
declare stock integer; reserved bigint;
begin
  perform id from work_orders where id = new.work_order_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Ordre de travail introuvable'; end if;
  select quantity into stock from spare_parts where id = new.part_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Pièce introuvable'; end if;
  select coalesce(sum(r.quantity),0) into reserved from maintenance_part_reservations r
  join work_orders w on w.id = r.work_order_id
  where r.clinic_id = new.clinic_id and r.part_id = new.part_id and r.work_order_id <> new.work_order_id
    and w.status in ('ouvert','pris_en_charge','attente_piece');
  if new.quantity > stock - reserved then raise exception 'Quantité indisponible après les réservations des autres interventions'; end if;
  update maintenance_part_reservations set quantity = greatest(quantity - new.quantity,0),
    updated_at = now(), updated_by = coalesce(auth.uid(),updated_by)
  where work_order_id = new.work_order_id and part_id = new.part_id and quantity > 0;
  return new;
end $$;
-- PostgreSQL runs same-event triggers alphabetically, before the existing stock debit.
create trigger maintenance_consume_reservation before insert on public.work_order_parts
for each row execute function public.consume_maintenance_reservation();
