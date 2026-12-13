create table public.appointment_preparation_tasks (
  appointment_id uuid primary key references public.appointments(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  completed_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz
);
alter table public.appointment_preparation_tasks enable row level security;
revoke all on public.appointment_preparation_tasks from public, anon, authenticated, service_role;

create function public.staff_agenda_can_read(p_doctor uuid,p_department uuid,p_patient uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (has_role('admin','accueil','infirmier') and
      (staff_scope_wards() is null or patient_in_scope(p_patient)))
    or (has_role('medecin') and p_doctor = auth.uid())
    or (has_role('secretariat') and p_department is not null and first_visit_staff_access(p_department)), false);
$$;
revoke all on function public.staff_agenda_can_read(uuid,uuid,uuid) from public,anon,authenticated,service_role;

create function public.staff_weekly_agenda(p_start date)
returns table(id uuid,start_at timestamptz,end_at timestamptz,status text,doctor text,department text,
  patient text, absent boolean, preparation text)
language sql stable security definer set search_path = public as $$
  select a.id,a.start_at,a.end_at,a.status,d.full_name,dept.name,concat_ws(' ',p.first_name,p.last_name),
    exists(select 1 from doctor_absences b where b.clinic_id=a.clinic_id and b.doctor_id=a.doctor_id
      and (a.start_at at time zone 'UTC')::date between b.start_date and b.end_date),
    case when t.completed_at is not null then 'done' when t.appointment_id is not null then 'pending' end
  from appointments a
  join profiles d on d.id=a.doctor_id and d.clinic_id=a.clinic_id
  left join departments dept on dept.id=d.department_id and dept.clinic_id=a.clinic_id
  join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
  left join appointment_preparation_tasks t on t.appointment_id=a.id
  where a.clinic_id=current_clinic_id() and a.start_at >= p_start::timestamp at time zone 'UTC'
    and a.start_at < (p_start + 7)::timestamp at time zone 'UTC'
    and staff_agenda_can_read(a.doctor_id,d.department_id,a.patient_id)
  order by a.start_at,a.id;
$$;

create function public.set_appointment_preparation(p_appointment uuid,p_complete boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  a appointments;
  dept uuid;
begin
  select * into a from appointments where id=p_appointment and clinic_id=current_clinic_id() for update;
  if not found or a.status not in ('prevu','arrive') then raise exception 'Rendez-vous inaccessible'; end if;
  select department_id into dept from profiles where id=a.doctor_id and clinic_id=a.clinic_id;
  if not staff_agenda_can_read(a.doctor_id,dept,a.patient_id) or p_complete is null then
    raise exception 'Rendez-vous inaccessible';
  end if;
  if p_complete then
    if not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Rôle de soins requis'; end if;
    update appointment_preparation_tasks set completed_by=auth.uid(),completed_at=now()
      where appointment_id=a.id and completed_at is null;
  else
    if not coalesce(has_role('admin','medecin','secretariat'),false) then raise exception 'Attribution non autorisée'; end if;
    insert into appointment_preparation_tasks(appointment_id,assigned_by) values(a.id,auth.uid())
      on conflict(appointment_id) do nothing;
  end if;
end;
$$;
revoke all on function public.staff_weekly_agenda(date),public.set_appointment_preparation(uuid,boolean) from public,anon;
grant execute on function public.staff_weekly_agenda(date),public.set_appointment_preparation(uuid,boolean) to authenticated;
