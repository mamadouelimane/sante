-- PRO12 : l'application patient existe (portail installable : rendez-vous, résultats, ordonnances, paiement
-- mobile, messages, carnet, enfants, assistant WhatsApp). Ajout : le patient choisit lui-même son canal
-- (SMS ou WhatsApp, si l'établissement le permet) et ses rappels, depuis son espace.

alter table messaging_settings add column if not exists patient_channel_choice boolean not null default false;

create table if not exists patient_contact_prefs (
  patient_id uuid primary key references patients(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  channel text not null default 'sms' check (channel in ('sms', 'whatsapp')),
  appointment_reminders boolean not null default true,
  care_reminders boolean not null default true,
  results_notice boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table patient_contact_prefs enable row level security;
drop policy if exists patient_contact_prefs_read on patient_contact_prefs;
create policy patient_contact_prefs_read on patient_contact_prefs for select to authenticated using (clinic_id = (select current_clinic_id()));
grant select on patient_contact_prefs to authenticated;
grant select, insert, update, delete on patient_contact_prefs to service_role;

-- chaque message sortant suit le choix du patient : canal préféré, et pas de message pour un type de rappel refusé
create or replace function outbound_messages_prefs() returns trigger language plpgsql security definer set search_path = public as $$
declare p record; v_choice boolean;
begin
  if new.patient_id is null then return new; end if;
  select * into p from patient_contact_prefs where patient_id = new.patient_id;
  if not found then return new; end if;
  if (new.kind = 'rappel_rdv' and not p.appointment_reminders)
     or (new.kind in ('rappel_vaccin', 'rappel_cpn', 'rappel_suivi') and not p.care_reminders)
     or (new.kind = 'resultat' and not p.results_notice) then
    return null;
  end if;
  select patient_channel_choice into v_choice from messaging_settings where clinic_id = new.clinic_id;
  if coalesce(v_choice, false) then new.channel := p.channel; end if;
  return new;
end $$;
drop trigger if exists outbound_messages_prefs on outbound_messages;
create trigger outbound_messages_prefs before insert on outbound_messages for each row execute function outbound_messages_prefs();
