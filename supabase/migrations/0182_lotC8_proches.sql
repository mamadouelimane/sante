-- Lot C8 : nouvelles des proches d'un patient hospitalisé. Avec l'accord du patient (consigné), un proche désigné reçoit
-- par SMS les informations NON médicales du séjour : service d'hospitalisation, transfert de service, date de sortie prévue,
-- sortie. Aucun diagnostic, aucun résultat. Rejouable.
create table if not exists admission_contacts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  name text not null check (length(trim(name)) >= 2),
  relationship text,
  phone text not null,
  consent boolean not null check (consent),
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create index if not exists admission_contacts_adm on admission_contacts (admission_id) where removed_at is null;
alter table admission_contacts enable row level security;
drop policy if exists admission_contacts_select on admission_contacts;
drop policy if exists admission_contacts_write on admission_contacts;
create policy admission_contacts_select on admission_contacts for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil'));
create policy admission_contacts_write on admission_contacts for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil'));
grant select, insert, update on admission_contacts to authenticated;
grant all on admission_contacts to service_role;

create or replace function notify_admission_contacts(p_admission uuid, p_event text, p_text text) returns integer
language plpgsql security definer set search_path = public as $$
declare a admissions; p patients; k clinics; c record; ph text; n integer := 0;
begin
  select * into a from admissions where id = p_admission;
  if a.id is null then return 0; end if;
  select * into p from patients where id = a.patient_id;
  select * into k from clinics where id = a.clinic_id;
  for c in select * from admission_contacts where admission_id = a.id and removed_at is null loop
    ph := normalize_phone_sn(c.phone);
    if ph is null then continue; end if;
    insert into outbound_messages (clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
    values (a.clinic_id, p.id, 'messagerie', 'sms', ph, left(k.name || ' : ' || p.first_name || ' ' || p.last_name || ' ' || p_text, 640), 'proche:' || c.id || ':' || p_event)
    on conflict (dedupe_key) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function notify_admission_contacts(uuid, text, text) from public, anon, authenticated;

-- Proche ajouté : premier message (service d'hospitalisation)
create or replace function admission_contacts_welcome() returns trigger language plpgsql security definer set search_path = public as $$
declare w text;
begin
  select wd.name into w from admissions a left join wards wd on wd.id = a.ward_id where a.id = new.admission_id;
  perform notify_admission_contacts(new.admission_id, 'accueil:' || new.id, 'est hospitalisé(e)' || coalesce(' en ' || w, '') || '. Vous recevrez les nouvelles de son séjour (service, sortie). Pour toute question médicale, adressez-vous au service.');
  return null;
end $$;
drop trigger if exists admission_contacts_welcome on admission_contacts;
create trigger admission_contacts_welcome after insert on admission_contacts for each row execute function admission_contacts_welcome();

-- Événements du séjour : changement de service, date de sortie prévue, sortie
create or replace function admissions_notify_contacts() returns trigger language plpgsql security definer set search_path = public as $$
declare w text;
begin
  if not exists (select 1 from admission_contacts where admission_id = new.id and removed_at is null) then return null; end if;
  if new.ward_id is distinct from old.ward_id then
    select name into w from wards where id = new.ward_id;
    perform notify_admission_contacts(new.id, 'service:' || coalesce(new.ward_id::text, ''), 'a changé de service' || coalesce(' : ' || w, '') || '.');
  end if;
  if new.expected_discharge is distinct from old.expected_discharge and new.expected_discharge is not null and new.status = 'en_cours' then
    perform notify_admission_contacts(new.id, 'sortie_prevue:' || new.expected_discharge::date, 'devrait sortir le ' || to_char(new.expected_discharge, 'DD/MM') || ' (date indicative).');
  end if;
  if new.status <> old.status and new.status = 'sortie' then
    perform notify_admission_contacts(new.id, 'sortie', 'est sorti(e) de l''hôpital aujourd''hui.');
  end if;
  return null;
end $$;
drop trigger if exists admissions_notify_contacts on admissions;
create trigger admissions_notify_contacts after update of ward_id, expected_discharge, status on admissions for each row execute function admissions_notify_contacts();
