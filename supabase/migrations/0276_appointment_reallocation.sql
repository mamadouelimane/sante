create table public.appointment_reallocations (
  original_id uuid primary key references public.appointments(id) on delete cascade,
  replacement_id uuid not null unique references public.appointments(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  accepted_by_contact text not null check (accepted_by_contact in ('telephone','guichet')),
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now()
);
alter table public.appointment_reallocations enable row level security;
revoke all on public.appointment_reallocations from public,anon,authenticated;
grant select on public.appointment_reallocations to authenticated;
create policy appointment_reallocation_read on public.appointment_reallocations
for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','accueil','medecin','infirmier')
);

create function public.reallocate_appointment(p_original uuid, p_patient uuid, p_contact text, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  old_slot appointments;
  replacement uuid;
begin
  if c is null or not coalesce(has_role('admin','accueil','medecin','infirmier'), false) then
    raise exception 'Accès aux rendez-vous requis';
  end if;
  if p_contact is null or p_contact not in ('telephone','guichet') then
    raise exception 'Indiquez comment le patient a accepté';
  end if;
  select * into old_slot from appointments where id = p_original and clinic_id = c for update;
  if not found or old_slot.status <> 'annule' or old_slot.start_at <= now() then
    raise exception 'Ce créneau annulé est indisponible';
  end if;
  if exists (select 1 from appointment_reallocations where original_id = p_original) then
    raise exception 'Ce créneau a déjà été réattribué';
  end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = c)
    or (staff_scope_wards() is not null and not patient_in_scope(p_patient)) then
    raise exception 'Patient introuvable dans votre périmètre';
  end if;
  if not exists (select 1 from profiles where id = old_slot.doctor_id and clinic_id = c and active) then
    raise exception 'Le professionnel est indisponible';
  end if;
  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, reason)
  values(c, p_patient, old_slot.doctor_id, old_slot.start_at, old_slot.end_at, nullif(trim(p_reason),''))
  returning id into replacement;
  insert into appointment_reallocations(original_id, replacement_id, clinic_id, accepted_by_contact, recorded_by)
  values(p_original, replacement, c, p_contact, auth.uid());
  return replacement;
exception when exclusion_violation then
  raise exception 'Ce créneau est déjà occupé';
end $$;

revoke all on function public.reallocate_appointment(uuid,uuid,text,text) from public,anon;
grant execute on function public.reallocate_appointment(uuid,uuid,text,text) to authenticated;
