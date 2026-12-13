alter table public.first_visit_requests add column tracking_hash text;
create unique index first_visit_tracking_hash_idx on public.first_visit_requests (tracking_hash)
  where tracking_hash is not null;

create function public.submit_first_visit(p_code text, p_service text, p_phone text, p_availability text, p_source_key text, p_tracking_hash text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid;
  d uuid;
  r uuid;
begin
  if p_tracking_hash is not null and p_tracking_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'FIRST_VISIT_INVALID_REFERENCE';
  end if;
  select id into strict c from clinics where is_demo and name = 'Hôpital de démonstration Gravity Santé' and suspended_at is null;
  select id into d from departments where clinic_id = c and active and code = p_code;
  perform pg_advisory_xact_lock(hashtextextended(c::text || p_phone, 0));
  select id into r from first_visit_requests
  where clinic_id = c and phone = p_phone and department_id is not distinct from d
    and service_label = p_service and status in ('pending','retry','reached')
  order by created_at desc limit 1;
  if found then
    return case when p_tracking_hash is null then r else null end;
  end if;
  if (select count(*) from first_visit_requests where clinic_id = c and phone = p_phone
      and created_at >= now() - interval '24 hours') >= 4 then
    raise exception 'FIRST_VISIT_LIMIT';
  end if;
  if p_source_key is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_source_key, 1));
    if (select count(*) from first_visit_requests where source_key = p_source_key
        and created_at >= now() - interval '1 hour') >= 12 then
      raise exception 'FIRST_VISIT_LIMIT';
    end if;
  end if;
  insert into first_visit_requests (clinic_id, department_id, service_label, phone, availability, source_key, tracking_hash)
  values (c,d,p_service,p_phone,p_availability,p_source_key,p_tracking_hash) returning id into r;
  return r;
end $$;
revoke all on function public.submit_first_visit(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_first_visit(text,text,text,text,text,text) to service_role;

create or replace function public.submit_first_visit(
  p_code text, p_service text, p_phone text, p_availability text, p_source_key text default null
)
returns uuid language sql security definer set search_path = public as $$
  select submit_first_visit(p_code, p_service, p_phone, p_availability, p_source_key, null);
$$;

create function public.first_visit_public_status(p_tracking_hash text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when r.status = 'booked' and a.status in ('annule', 'absent') then 'closed'
    when r.status = 'booked' and a.status in ('arrive', 'vu') then 'arrived'
    when r.status = 'reached' then 'contacted'
    else r.status
  end
  from first_visit_requests r
  join clinics c on c.id = r.clinic_id and c.suspended_at is null
  left join appointments a on a.id = r.appointment_id
  where r.tracking_hash = p_tracking_hash and r.created_at >= now() - interval '90 days';
$$;
revoke all on function public.first_visit_public_status(text) from public, anon, authenticated;
grant execute on function public.first_visit_public_status(text) to service_role;
