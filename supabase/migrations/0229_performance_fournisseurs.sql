-- Indicateurs calculés sur toutes les commandes transmises au fournisseur.
create function public.supplier_purchase_performance()
returns table (
  supplier_id uuid, orders bigint, ordered_amount numeric,
  due_orders bigint, on_time_orders bigint, overdue_open bigint
)
language sql stable security invoker set search_path = public as $$
  with office as (
    select public.current_clinic_id() as clinic_id,
           (now() at time zone 'Africa/Dakar')::date as today
  ),
  scored as (
    select po.supplier_id, po.total, po.status, po.expected_date, office.today,
           (receipt.last_receipt at time zone 'Africa/Dakar')::date as completed_on
    from public.purchase_orders po
    join office on office.clinic_id = po.clinic_id
    left join lateral (
      select max(gr.received_at) as last_receipt from public.goods_receipts gr
      where gr.order_id = po.id and gr.clinic_id = po.clinic_id and po.status = 'recu'
    ) receipt on true
    where public.has_role('admin','achats','direction','comptable','pharmacie','technique')
      and po.status in ('envoye','partiel','recu')
  )
  select supplier_id, count(*), sum(total),
    count(*) filter (where expected_date < today or completed_on is not null and expected_date is not null),
    count(*) filter (where completed_on <= expected_date),
    count(*) filter (where status in ('envoye','partiel') and expected_date < today)
  from scored
  group by supplier_id;
$$;
revoke all on function public.supplier_purchase_performance() from public, anon;
grant execute on function public.supplier_purchase_performance() to authenticated;
