alter table public.lab_critical_calls
  add column retry_call_id uuid references public.lab_critical_calls(id) on delete set null;

create index lab_critical_calls_queue_idx
  on public.lab_critical_calls(clinic_id, detected_at, id)
  where retry_call_id is null;

create function public.retry_lab_critical_call(p_order uuid, p_call uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  previous public.lab_critical_calls;
  next_call uuid;
begin
  if not public.has_role('admin','labo') then raise exception 'Nouvelle tentative réservée au laboratoire'; end if;

  -- Sérialise les nouvelles tentatives d'une même demande.
  perform 1 from public.lab_orders
    where id = p_order and clinic_id = public.current_clinic_id() and status <> 'annulee'
    for update;
  if not found then raise exception 'Demande indisponible'; end if;

  select * into previous from public.lab_critical_calls
  where id = p_call and order_id = p_order and clinic_id = public.current_clinic_id()
  for update;
  if not found or previous.status <> 'injoignable' then raise exception 'Alerte sans appel infructueux'; end if;
  if previous.retry_call_id is not null then return previous.retry_call_id; end if;

  insert into public.lab_critical_calls(clinic_id, order_id, patient_id, detail, detected_at, escalated_at, acknowledged_at, acknowledged_by)
  values (previous.clinic_id, previous.order_id, previous.patient_id, previous.detail, previous.detected_at,
    previous.escalated_at, previous.acknowledged_at, previous.acknowledged_by)
  returning id into next_call;
  update public.lab_critical_calls set retry_call_id = next_call where id = previous.id;
  return next_call;
end;
$$;

revoke all on function public.retry_lab_critical_call(uuid,uuid) from public, anon;
grant execute on function public.retry_lab_critical_call(uuid,uuid) to authenticated;

-- Un formulaire ouvert avant une relance ne peut pas acquitter l’ancienne alerte.
create or replace function public.acknowledge_lab_critical_call(p_order uuid, p_call uuid) returns void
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
    and c.retry_call_id is null
    and o.doctor_id = auth.uid() and o.status <> 'annulee';

  if not found then raise exception 'Alerte introuvable pour ce prescripteur'; end if;
end;
$$;
