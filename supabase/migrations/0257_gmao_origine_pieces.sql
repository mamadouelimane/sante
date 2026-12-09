alter table public.work_order_parts add column receipt_item_id uuid references public.goods_receipt_items(id);
create index work_order_parts_receipt_idx on public.work_order_parts(receipt_item_id) where receipt_item_id is not null;
revoke update, delete on public.work_order_parts from authenticated;

create or replace function public.work_order_parts_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  part spare_parts%rowtype;
  job work_orders%rowtype;
  received integer;
  used bigint;
begin
  select * into job from work_orders where id = new.work_order_id and clinic_id = new.clinic_id for update;
  if not found or job.status in ('termine','cloture','annule') then raise exception 'Ordre de travail actif introuvable'; end if;
  select * into part from spare_parts where id = new.part_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Pièce inconnue'; end if;
  if part.quantity < new.quantity then raise exception 'Stock insuffisant : % disponible(s)', part.quantity; end if;
  if new.receipt_item_id is not null then
    select r.quantity into received from goods_receipt_items r
      join purchase_order_items i on i.id = r.order_item_id and i.clinic_id = r.clinic_id
    where r.id = new.receipt_item_id and r.clinic_id = new.clinic_id and i.spare_part_id = new.part_id
      and (r.expiry is null or r.expiry >= current_date) for update of r;
    if not found then raise exception 'Ligne de réception incompatible ou périmée'; end if;
    select coalesce(sum(quantity),0) into used from work_order_parts where receipt_item_id = new.receipt_item_id;
    if used + new.quantity > received then raise exception 'Quantité traçable restante insuffisante sur cette réception'; end if;
  end if;
  update spare_parts set quantity = quantity - new.quantity where id = part.id;
  new.unit_cost := part.unit_cost;
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  update work_orders set parts_cost = parts_cost + new.quantity * part.unit_cost where id = job.id;
  return new;
end $$;

create function public.maintenance_part_receipts()
returns table(id uuid, part_id uuid, part_name text, receipt_number text, lot text, remaining bigint)
language sql stable security invoker set search_path = public as $$
  select r.id, i.spare_part_id, p.name, g.number, r.lot_number, r.quantity - coalesce(used.total,0)
  from goods_receipt_items r
  join purchase_order_items i on i.id = r.order_item_id and i.clinic_id = r.clinic_id
  join spare_parts p on p.id = i.spare_part_id and p.clinic_id = r.clinic_id
  join goods_receipts g on g.id = r.receipt_id and g.clinic_id = r.clinic_id
  left join lateral (select sum(w.quantity) as total from work_order_parts w where w.receipt_item_id = r.id) used on true
  where r.clinic_id = current_clinic_id() and has_role('admin','technique')
    and p.quantity > 0 and r.quantity > coalesce(used.total,0)
    and (r.expiry is null or r.expiry >= current_date)
  order by g.received_at desc, r.id limit 250
$$;
revoke all on function public.maintenance_part_receipts() from public,anon;
grant execute on function public.maintenance_part_receipts() to authenticated;
