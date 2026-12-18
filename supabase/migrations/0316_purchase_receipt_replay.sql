-- Conserver les données de la première réception pour vérifier les rejeux.
alter table public.goods_receipts add column request_payload jsonb;

create or replace function public.receive_purchase_order_once(
  p_order uuid, p_delivery_note text, p_lines jsonb, p_request uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  receipt_id uuid;
  previous_payload jsonb;
  payload jsonb := jsonb_build_object('delivery_note', p_delivery_note, 'lines', p_lines);
begin
  if not coalesce(public.has_role('admin','achats','pharmacie','technique'), false) then
    raise exception 'Réception réservée aux achats, à la pharmacie et au service technique';
  end if;
  if p_request is null then raise exception 'Référence de réception manquante'; end if;

  perform 1 from public.purchase_orders
    where id = p_order and clinic_id = public.current_clinic_id() for update;
  if not found then raise exception 'Commande introuvable'; end if;

  select id, request_payload into receipt_id, previous_payload from public.goods_receipts
    where order_id = p_order and request_id = p_request and clinic_id = public.current_clinic_id();
  if found then
    if previous_payload is not null and previous_payload is distinct from payload then
      raise exception 'Cette réception a déjà été enregistrée avec des données différentes';
    end if;
    return receipt_id;
  end if;

  receipt_id := public.receive_purchase_order(p_order, p_delivery_note, p_lines);
  update public.goods_receipts set request_id = p_request, request_payload = payload where id = receipt_id;
  return receipt_id;
end;
$$;
