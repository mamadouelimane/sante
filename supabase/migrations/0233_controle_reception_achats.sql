create table public.purchase_receipt_exceptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  order_id uuid not null references public.purchase_orders(id) on delete cascade,
  item_id uuid not null references public.purchase_order_items(id) on delete cascade,
  request_id uuid not null,
  quantity integer not null check (quantity > 0),
  disposition text not null check (disposition in ('refuse','quarantaine')),
  lot_reference text check (length(lot_reference) <= 120),
  reason text not null check (length(reason) between 5 and 500),
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (order_id, request_id)
);
create index purchase_receipt_exceptions_order_idx on public.purchase_receipt_exceptions(clinic_id, order_id, recorded_at desc);

alter table public.purchase_receipt_exceptions enable row level security;
revoke all on public.purchase_receipt_exceptions from public, anon, authenticated;
grant select on public.purchase_receipt_exceptions to authenticated;
create policy purchase_receipt_exceptions_read on public.purchase_receipt_exceptions for select to authenticated using (
  clinic_id = public.current_clinic_id()
  and public.has_role('admin','achats','pharmacie','technique','direction','comptable')
);

create function public.record_purchase_receipt_exception(
  p_order uuid, p_item uuid, p_request uuid, p_quantity integer,
  p_disposition text, p_lot text, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
declare po public.purchase_orders;
begin
  if not public.has_role('admin','achats','pharmacie','technique') then raise exception 'Contrôle réservé aux agents de réception'; end if;
  select * into po from public.purchase_orders
    where id = p_order and clinic_id = public.current_clinic_id() for update;
  if not found then raise exception 'Commande indisponible'; end if;
  if exists (select 1 from public.purchase_receipt_exceptions where order_id = po.id and request_id = p_request) then return; end if;
  if po.status not in ('envoye','partiel') then raise exception 'Commande hors réception'; end if;
  if not exists (
    select 1 from public.purchase_order_items
    where id = p_item and clinic_id = po.clinic_id and order_id = po.id
  ) then raise exception 'Ligne de commande indisponible'; end if;
  insert into public.purchase_receipt_exceptions(clinic_id,order_id,item_id,request_id,quantity,disposition,lot_reference,reason,recorded_by)
  values (po.clinic_id,po.id,p_item,p_request,p_quantity,p_disposition,nullif(trim(p_lot),''),trim(p_reason),auth.uid());
end;
$$;
revoke all on function public.record_purchase_receipt_exception(uuid,uuid,uuid,integer,text,text,text) from public, anon;
grant execute on function public.record_purchase_receipt_exception(uuid,uuid,uuid,integer,text,text,text) to authenticated;
