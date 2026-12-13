create table public.appointment_waitlist (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  appointment_id uuid not null unique references public.appointments(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz
);

create table public.appointment_slot_offers (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.appointment_waitlist(id) on delete cascade,
  slot_id uuid not null references public.appointments(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  offered_at timestamptz not null default now(),
  expires_at timestamptz not null,
  offered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  answered_by uuid references public.profiles(id) on delete set null,
  channel text not null check (channel in ('telephone','guichet'))
);
create unique index appointment_offer_pending_slot on public.appointment_slot_offers(slot_id) where status = 'pending';
create unique index appointment_offer_pending_entry on public.appointment_slot_offers(entry_id) where status = 'pending';

alter table public.appointment_waitlist enable row level security;
alter table public.appointment_slot_offers enable row level security;
revoke all on public.appointment_waitlist, public.appointment_slot_offers from public, anon, authenticated;
grant select on public.appointment_waitlist, public.appointment_slot_offers to authenticated;

create function public.can_manage_waitlist_appointment(p_appointment uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(has_role('admin','accueil','medecin','infirmier'), false) and exists (
    select 1 from appointments a
    where a.id = p_appointment and a.clinic_id = current_clinic_id()
      and (staff_scope_wards() is null or patient_in_scope(a.patient_id))
  );
$$;
revoke all on function public.can_manage_waitlist_appointment(uuid) from public, anon;
grant execute on function public.can_manage_waitlist_appointment(uuid) to authenticated;

create policy waitlist_read on public.appointment_waitlist for select to authenticated using (
  clinic_id = current_clinic_id() and can_manage_waitlist_appointment(appointment_id)
);
create policy slot_offer_read on public.appointment_slot_offers for select to authenticated using (
  exists (select 1 from appointment_waitlist w where w.id = entry_id)
);

create function public.set_appointment_waitlist(p_appointment uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_waitlist_appointment(p_appointment) then raise exception 'Rendez-vous inaccessible'; end if;
  perform 1 from appointments where id = p_appointment and status = 'prevu' and start_at > now() for update;
  if not found then raise exception 'Ce rendez-vous ne peut pas être inscrit en liste d’attente'; end if;
  if p_enabled then
    insert into appointment_waitlist(clinic_id, appointment_id, created_by)
    values (current_clinic_id(), p_appointment, auth.uid())
    on conflict (appointment_id) do update set closed_at = null, created_at = now(), created_by = auth.uid()
    where appointment_waitlist.closed_at is not null;
  else
    update appointment_waitlist set closed_at = now() where appointment_id = p_appointment and closed_at is null;
    update appointment_slot_offers set status = 'expired'
    where status = 'pending' and entry_id in (select id from appointment_waitlist where appointment_id = p_appointment);
  end if;
end;
$$;

create function public.offer_appointment_slot(p_entry uuid, p_slot uuid, p_channel text)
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
  if original.id is null or slot.id is null or slot.doctor_id <> original.doctor_id
     or slot.start_at <= now() or slot.end_at > original.start_at
     or slot.end_at - slot.start_at <> original.end_at - original.start_at
     or exists(select 1 from appointment_reallocations where original_id = slot.id)
     or exists(select 1 from appointments a where a.doctor_id = slot.doctor_id
           and a.status not in ('annule','absent')
           and tstzrange(a.start_at,a.end_at) && tstzrange(slot.start_at,slot.end_at)) then
    raise exception 'Ce créneau est indisponible ou incompatible';
  end if;
  update appointment_slot_offers set status = 'expired' where status = 'pending'
    and expires_at <= now() and (entry_id = p_entry or slot_id = p_slot);
  insert into appointment_slot_offers(entry_id, slot_id, channel, expires_at, offered_by)
  values (p_entry, p_slot, p_channel, least(slot.start_at, now() + interval '24 hours'), auth.uid());
exception when unique_violation then
  raise exception 'Une autre proposition est déjà en cours';
end;
$$;

create function public.answer_appointment_slot(p_offer uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  offer appointment_slot_offers;
  entry appointment_waitlist;
  original appointments;
  replacement uuid;
begin
  select * into offer from appointment_slot_offers where id = p_offer;
  select * into entry from appointment_waitlist where id = offer.entry_id and clinic_id = current_clinic_id();
  if not found or not can_manage_waitlist_appointment(entry.appointment_id) then raise exception 'Proposition inaccessible'; end if;
  perform 1 from appointments where clinic_id = entry.clinic_id and id in (entry.appointment_id, offer.slot_id) order by id for update;
  select * into offer from appointment_slot_offers where id = p_offer for update;
  select * into original from appointments where id = entry.appointment_id;
  if p_accept is null or not exists (select 1 from appointment_waitlist where id = entry.id and closed_at is null)
     or offer.status <> 'pending' or offer.expires_at <= now() or original.status <> 'prevu' then
    raise exception 'Cette proposition n’est plus active';
  end if;
  if p_accept then
    replacement := reallocate_appointment(offer.slot_id, original.patient_id, offer.channel, original.reason);
    update first_visit_requests set appointment_id = replacement
      where appointment_id = original.id and clinic_id = entry.clinic_id;
    update appointments set status = 'annule' where id = original.id;
    update appointment_waitlist set closed_at = now() where id = entry.id;
  end if;
  update appointment_slot_offers
    set status = case when p_accept then 'accepted' else 'declined' end,
        answered_at = now(), answered_by = auth.uid()
    where id = offer.id;
end;
$$;

revoke all on function public.set_appointment_waitlist(uuid,boolean), public.offer_appointment_slot(uuid,uuid,text),
  public.answer_appointment_slot(uuid,boolean) from public, anon;
grant execute on function public.set_appointment_waitlist(uuid,boolean), public.offer_appointment_slot(uuid,uuid,text),
  public.answer_appointment_slot(uuid,boolean) to authenticated;
