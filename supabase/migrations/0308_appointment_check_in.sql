create index opd_visits_appointment_idx on public.opd_visits (appointment_id)
where appointment_id is not null;

create function public.check_in_appointment(p_appointment uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  appointment appointments%rowtype;
  visit_id uuid;
begin
  if not coalesce(has_role('admin', 'accueil', 'medecin', 'infirmier'), false) then
    raise exception 'Accès aux rendez-vous requis';
  end if;

  select * into appointment from appointments
  where id = p_appointment and clinic_id = current_clinic_id()
  for update;

  if not found or appointment.status not in ('prevu', 'arrive') then
    raise exception 'Ce rendez-vous ne peut pas être pointé';
  end if;

  select id into visit_id from opd_visits
  where appointment_id = appointment.id and clinic_id = appointment.clinic_id
  order by created_at, id limit 1;

  if visit_id is null then
    insert into opd_visits (clinic_id, patient_id, doctor_id, appointment_id, reason)
    values (appointment.clinic_id, appointment.patient_id, appointment.doctor_id, appointment.id, appointment.reason)
    returning id into visit_id;
  end if;

  if appointment.status = 'prevu' then
    update appointments set status = 'arrive' where id = appointment.id;
    if not found then raise exception 'Ce rendez-vous ne peut pas être pointé'; end if;
  end if;

  return visit_id;
end;
$$;

revoke all on function public.check_in_appointment(uuid) from public, anon;
grant execute on function public.check_in_appointment(uuid) to authenticated;
