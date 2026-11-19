-- Lot 37 : rappels de rendez-vous par SMS et WhatsApp.
-- File d'envoi tracée, modèle de message par établissement, refus du patient respecté,
-- envoi par passerelle (agrégateur SMS ou WhatsApp) ou en simulation.

create table if not exists messaging_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  mode text not null default 'simulation' check (mode in ('desactive', 'simulation', 'api')),
  channel text not null default 'sms' check (channel in ('sms', 'whatsapp')),
  endpoint text check (endpoint is null or endpoint ~ '^https://'),
  sender text check (sender is null or length(sender) between 2 and 11),
  hours_before integer not null default 36 check (hours_before between 2 and 72),
  template text not null default 'Bonjour {prenom}, rappel de votre rendez-vous le {date} à {heure} avec {medecin} à {etablissement}. En cas d''empêchement, appelez le {telephone}.'
    check (length(template) between 20 and 480),
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table messaging_settings enable row level security;
drop policy if exists messaging_settings_select on messaging_settings;
drop policy if exists messaging_settings_insert on messaging_settings;
drop policy if exists messaging_settings_update on messaging_settings;
create policy messaging_settings_select on messaging_settings for select using (clinic_id = current_clinic_id());
create policy messaging_settings_insert on messaging_settings for insert with check (clinic_id = current_clinic_id() and has_role('admin'));
create policy messaging_settings_update on messaging_settings for update using (clinic_id = current_clinic_id() and has_role('admin')) with check (clinic_id = current_clinic_id());
grant select, insert, update on messaging_settings to authenticated;
revoke all on messaging_settings from anon;
grant all on messaging_settings to service_role;
drop trigger if exists messaging_settings_audit on messaging_settings;
create trigger messaging_settings_audit after insert or update or delete on messaging_settings for each row execute function trg_audit();

create or replace function messaging_settings_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.mode = 'api' and new.endpoint is null then raise exception 'Adresse de la passerelle obligatoire en mode API'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists messaging_settings_check_trg on messaging_settings;
create trigger messaging_settings_check_trg before insert or update on messaging_settings for each row execute function messaging_settings_check();

alter table patients add column if not exists reminders_opt_out boolean not null default false;

create table if not exists outbound_messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  appointment_id uuid references appointments(id) on delete cascade,
  kind text not null default 'rappel_rdv' check (kind in ('rappel_rdv', 'test')),
  channel text not null check (channel in ('sms', 'whatsapp')),
  to_phone text not null check (to_phone ~ '^\+[0-9]{8,15}$'),
  body text not null check (length(body) between 1 and 640),
  status text not null default 'a_envoyer' check (status in ('a_envoyer', 'envoye', 'simule', 'echec', 'annule')),
  attempts integer not null default 0,
  provider_ref text,
  error text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create unique index if not exists outbound_messages_once on outbound_messages(appointment_id, kind) where appointment_id is not null;
create index if not exists outbound_messages_queue on outbound_messages(status, created_at) where status = 'a_envoyer';
create index if not exists outbound_messages_clinic on outbound_messages(clinic_id, created_at desc);
alter table outbound_messages enable row level security;
drop policy if exists outbound_messages_select on outbound_messages;
create policy outbound_messages_select on outbound_messages for select using (clinic_id = current_clinic_id() and has_role('admin','accueil','direction'));
grant select on outbound_messages to authenticated;
revoke all on outbound_messages from anon;
grant all on outbound_messages to service_role;

-- numéro sénégalais au format international (+221 7X XXX XX XX ou fixe 33) ; autres numéros déjà en +
create or replace function normalize_phone_sn(p text) returns text
language sql immutable as $$
  select case
    when d ~ '^221[0-9]{9}$' then '+' || d
    when d ~ '^(7[05678]|3[03])[0-9]{7}$' then '+221' || d
    when p ~ '^\s*\+' and d ~ '^[0-9]{8,15}$' then '+' || d
    when d ~ '^00[0-9]{8,15}$' then '+' || substr(d, 3)
    else null end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x;
$$;

