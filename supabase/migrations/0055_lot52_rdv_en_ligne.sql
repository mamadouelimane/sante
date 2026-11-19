-- Lot 52 : prise de rendez-vous par le patient (portail web et USSD).
-- L'établissement publie des plages de consultation par médecin (jour, heures, durée du créneau).
-- Le patient réserve un créneau libre depuis le portail (après connexion) ou par USSD (identifié par
-- le numéro de téléphone transmis par l'opérateur). Pas de donnée médicale par USSD.
-- Heure de Dakar = UTC.

alter table appointments add column if not exists source text not null default 'accueil';
alter table appointments drop constraint if exists appointments_source_check;
alter table appointments add constraint appointments_source_check check (source in ('accueil', 'portail', 'ussd'));

create table if not exists booking_slots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  doctor_id uuid not null references profiles(id) on delete cascade,
  weekday integer not null check (weekday between 1 and 7),          -- 1 = lundi … 7 = dimanche
  start_time time not null,
  end_time time not null,
  slot_min integer not null default 15 check (slot_min between 5 and 120),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists booking_slots_clinic on booking_slots(clinic_id, doctor_id, weekday);
alter table booking_slots enable row level security;
drop policy if exists booking_slots_select on booking_slots;
drop policy if exists booking_slots_write on booking_slots;
create policy booking_slots_select on booking_slots for select using (clinic_id = current_clinic_id());
create policy booking_slots_write on booking_slots for all using (clinic_id = current_clinic_id() and has_role('admin'))
  with check (clinic_id = current_clinic_id() and has_role('admin'));
grant select, insert, update, delete on booking_slots to authenticated;
revoke all on booking_slots from anon;
grant all on booking_slots to service_role;

create table if not exists ussd_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  service_code text not null unique check (service_code ~ '^\*[0-9*]{2,20}#$'),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table ussd_settings enable row level security;
drop policy if exists ussd_settings_select on ussd_settings;
create policy ussd_settings_select on ussd_settings for select using (clinic_id = current_clinic_id() and has_role('admin'));
revoke all on ussd_settings from anon, authenticated;
grant select (clinic_id, service_code, active, updated_at) on ussd_settings to authenticated;
grant all on ussd_settings to service_role;

create or replace function set_ussd(p_code text, p_secret_hash text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  insert into ussd_settings(clinic_id, service_code, secret_hash, active) values (current_clinic_id(), p_code, coalesce(p_secret_hash, repeat('0', 64)), p_active)
  on conflict (clinic_id) do update set service_code = excluded.service_code,
     secret_hash = coalesce(p_secret_hash, ussd_settings.secret_hash), active = excluded.active, updated_at = now();
end $$;

-- créneaux libres (à partir de maintenant + 1 h) pour un établissement, éventuellement un médecin
create or replace function free_slots(p_clinic uuid, p_doctor uuid, p_from date, p_days integer)
returns table(doctor_id uuid, start_at timestamptz, slot_min integer)
language sql stable security definer set search_path = public as $$
  select distinct s.doctor_id, (t at time zone 'UTC') as start_at, s.slot_min
    from booking_slots s
    join profiles pr on pr.id = s.doctor_id and pr.active
    cross join generate_series(p_from, p_from + least(greatest(p_days, 1), 31) - 1, interval '1 day') d
    cross join lateral generate_series(d::date + s.start_time, d::date + s.end_time - make_interval(mins => s.slot_min), make_interval(mins => s.slot_min)) t
   where s.clinic_id = p_clinic and s.active and (p_doctor is null or s.doctor_id = p_doctor)
     and extract(isodow from d) = s.weekday
     and (t at time zone 'UTC') > now() + interval '1 hour'
     and not exists (select 1 from appointments a where a.doctor_id = s.doctor_id and a.status not in ('annule', 'absent')
                       and tstzrange(a.start_at, a.end_at) && tstzrange((t at time zone 'UTC'), (t at time zone 'UTC') + make_interval(mins => s.slot_min)))
   order by 2, 1
$$;

-- réservation par le patient (appelée par le serveur : portail ou passerelle USSD)
create or replace function book_online(p_clinic uuid, p_patient uuid, p_doctor uuid, p_start timestamptz, p_source text, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_min integer; v uuid; n integer;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if p_source not in ('portail', 'ussd') then raise exception 'Origine inconnue'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = p_clinic and deceased_at is null) then raise exception 'Patient introuvable'; end if;
  select count(*) into n from appointments where patient_id = p_patient and status = 'prevu' and start_at > now() and source in ('portail', 'ussd');
  if n >= 3 then raise exception 'Vous avez déjà 3 rendez-vous à venir'; end if;
  select f.slot_min into v_min from free_slots(p_clinic, p_doctor, p_start::date, 1) f where f.start_at = p_start;
  if v_min is null then raise exception 'Ce créneau n''est plus disponible'; end if;
  perform pg_advisory_xact_lock(hashtext(p_doctor::text || p_start::text));
  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, status, reason, source)
  values (p_clinic, p_patient, p_doctor, p_start, p_start + make_interval(mins => v_min), 'prevu', left(coalesce(nullif(trim(p_reason), ''), 'Rendez-vous pris en ligne'), 200), p_source)
  returning id into v;
  return v;
exception when exclusion_violation then raise exception 'Ce créneau n''est plus disponible';
end $$;

create or replace function cancel_online(p_clinic uuid, p_patient uuid, p_appointment uuid)
returns void language plpgsql security definer set search_path = public as $$
declare a appointments;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into a from appointments where id = p_appointment and clinic_id = p_clinic and patient_id = p_patient for update;
  if a.id is null then raise exception 'Rendez-vous introuvable'; end if;
  if a.status <> 'prevu' then raise exception 'Rendez-vous déjà passé ou annulé'; end if;
  if a.start_at < now() + interval '2 hours' then raise exception 'Annulation impossible moins de 2 h avant : appelez l''établissement'; end if;
  update appointments set status = 'annule', updated_at = now() where id = a.id;
end $$;

revoke all on function free_slots(uuid, uuid, date, integer), book_online(uuid, uuid, uuid, timestamptz, text, text), cancel_online(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function free_slots(uuid, uuid, date, integer), book_online(uuid, uuid, uuid, timestamptz, text, text), cancel_online(uuid, uuid, uuid) to service_role;
revoke all on function set_ussd(text, text, boolean) from public, anon;
grant execute on function set_ussd(text, text, boolean) to authenticated;
