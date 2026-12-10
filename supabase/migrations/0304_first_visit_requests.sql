create table public.first_visit_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  department_id uuid references public.departments(id),
  service_label text not null check (length(service_label) between 1 and 120),
  source_key text,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  availability text not null check (availability in ('any','morning','afternoon')),
  status text not null default 'pending' check (status in ('pending','retry','reached','booked','closed')),
  appointment_id uuid unique references public.appointments(id),
  created_at timestamptz not null default now()
);

create index first_visit_queue on public.first_visit_requests (clinic_id, department_id, status, created_at);
create index first_visit_source on public.first_visit_requests (source_key, created_at) where source_key is not null;
create index first_visit_phone on public.first_visit_requests (clinic_id, phone, created_at desc);
alter table public.first_visit_requests enable row level security;
revoke all on public.first_visit_requests from anon, authenticated;
grant select (id, clinic_id, department_id, service_label, phone, availability, status, appointment_id, created_at)
  on public.first_visit_requests to authenticated;

create function public.first_visit_staff_access(p_department uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join auth.users u on u.id = p.id
    join clinics c on c.id = p.clinic_id
    where p.id = auth.uid() and p.active and p.suspended_at is null and c.suspended_at is null
      and (not c.is_demo or (lower(u.email) !~ '^demo[.@]' and (not demo_role_switch_allowed() or auth.jwt()->>'aal' = 'aal2')))
      and (
        has_role('admin') or (has_role('accueil') and p_department is null) or
        (has_role('secretariat') and p_department in (select my_secretariat_departments()))
      )
  );
$$;
revoke all on function public.first_visit_staff_access(uuid) from public, anon;
grant execute on function public.first_visit_staff_access(uuid) to authenticated;

create policy first_visit_staff on public.first_visit_requests for select to authenticated
using (clinic_id = current_clinic_id() and first_visit_staff_access(department_id));

create table public.first_visit_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.first_visit_requests(id) on delete cascade,
  actor_id uuid not null references public.profiles(id),
  status text not null,
  created_at timestamptz not null default now()
);
alter table public.first_visit_events enable row level security;
revoke all on public.first_visit_events from anon, authenticated;
grant select on public.first_visit_events to authenticated;
create policy first_visit_event_staff on public.first_visit_events for select to authenticated
using (exists (select 1 from first_visit_requests r where r.id = request_id));

create function public.submit_first_visit(p_code text, p_service text, p_phone text, p_availability text, p_source_key text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid;
  d uuid;
  r uuid;
begin
  select id into strict c from clinics where is_demo and name = 'Hôpital de démonstration Gravity Santé' and suspended_at is null;
  select id into d from departments where clinic_id = c and active and code = p_code;
  perform pg_advisory_xact_lock(hashtextextended(c::text || p_phone, 0));
  select id into r from first_visit_requests
  where clinic_id = c and phone = p_phone and department_id is not distinct from d
    and service_label = p_service and status in ('pending','retry','reached')
  order by created_at desc limit 1;
  if found then return r; end if;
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
  insert into first_visit_requests (clinic_id, department_id, service_label, phone, availability, source_key)
  values (c,d,p_service,p_phone,p_availability,p_source_key) returning id into r;
  return r;
end $$;
revoke all on function public.submit_first_visit(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_first_visit(text,text,text,text,text) to service_role;

create function public.process_first_visit(p_id uuid, p_expected text, p_status text, p_file text default null, p_doctor uuid default null, p_start timestamptz default null, p_minutes integer default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  r first_visit_requests%rowtype;
  appt uuid;
  patient uuid;
begin
  select * into r from first_visit_requests where id = p_id and clinic_id = current_clinic_id() and first_visit_staff_access(department_id) for update;
  if not found then raise exception 'Accès refusé'; end if;
  if p_expected is distinct from r.status or r.status in ('booked','closed') or
    p_status is null or p_status not in ('retry','reached','booked','closed') then
    raise exception 'Transition invalide';
  end if;
  if p_status = 'booked' then
    if r.status <> 'reached' or p_start is null or p_start <= now()
       or p_minutes is null or p_minutes not between 5 and 240 or not exists (
      select 1 from profiles d where d.id = p_doctor and d.clinic_id = r.clinic_id and d.active
        and (d.role = 'medecin' or 'medecin' = any(d.extra_roles))
        and (r.department_id is null or d.department_id = r.department_id)
    ) then raise exception 'Rendez-vous invalide'; end if;
    select id into strict patient from patients where clinic_id = r.clinic_id
      and file_number = trim(p_file) and deceased_at is null;
    insert into appointments (clinic_id, patient_id, doctor_id, start_at, end_at, reason)
    values (r.clinic_id, patient, p_doctor, p_start, p_start + make_interval(mins => p_minutes), 'Première visite')
    returning id into appt;
  end if;
  update first_visit_requests set status = p_status, appointment_id = appt where id = p_id;
  insert into first_visit_events (request_id, actor_id, status) values (p_id, auth.uid(), p_status);
end $$;
revoke all on function public.process_first_visit(uuid,text,text,text,uuid,timestamptz,integer) from public, anon;
grant execute on function public.process_first_visit(uuid,text,text,text,uuid,timestamptz,integer) to authenticated;