-- prépare les rappels des rendez-vous à venir dans la fenêtre réglée (une seule fois par rendez-vous).
-- p_clinic nul : tous les établissements (appel par la tâche planifiée, rôle service).
create or replace function queue_appointment_reminders(p_clinic uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  -- (dans une fonction security definer, current_user est le propriétaire : seul le rôle du jeton compte ;
  --  sans jeton, l'appel vient d'une console d'administration de la base)
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then
    raise exception 'Réservé à la tâche planifiée';
  end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin','accueil')) then
    raise exception 'Droits insuffisants';
  end if;
  insert into outbound_messages(clinic_id, patient_id, appointment_id, kind, channel, to_phone, body, created_by)
  select a.clinic_id, a.patient_id, a.id, 'rappel_rdv', s.channel, normalize_phone_sn(p.phone),
    left(replace(replace(replace(replace(replace(replace(s.template,
      '{prenom}', p.first_name),
      '{date}', to_char(a.start_at at time zone 'Africa/Dakar', 'DD/MM/YYYY')),
      '{heure}', to_char(a.start_at at time zone 'Africa/Dakar', 'HH24"h"MI')),
      '{medecin}', coalesce(d.full_name, 'votre médecin')),
      '{etablissement}', c.name),
      '{telephone}', coalesce(c.phone, '')), 640),
    auth.uid()
  from appointments a
  join messaging_settings s on s.clinic_id = a.clinic_id and s.mode <> 'desactive'
  join patients p on p.id = a.patient_id
  join clinics c on c.id = a.clinic_id
  left join profiles d on d.id = a.doctor_id
  where (p_clinic is null or a.clinic_id = p_clinic)
    and a.status = 'prevu' and a.start_at > now() and a.start_at <= now() + make_interval(hours => s.hours_before)
    and not p.reminders_opt_out and p.deceased_at is null and normalize_phone_sn(p.phone) is not null
  on conflict (appointment_id, kind) where appointment_id is not null do nothing;
  get diagnostics n = row_count;
  -- rendez-vous annulés entre-temps : les rappels pas encore partis sont annulés
  update outbound_messages m set status = 'annule', error = 'Rendez-vous annulé ou déplacé'
    from appointments a where m.appointment_id = a.id and m.status = 'a_envoyer'
      and (a.status <> 'prevu' or a.start_at <= now()) and (p_clinic is null or m.clinic_id = p_clinic);
  return n;
end $$;
revoke execute on function queue_appointment_reminders(uuid) from public, anon;
grant execute on function queue_appointment_reminders(uuid) to authenticated, service_role;

-- résultat d'une tentative d'envoi (appelé par le serveur, rôle service)
create or replace function mark_message(p_id uuid, p_status text, p_ref text, p_error text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  update outbound_messages set
    attempts = attempts + 1,
    status = case when p_status = 'echec' and attempts + 1 < 3 then 'a_envoyer' else p_status end,
    provider_ref = coalesce(p_ref, provider_ref), error = p_error,
    sent_at = case when p_status in ('envoye', 'simule') then now() else sent_at end
  where id = p_id and status = 'a_envoyer';
end $$;
revoke execute on function mark_message(uuid, text, text, text) from public, anon, authenticated;
grant execute on function mark_message(uuid, text, text, text) to service_role;

create or replace function reminder_stats(p_days integer default 30)
returns jsonb language sql stable security definer set search_path = public as $$
  with m as (select * from outbound_messages where clinic_id = current_clinic_id() and created_at >= now() - make_interval(days => p_days)),
  a as (select a.id, a.status, exists (select 1 from outbound_messages o where o.appointment_id = a.id and o.status in ('envoye', 'simule')) reminded
        from appointments a where a.clinic_id = current_clinic_id() and a.start_at between now() - make_interval(days => p_days) and now()
          and a.status in ('arrive', 'vu', 'absent'))
  select jsonb_build_object(
    'envoyes', (select count(*) from m where status = 'envoye'), 'simules', (select count(*) from m where status = 'simule'),
    'en_attente', (select count(*) from m where status = 'a_envoyer'), 'echecs', (select count(*) from m where status = 'echec'),
    'annules', (select count(*) from m where status = 'annule'),
    'absences_avec_rappel', (select count(*) from a where reminded and status = 'absent'), 'rdv_avec_rappel', (select count(*) from a where reminded),
    'absences_sans_rappel', (select count(*) from a where not reminded and status = 'absent'), 'rdv_sans_rappel', (select count(*) from a where not reminded),
    'patients_refus', (select count(*) from patients where clinic_id = current_clinic_id() and reminders_opt_out))
  where has_role('admin','accueil','direction');
$$;
revoke execute on function reminder_stats(integer) from public, anon;
grant execute on function reminder_stats(integer) to authenticated;
