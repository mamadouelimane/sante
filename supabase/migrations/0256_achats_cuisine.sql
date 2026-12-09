alter table public.food_receptions
  add column supplier_id uuid references public.suppliers(id),
  add column order_id uuid references public.purchase_orders(id),
  add column delivery_reference text,
  add column quantity numeric(12,3) check (quantity > 0),
  add column unit text check (unit in ('kg','l','unite','colis')),
  add column exception_reason text;
create index food_receptions_order_idx on public.food_receptions(clinic_id,order_id) where order_id is not null;

create function public.guard_food_purchase_receipt() returns trigger
language plpgsql security definer set search_path = public as $$
declare supplier_name text;
begin
  if new.supplier_id is null or new.quantity is null or new.unit is null
    or coalesce(length(trim(new.delivery_reference)),0) < 2
  then raise exception 'Fournisseur référencé, quantité, unité et référence de livraison obligatoires'; end if;
  select name into supplier_name from suppliers where id = new.supplier_id and clinic_id = new.clinic_id;
  if not found then raise exception 'Fournisseur introuvable dans cet établissement'; end if;
  new.supplier := supplier_name;
  if new.order_id is null then
    if coalesce(length(trim(new.exception_reason)),0) < 5 then raise exception 'Justifiez la réception sans commande'; end if;
  elsif not exists (
    select 1 from purchase_orders o where o.id = new.order_id and o.clinic_id = new.clinic_id
      and o.supplier_id = new.supplier_id and o.status in ('approuve','envoye','partiel','recu')
  ) then raise exception 'Commande non approuvée ou fournisseur différent'; end if;
  if coalesce(length(trim(new.product)),0) < 2 then raise exception 'Produit obligatoire'; end if;
  if new.accepted and new.use_by is not null and new.use_by < current_date then
    raise exception 'La date limite est dépassée. Enregistrez un refus';
  end if;
  if auth.uid() is not null then new.recorded_by := auth.uid(); end if;
  return new;
end $$;
create trigger food_purchase_receipt_guard before insert on public.food_receptions
for each row when (new.supplier_id is not null or new.order_id is not null or new.delivery_reference is not null)
execute function public.guard_food_purchase_receipt();

-- Preserve legacy fixtures and imports under their existing service role.
create policy food_reception_trace_required on public.food_receptions as restrictive for insert to authenticated
with check (supplier_id is not null and delivery_reference is not null);
revoke update, delete on public.food_receptions from authenticated;
create trigger food_receptions_audit after insert on public.food_receptions
for each row execute function public.trg_audit();
