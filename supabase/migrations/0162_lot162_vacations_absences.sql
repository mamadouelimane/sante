-- Lot 162 : consultations — planning des vacations (absences des médecins, rendez-vous à reporter) et rendez-vous
-- non honorés (relance SMS, report prévenu). Les vacations hebdomadaires sont celles de booking_slots. Rejouable.

create table if not exists doctor_absences (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  doctor_id uuid not null references profiles(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists doctor_absences_idx on doctor_absences (clinic_id, doctor_id, end_date);
alter table doctor_absences enable row level security;
drop policy if exists doctor_absences_select on doctor_absences;
drop policy if exists doctor_absences_write on doctor_absences;
create policy doctor_absences_select on doctor_absences for select using (clinic_id = (select current_clinic_id()));
create policy doctor_absences_write on doctor_absences for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','accueil'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','accueil'));
grant select, insert, delete on doctor_absences to authenticated;
grant all on doctor_absences to service_role;

-- Un rendez-vous ne peut plus être pris sur un jour d'absence déclarée du médecin
create or replace function appointments_absence_check() returns trigger language plpgsql as $$
begin
  if new.status = 'prevu' and exists (select 1 from doctor_absences d where d.doctor_id = new.doctor_id and d.clinic_id = new.clinic_id
      and (new.start_at at time zone 'UTC')::date between d.start_date and d.end_date) then
    raise exception 'Médecin absent ce jour-là (absence déclarée au planning)';
  end if;
  return new;
end $$;
drop trigger if exists appointments_absence on appointments;
create trigger appointments_absence before insert on appointments for each row execute function appointments_absence_check();

-- Message au patient : rendez-vous manqué (relance) ou annulé pour absence du médecin (report). Une fois par rendez-vous.
create or replace function appointment_notify(p_appt uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
declare a appointments; p patients; c clinics; ph text; d text; body text;
begin
  if not has_role('admin','medecin','infirmier','accueil') then raise exception 'Réservé à l''accueil et aux soignants'; end if;
  if p_kind not in ('relance', 'report') then raise exception 'Type de message inconnu'; end if;
  select * into a from appointments where id = p_appt and clinic_id = (select current_clinic_id());
  if a.id is null then raise exception 'Rendez-vous introuvable'; end if;
  select * into p from patients where id = a.patient_id;
  select * into c from clinics where id = a.clinic_id;
  ph := normalize_phone_sn(p.phone);
  if ph is null then raise exception 'Pas de numéro de téléphone valide pour ce patient'; end if;
  d := to_char(a.start_at at time zone 'UTC', 'DD/MM à HH24"h"MI');
  if p_kind = 'report' then
    if a.status <> 'prevu' then raise exception 'Seul un rendez-vous prévu peut être reporté'; end if;
    update appointments set status = 'annule' where id = a.id;
    body := 'Bonjour ' || p.first_name || ', votre rendez-vous du ' || d || ' à ' || c.name || ' est annulé (médecin absent). Appelez'
      || coalesce(' le ' || c.phone, ' l''accueil') || ' pour en fixer un nouveau. Toutes nos excuses.';
  else
    if a.status <> 'absent' then raise exception 'Seul un rendez-vous manqué peut être relancé'; end if;
    body := 'Bonjour ' || p.first_name || ', vous n''avez pas pu venir à votre rendez-vous du ' || d || ' à ' || c.name || '. Appelez'
      || coalesce(' le ' || c.phone, ' l''accueil') || ' pour en fixer un nouveau.';
  end if;
  insert into outbound_messages (clinic_id, patient_id, kind, channel, to_phone, body, created_by, dedupe_key)
  values (a.clinic_id, p.id, case p_kind when 'report' then 'rappel_rdv' else 'relance' end, 'sms', ph, left(body, 640), auth.uid(), p_kind || ':' || a.id)
  on conflict (dedupe_key) do nothing;
  if not found then raise exception 'Message déjà envoyé pour ce rendez-vous'; end if;
end $$;
revoke all on function appointment_notify(uuid, text) from public, anon;
grant execute on function appointment_notify(uuid, text) to authenticated;
