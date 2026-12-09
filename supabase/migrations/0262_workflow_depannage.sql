alter table public.work_orders add column guided_repair boolean not null default false;
alter table public.work_orders alter column guided_repair set default true;
alter table public.purchase_requests add column maintenance_order_id uuid references public.work_orders(id);
create index purchase_requests_maintenance_idx on public.purchase_requests(maintenance_order_id) where maintenance_order_id is not null;

create table public.maintenance_repair_events (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id),
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  stage text not null,
  detail text,
  recorded_by uuid references public.profiles(id),
  recorded_at timestamptz not null default now()
);
alter table public.maintenance_repair_events enable row level security;
revoke all on public.maintenance_repair_events from anon,authenticated;
grant select on public.maintenance_repair_events to authenticated;
create policy repair_events_read on public.maintenance_repair_events for select to authenticated using (
  clinic_id = current_clinic_id() and exists(select 1 from work_orders w where w.id = work_order_id)
);
create index repair_events_order_idx on public.maintenance_repair_events(work_order_id,id);

create function public.guard_guided_repair() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.guided_repair := auth.uid() is not null and new.kind = 'corrective';
    return new;
  end if;
  if new.guided_repair is distinct from old.guided_repair then raise exception 'Le circuit de dépannage est fixé à la création'; end if;
  if not old.guided_repair or old.kind <> 'corrective' or new.status = old.status then return new; end if;
  if new.status = 'annule' then return new; end if;
  if (old.status = 'ouvert' and new.status = 'pris_en_charge')
    or (old.status = 'attente_piece' and new.status = 'pris_en_charge') then return new; end if;
  if new.status = 'attente_piece' and old.status = 'pris_en_charge'
    and length(trim(coalesce(new.diagnosis,''))) >= 3 then return new; end if;
  if new.status = 'termine' and old.status = 'pris_en_charge'
    and length(trim(coalesce(new.diagnosis,''))) >= 3
    and exists (
      select 1 from maintenance_repair_events t where t.work_order_id = old.id and t.stage = 'essai'
      and not exists (select 1 from maintenance_repair_events later
        where later.work_order_id = old.id and later.id > t.id and later.stage in ('piece_posee','attente_piece'))
    )
  then return new; end if;
  if new.status = 'cloture' and old.status = 'termine'
    and exists (select 1 from work_order_acceptances where work_order_id = old.id and clinic_id = old.clinic_id)
  then return new; end if;
  raise exception 'Étape suivante indisponible : prise en charge, diagnostic, essai ou réception du service requis';
end $$;
create trigger guard_guided_repair before insert or update on public.work_orders
for each row execute function public.guard_guided_repair();

create function public.log_repair_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'work_order_parts' then
    insert into maintenance_repair_events(clinic_id,work_order_id,stage,detail,recorded_by)
    values(new.clinic_id,new.work_order_id,'piece_posee',
      (select name from spare_parts where id = new.part_id) || ' × ' || new.quantity,auth.uid());
  elsif tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into maintenance_repair_events(clinic_id,work_order_id,stage,detail,recorded_by)
    values(new.clinic_id,new.id,new.status,null,auth.uid());
  end if;
  return null;
end $$;
create trigger log_work_order_step after insert or update of status on public.work_orders
for each row execute function public.log_repair_event();
create trigger log_work_order_part after insert on public.work_order_parts
for each row execute function public.log_repair_event();

create function public.record_repair_test(p_order uuid,p_detail text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not has_role('admin','technique') then raise exception 'Accès maintenance requis'; end if;
  if p_detail is null or length(trim(p_detail)) not between 5 and 1500 then raise exception 'Résultat de l’essai obligatoire'; end if;
  perform id from work_orders where id = p_order and clinic_id = c and status = 'pris_en_charge' for update;
  if not found then raise exception 'Intervention en cours introuvable'; end if;
  insert into maintenance_repair_events(clinic_id,work_order_id,stage,detail,recorded_by)
  values(c,p_order,'essai',trim(p_detail),auth.uid());
end $$;

create function public.request_repair_part(p_order uuid,p_part uuid,p_quantity integer,p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); w work_orders%rowtype; p spare_parts%rowtype; result uuid;
begin
  if c is null or not has_role('admin','technique') then raise exception 'Accès maintenance requis'; end if;
  if p_quantity is null or p_quantity <= 0 or length(trim(coalesce(p_reason,''))) not between 5 and 1000
  then raise exception 'Quantité et justification obligatoires'; end if;
  select * into w from work_orders where id = p_order and clinic_id = c and status in ('pris_en_charge','attente_piece') for update;
  if not found then raise exception 'Intervention en cours introuvable'; end if;
  select * into p from spare_parts where id = p_part and clinic_id = c;
  if not found then raise exception 'Pièce introuvable'; end if;
  select r.id into result from purchase_requests r join purchase_request_items i on i.request_id = r.id
    where r.clinic_id = c and r.maintenance_order_id = w.id and i.spare_part_id = p.id
      and r.status in ('soumise','approuvee') limit 1;
  if result is not null then return result; end if;
  insert into purchase_requests(clinic_id,maintenance_order_id,requested_by,justification,urgent)
  values(c,w.id,auth.uid(),w.number || ' · ' || trim(p_reason),w.priority = 'urgente') returning id into result;
  insert into purchase_request_items(clinic_id,request_id,kind,spare_part_id,label,quantity,estimated_price)
  values(c,result,'piece',p.id,p.name,p_quantity,p.unit_cost);
  insert into maintenance_repair_events(clinic_id,work_order_id,stage,detail,recorded_by)
  values(c,w.id,'achat',p.name || ' × ' || p_quantity,auth.uid());
  return result;
end $$;
revoke all on function public.record_repair_test(uuid,text), public.request_repair_part(uuid,uuid,integer,text) from public,anon;
grant execute on function public.record_repair_test(uuid,text), public.request_repair_part(uuid,uuid,integer,text) to authenticated;
