-- Lot 68 : raccordement à la couche d'interopérabilité nationale OpenHIE (OpenHIM).
-- Les événements cliniques des patients qui ont accepté le partage (création ou mise à jour d'identité,
-- consultation terminée, sortie d'hospitalisation) sont mis en file d'attente puis envoyés au canal FHIR
-- d'OpenHIM sous forme de Bundle « transaction ». Envois tracés, rejoués en cas d'échec, mode simulation.

alter table national_connectors drop constraint if exists national_connectors_kind_check;
alter table national_connectors add constraint national_connectors_kind_check check (kind in ('csu', 'registre_patients', 'openhim'));

create table if not exists hie_outbox (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  event text not null check (event in ('patient', 'consultation', 'sortie')),
  patient_id uuid not null references patients(id) on delete cascade,
  ref_id uuid,                                  -- consultation ou séjour
  status text not null default 'en_attente' check (status in ('en_attente', 'envoye', 'simule', 'echec', 'abandonne')),
  attempts integer not null default 0,
  next_try_at timestamptz not null default now(),
  http_status integer,
  last_error text,
  transaction_id text,                          -- identifiant de transaction renvoyé par OpenHIM
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists hie_outbox_due on hie_outbox(status, next_try_at) where status in ('en_attente', 'echec');
create unique index if not exists hie_outbox_pending_uniq on hie_outbox(event, patient_id, coalesce(ref_id, '00000000-0000-0000-0000-000000000000'::uuid)) where status in ('en_attente', 'echec');

alter table hie_outbox enable row level security;
drop policy if exists hie_outbox_select on hie_outbox;
create policy hie_outbox_select on hie_outbox for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction'));
revoke all on hie_outbox from anon;
grant select on hie_outbox to authenticated;
grant all on hie_outbox to service_role;

-- mise en file : seulement si le connecteur est actif et que le patient a accepté le partage
create or replace function hie_enqueue(p_clinic uuid, p_event text, p_patient uuid, p_ref uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from national_connectors where clinic_id = p_clinic and kind = 'openhim' and mode <> 'desactive') then return; end if;
  if not exists (select 1 from patients where id = p_patient and share_consent = 'accorde') then return; end if;
  insert into hie_outbox(clinic_id, event, patient_id, ref_id) values (p_clinic, p_event, p_patient, p_ref) on conflict do nothing;
end $$;
revoke all on function hie_enqueue(uuid, text, uuid, uuid) from public, anon, authenticated;

create or replace function hie_trg_patient() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or (new.first_name, new.last_name, new.sex, new.birth_date, new.phone, new.address, new.nin, new.share_consent)
       is distinct from (old.first_name, old.last_name, old.sex, old.birth_date, old.phone, old.address, old.nin, old.share_consent) then
    perform hie_enqueue(new.clinic_id, 'patient', new.id, null);
  end if;
  return null;
end $$;
drop trigger if exists hie_patient on patients;
create trigger hie_patient after insert or update on patients for each row execute function hie_trg_patient();

create or replace function hie_trg_opd() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'terminee' and (tg_op = 'INSERT' or old.status is distinct from 'terminee') then perform hie_enqueue(new.clinic_id, 'consultation', new.patient_id, new.id); end if;
  return null;
end $$;
drop trigger if exists hie_opd on opd_visits;
create trigger hie_opd after insert or update of status on opd_visits for each row execute function hie_trg_opd();

create or replace function hie_trg_adm() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('sortie', 'transfere', 'decede') and old.status = 'en_cours' then perform hie_enqueue(new.clinic_id, 'sortie', new.patient_id, new.id); end if;
  return null;
end $$;
drop trigger if exists hie_adm on admissions;
create trigger hie_adm after update of status on admissions for each row execute function hie_trg_adm();

-- reprise manuelle (administrateur)
create or replace function hie_retry(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  update hie_outbox set status = 'en_attente', next_try_at = now(), last_error = null where id = p_id and clinic_id = current_clinic_id() and status in ('echec', 'abandonne');
  if not found then raise exception 'Envoi introuvable ou déjà envoyé'; end if;
end $$;

-- envoi complet de l'historique des patients consentants (première mise en service)
create or replace function hie_backfill() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if not exists (select 1 from national_connectors where clinic_id = current_clinic_id() and kind = 'openhim' and mode <> 'desactive') then raise exception 'Activez d''abord le connecteur OpenHIM'; end if;
  insert into hie_outbox(clinic_id, event, patient_id) select clinic_id, 'patient', id from patients where clinic_id = current_clinic_id() and share_consent = 'accorde' on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function hie_retry(uuid), hie_backfill() from public, anon;
grant execute on function hie_retry(uuid), hie_backfill() to authenticated, service_role;
