alter table public.appointment_slot_offers drop constraint appointment_slot_offers_channel_check,
  add constraint appointment_slot_offers_channel_check check (channel in ('telephone','guichet','portail'));
alter table public.appointment_reallocations drop constraint appointment_reallocations_accepted_by_contact_check,
  add constraint appointment_reallocations_accepted_by_contact_check check (accepted_by_contact in ('telephone','guichet','portail'));

create function public.reallocate_appointment_internal(p_original uuid, p_patient uuid, p_contact text, p_reason text, c uuid, p_actor uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  old_slot appointments;
  replacement uuid;
begin
  if p_contact is null or p_contact not in ('telephone','guichet','portail') then
    raise exception 'Indiquez comment le patient a accepté';
  end if;
  select * into old_slot from appointments where id = p_original and clinic_id = c for update;
  if not found or old_slot.status <> 'annule' or old_slot.start_at <= now() then
    raise exception 'Ce créneau annulé est indisponible';
  end if;
  if exists (select 1 from appointment_reallocations where original_id = p_original) then
    raise exception 'Ce créneau a déjà été réattribué';
  end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = c) then
    raise exception 'Patient introuvable dans votre périmètre';
  end if;
  if not exists (select 1 from profiles where id = old_slot.doctor_id and clinic_id = c and active) then
    raise exception 'Le professionnel est indisponible';
  end if;
  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, reason)
  values(c, p_patient, old_slot.doctor_id, old_slot.start_at, old_slot.end_at, nullif(trim(p_reason),''))
  returning id into replacement;
  insert into appointment_reallocations(original_id, replacement_id, clinic_id, accepted_by_contact, recorded_by)
  values(p_original, replacement, c, p_contact, p_actor);
  return replacement;
exception when exclusion_violation then
  raise exception 'Ce créneau est déjà occupé';
end $$;

revoke all on function public.reallocate_appointment_internal(uuid,uuid,text,text,uuid,uuid) from public, anon, authenticated, service_role;

create or replace function public.reallocate_appointment(p_original uuid, p_patient uuid, p_contact text, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if current_clinic_id() is null or not coalesce(has_role('admin','accueil','medecin','infirmier'), false)
     or (staff_scope_wards() is not null and not patient_in_scope(p_patient)) then
    raise exception 'Accès aux rendez-vous requis';
  end if;
  if p_contact is null or p_contact not in ('telephone','guichet') then
    raise exception 'Indiquez comment le patient a accepté';
  end if;
  return reallocate_appointment_internal(p_original, p_patient, p_contact, p_reason, current_clinic_id(), auth.uid());
end;
$$;

create function public.answer_appointment_slot_internal(p_offer uuid, p_accept boolean, p_clinic uuid, p_patient uuid, p_actor uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  offer appointment_slot_offers;
  entry appointment_waitlist;
  original appointments;
  replacement uuid;
begin
  select * into offer from appointment_slot_offers where id = p_offer;
  select * into entry from appointment_waitlist where id = offer.entry_id and clinic_id = p_clinic;
  if not found or (p_patient is null and (offer.channel = 'portail' or not can_manage_waitlist_appointment(entry.appointment_id))) then
    raise exception 'Proposition inaccessible';
  end if;
  perform 1 from appointments where clinic_id = entry.clinic_id and id in (entry.appointment_id, offer.slot_id) order by id for update;
  select * into offer from appointment_slot_offers where id = p_offer for update;
  select * into original from appointments where id = entry.appointment_id;
  if p_patient is not null and (original.patient_id is distinct from p_patient or offer.channel <> 'portail') then
    raise exception 'Proposition inaccessible';
  end if;
  if p_accept is null or not exists (select 1 from appointment_waitlist where id = entry.id and closed_at is null)
     or offer.status <> 'pending' or offer.expires_at <= now() or original.status <> 'prevu' then
    raise exception 'Cette proposition n’est plus active';
  end if;
  if p_accept then
    replacement := reallocate_appointment_internal(offer.slot_id, original.patient_id, offer.channel, original.reason, p_clinic, p_actor);
    update first_visit_requests set appointment_id = replacement
      where appointment_id = original.id and clinic_id = entry.clinic_id;
    update appointments set status = 'annule' where id = original.id;
    update appointment_waitlist set closed_at = now() where id = entry.id;
  end if;
  update appointment_slot_offers
    set status = case when p_accept then 'accepted' else 'declined' end,
        answered_at = now(), answered_by = p_actor
    where id = offer.id;
end;
$$;

revoke all on function public.answer_appointment_slot_internal(uuid,boolean,uuid,uuid,uuid) from public, anon, authenticated, service_role;

create or replace function public.answer_appointment_slot(p_offer uuid, p_accept boolean)
returns void language sql security definer set search_path = public as $$
  select answer_appointment_slot_internal(p_offer, p_accept, current_clinic_id(), null, auth.uid());
$$;

create function public.portal_appointment_offers(p_token text)
returns table(id uuid, start_at timestamptz, original_start_at timestamptz, expires_at timestamptz, status text)
language sql stable security definer set search_path = public as $$
  select o.id, slot.start_at, a.start_at, o.expires_at,
    case when o.status = 'pending' and (o.expires_at <= now() or a.status <> 'prevu' or w.closed_at is not null
      or exists (select 1 from appointment_reallocations r where r.original_id = slot.id))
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

create function public.portal_answer_appointment_offer(p_token text, p_offer uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  session patient_portal_sessions;
begin
  select s.* into session from patient_portal_sessions s
  join patient_portal_accounts account on account.patient_id = s.patient_id and account.clinic_id = s.clinic_id and account.active
  join clinics c on c.id = s.clinic_id and c.suspended_at is null
  where s.token_hash = p_token and s.ended_at is null and s.expires_at > now();
  if not found then raise exception 'Session invalide'; end if;
  perform answer_appointment_slot_internal(p_offer, p_accept, session.clinic_id, session.patient_id, null);
end;
$$;
revoke all on function public.portal_appointment_offers(text), public.portal_answer_appointment_offer(text,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.portal_appointment_offers(text), public.portal_answer_appointment_offer(text,uuid,boolean) to service_role;

create function public.check_appointment_offer_portal_account()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.channel = 'portail' and not exists (
    select 1 from appointment_waitlist w
    join appointments a on a.id = w.appointment_id
    join patient_portal_accounts p on p.patient_id = a.patient_id and p.clinic_id = w.clinic_id and p.active
    where w.id = new.entry_id
  ) then raise exception 'Le patient doit avoir un accès actif au portail'; end if;
  return new;
end;
$$;
revoke all on function public.check_appointment_offer_portal_account() from public, anon, authenticated, service_role;
create trigger check_offer_portal_account before insert on public.appointment_slot_offers
  for each row execute function public.check_appointment_offer_portal_account();
