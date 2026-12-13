create function public.appointment_offer_slot_available(p_slot uuid,p_clinic uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from appointments s join profiles p on p.id=s.doctor_id and p.clinic_id=s.clinic_id and p.active
    where s.id=p_slot and s.clinic_id=p_clinic and s.status='annule' and s.start_at > now()
      and not exists(select 1 from appointment_reallocations r where r.original_id=s.id)
      and not exists(select 1 from doctor_absences d where d.clinic_id=s.clinic_id and d.doctor_id=s.doctor_id
        and (s.start_at at time zone 'UTC')::date between d.start_date and d.end_date)
      and not exists(select 1 from appointments a where a.doctor_id=s.doctor_id and a.clinic_id=s.clinic_id
        and a.status not in ('annule','absent') and tstzrange(a.start_at,a.end_at) && tstzrange(s.start_at,s.end_at))
  );
$$;
revoke all on function public.appointment_offer_slot_available(uuid,uuid) from public,anon,authenticated,service_role;

create function public.staff_available_appointment_offers(p_slots uuid[])
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from unnest(p_slots) id
  where current_clinic_id() is not null and has_role('admin','accueil','medecin','infirmier')
    and appointment_offer_slot_available(id,current_clinic_id());
$$;
revoke all on function public.staff_available_appointment_offers(uuid[]) from public,anon;
grant execute on function public.staff_available_appointment_offers(uuid[]) to authenticated;

create or replace function public.offer_appointment_slot(p_entry uuid, p_slot uuid, p_channel text)
returns void language plpgsql security definer set search_path = public as $$
declare
  entry appointment_waitlist;
  original appointments;
  slot appointments;
begin
  select * into entry from appointment_waitlist where id = p_entry and clinic_id = current_clinic_id();
  if not found or not can_manage_waitlist_appointment(entry.appointment_id) then raise exception 'Demande inaccessible'; end if;
  perform 1 from appointments where clinic_id = entry.clinic_id and id in (entry.appointment_id, p_slot) order by id for update;
  select * into entry from appointment_waitlist where id = p_entry and closed_at is null;
  if not found then raise exception 'Demande clôturée'; end if;
  select * into original from appointments where id = entry.appointment_id and status = 'prevu';
  select * into slot from appointments where id = p_slot and clinic_id = entry.clinic_id and status = 'annule';
  if original.id is null or original.start_at <= now() or slot.id is null or slot.doctor_id <> original.doctor_id
     or (slot.end_at > original.start_at and not exists(
       select 1 from doctor_absences d where d.clinic_id = original.clinic_id and d.doctor_id = original.doctor_id
         and (original.start_at at time zone 'UTC')::date between d.start_date and d.end_date
     ))
     or slot.end_at - slot.start_at <> original.end_at - original.start_at
     or not appointment_offer_slot_available(slot.id,entry.clinic_id) then
    raise exception 'Ce créneau est indisponible ou incompatible';
  end if;
  update appointment_slot_offers o set status = 'expired' where o.status = 'pending'
    and (o.entry_id = p_entry or o.slot_id = p_slot)
    and (o.expires_at <= now() or not appointment_offer_slot_available(o.slot_id,entry.clinic_id));
  insert into appointment_slot_offers(entry_id, slot_id, channel, expires_at, offered_by)
  values (p_entry, p_slot, p_channel, least(slot.start_at, now() + interval '24 hours'), auth.uid());
exception when unique_violation then
  raise exception 'Une autre proposition est déjà en cours';
end;
$$;

create or replace function public.portal_appointment_offers(p_token text)
returns table(id uuid, start_at timestamptz, original_start_at timestamptz, expires_at timestamptz, status text)
language sql stable security definer set search_path = public as $$
  select o.id, slot.start_at, a.start_at, o.expires_at,
    case when o.status = 'pending' and (o.expires_at <= now() or a.status <> 'prevu' or w.closed_at is not null
      or not appointment_offer_slot_available(slot.id,s.clinic_id))
    then 'expired' else o.status end
  from patient_portal_sessions s
  join patient_portal_accounts account on account.patient_id = s.patient_id and account.clinic_id = s.clinic_id and account.active
  join clinics c on c.id = s.clinic_id and c.suspended_at is null
  join appointments a on a.patient_id = s.patient_id and a.clinic_id = s.clinic_id
  join appointment_waitlist w on w.appointment_id = a.id
  join appointment_slot_offers o on o.entry_id = w.id and o.channel = 'portail'
  join appointments slot on slot.id = o.slot_id
  where s.token_hash = p_token and s.ended_at is null and s.expires_at > now()
  order by (o.status = 'pending' and o.expires_at > now()) desc, o.offered_at desc limit 30;
$$;
