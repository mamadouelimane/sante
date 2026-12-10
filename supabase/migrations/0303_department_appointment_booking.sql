-- Garde le contrat de free_slots pour les autres canaux et filtre les créneaux
-- du portail sur le service avant la limite de lignes de l'API.
create function public.free_slots(p_clinic uuid, p_doctor uuid, p_from date, p_days integer, p_department uuid)
returns table(doctor_id uuid, start_at timestamptz, slot_min integer)
language sql stable security definer set search_path = public
as $$
  select distinct s.doctor_id, (t at time zone 'UTC') as start_at, s.slot_min
    from booking_slots s
    join profiles pr on pr.id = s.doctor_id and pr.clinic_id = s.clinic_id and pr.active
    cross join generate_series(p_from, p_from + least(greatest(p_days, 1), 31) - 1, interval '1 day') d
    cross join lateral generate_series(d::date + s.start_time, d::date + s.end_time - make_interval(mins => s.slot_min), make_interval(mins => s.slot_min)) t
   where s.clinic_id = p_clinic and s.active and (p_doctor is null or s.doctor_id = p_doctor)
     and (p_department is null or pr.department_id = p_department)
     and extract(isodow from d) = s.weekday
     and (t at time zone 'UTC') > now() + interval '1 hour'
     and not exists (
       select 1 from appointments a where a.doctor_id = s.doctor_id and a.status not in ('annule','absent')
         and tstzrange(a.start_at, a.end_at) && tstzrange((t at time zone 'UTC'), (t at time zone 'UTC') + make_interval(mins => s.slot_min))
     )
   order by 2, 1
$$;

revoke all on function public.free_slots(uuid, uuid, date, integer, uuid) from public, anon, authenticated;
grant execute on function public.free_slots(uuid, uuid, date, integer, uuid) to service_role;

create or replace function public.free_slots(p_clinic uuid, p_doctor uuid, p_from date, p_days integer)
returns table(doctor_id uuid, start_at timestamptz, slot_min integer)
language sql stable security definer set search_path = public
as $$
  select * from public.free_slots(p_clinic, p_doctor, p_from, p_days, null::uuid)
$$;

create or replace function public.book_online(p_clinic uuid, p_patient uuid, p_doctor uuid, p_start timestamptz, p_source text, p_reason text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  slot_minutes integer;
  appointment_id uuid;
  upcoming integer;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if p_source is null or p_source not in ('portail', 'ussd', 'whatsapp') then raise exception 'Origine inconnue'; end if;

  -- Sérialise les réservations du même patient, y compris depuis deux canaux différents.
  perform 1 from patients where id = p_patient and clinic_id = p_clinic and deceased_at is null for update;
  if not found then raise exception 'Patient introuvable'; end if;

  select id into appointment_id from appointments
  where clinic_id = p_clinic and patient_id = p_patient and doctor_id = p_doctor and start_at = p_start
    and status = 'prevu' and start_at > now() and source in ('portail', 'ussd', 'whatsapp');
  if found then return appointment_id; end if;

  select count(*) into upcoming from appointments where patient_id = p_patient and status = 'prevu'
    and start_at > now() and source in ('portail', 'ussd', 'whatsapp');
  if upcoming >= 3 then raise exception 'Vous avez déjà 3 rendez-vous à venir'; end if;

  perform pg_advisory_xact_lock(hashtext(p_doctor::text || extract(epoch from p_start)::text));
  select f.slot_min into slot_minutes
  from public.free_slots(p_clinic, p_doctor, (p_start at time zone 'UTC')::date, 1) f where f.start_at = p_start;
  if slot_minutes is null then raise exception 'Ce créneau n''est plus disponible'; end if;

  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, status, reason, source)
  values (p_clinic, p_patient, p_doctor, p_start, p_start + make_interval(mins => slot_minutes),
          'prevu', left(coalesce(nullif(trim(p_reason), ''), 'Rendez-vous pris en ligne'), 200), p_source)
  returning id into appointment_id;
  return appointment_id;
exception when exclusion_violation then raise exception 'Ce créneau n''est plus disponible';
end
$$;
