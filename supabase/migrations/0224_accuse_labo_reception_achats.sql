-- Accusé du prescripteur et rejeu sans double réception du formulaire d'achat.
alter table public.lab_critical_calls
  add column acknowledged_at timestamptz,
  add column acknowledged_by uuid references public.profiles(id) on delete set null;

create policy lab_critical_calls_prescriber_read on public.lab_critical_calls
  for select to authenticated using (
    clinic_id = public.current_clinic_id()
    and public.has_role('medecin')
    and exists (
      select 1 from public.lab_orders o
      where o.id = lab_critical_calls.order_id and o.clinic_id = lab_critical_calls.clinic_id and o.doctor_id = auth.uid()
    )
  );

create function public.acknowledge_lab_critical_call(p_order uuid, p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.has_role('medecin'), false) then
    raise exception 'Accusé réservé au médecin prescripteur';
  end if;

  update public.lab_critical_calls c
  set acknowledged_at = coalesce(c.acknowledged_at, now()),
      acknowledged_by = case when c.acknowledged_at is null then auth.uid() else c.acknowledged_by end
  from public.lab_orders o
  where c.id = p_call and c.order_id = p_order and o.id = c.order_id
    and c.clinic_id = public.current_clinic_id() and o.clinic_id = c.clinic_id
    and o.doctor_id = auth.uid() and o.status <> 'annulee';

  if not found then raise exception 'Alerte introuvable pour ce prescripteur'; end if;
end;
$$;

revoke all on function public.acknowledge_lab_critical_call(uuid, uuid) from public, anon;
grant execute on function public.acknowledge_lab_critical_call(uuid, uuid) to authenticated;

alter table public.goods_receipts add column request_id uuid;
create unique index goods_receipts_order_request_idx
  on public.goods_receipts(order_id, request_id) where request_id is not null;

create function public.receive_purchase_order_once(
  p_order uuid, p_delivery_note text, p_lines jsonb, p_request uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
declare receipt_id uuid;
begin
  if not coalesce(public.has_role('admin','achats','pharmacie','technique'), false) then
    raise exception 'Réception réservée aux achats, à la pharmacie et au service technique';
  end if;
  if p_request is null then raise exception 'Référence de réception manquante'; end if;

  -- Le même verrou est pris par le circuit d'achat existant.
  perform 1 from public.purchase_orders
    where id = p_order and clinic_id = public.current_clinic_id() for update;
  if not found then raise exception 'Commande introuvable'; end if;

  select id into receipt_id from public.goods_receipts
    where order_id = p_order and request_id = p_request and clinic_id = public.current_clinic_id();
  if found then return receipt_id; end if;

  receipt_id := public.receive_purchase_order(p_order, p_delivery_note, p_lines);
  update public.goods_receipts set request_id = p_request where id = receipt_id;
  return receipt_id;
end;
$$;

revoke all on function public.receive_purchase_order_once(uuid, text, jsonb, uuid) from public, anon;
grant execute on function public.receive_purchase_order_once(uuid, text, jsonb, uuid) to authenticated;
-- Une demande de lit n'est satisfaite que lorsqu'un lit est associé au séjour.
create or replace function public.admissions_fulfil_bed_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.bed_id is not null and new.status = 'en_cours' then
    update public.bed_requests set
      status = 'attribuee', admission_id = new.id, handled_by = auth.uid(), handled_at = now()
    where clinic_id = new.clinic_id and patient_id = new.patient_id and status = 'en_attente';
  end if;
  return new;
end;
$$;

drop trigger admissions_fulfil_bed_request_trg on public.admissions;
create trigger admissions_fulfil_bed_request_trg
  after insert or update of bed_id on public.admissions
  for each row execute function public.admissions_fulfil_bed_request();
