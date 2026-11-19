-- Lot 49 : portail web du patient (résultats validés, ordonnances, factures et paiement, rendez-vous).
-- L'accueil ouvre l'accès : un code personnel (8 caractères) est remis ou envoyé par SMS ; seule son
-- empreinte (SHA-256) est conservée. Le patient se connecte avec son numéro de dossier et ce code ;
-- la session dure 30 minutes. Les tables ne sont lisibles que par le serveur (service_role).

alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check
  check (kind in ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail'));

create table if not exists patient_portal_accounts (
  patient_id uuid primary key references patients(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  logins integer not null default 0,
  revoked_at timestamptz
);
create table if not exists patient_portal_sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  patient_id uuid not null references patients(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);
create index if not exists portal_sessions_patient on patient_portal_sessions(patient_id, created_at desc);
create table if not exists patient_portal_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  ok boolean not null,
  at timestamptz not null default now()
);
create index if not exists portal_attempts_ip on patient_portal_attempts(ip, at desc);

alter table patient_portal_accounts enable row level security;
alter table patient_portal_sessions enable row level security;
alter table patient_portal_attempts enable row level security;
-- le personnel voit seulement si l'accès est ouvert (pas l'empreinte)
drop policy if exists portal_accounts_select on patient_portal_accounts;
create policy portal_accounts_select on patient_portal_accounts for select using (clinic_id = current_clinic_id() and has_role('admin', 'accueil', 'medecin', 'infirmier', 'caisse'));
revoke all on patient_portal_accounts, patient_portal_sessions, patient_portal_attempts from anon, authenticated;
grant select (patient_id, clinic_id, active, created_at, last_login_at, logins, revoked_at) on patient_portal_accounts to authenticated;
grant all on patient_portal_accounts, patient_portal_sessions, patient_portal_attempts to service_role;
drop trigger if exists portal_accounts_audit on patient_portal_accounts;
create trigger portal_accounts_audit after insert or update or delete on patient_portal_accounts for each row execute function trg_audit();

-- ouverture (ou renouvellement) de l'accès par le personnel ; l'empreinte du code est calculée par le serveur
create or replace function portal_enable(p_patient uuid, p_code_hash text, p_sms_body text)
returns void language plpgsql security definer set search_path = public as $$
declare p patients; v_phone text;
begin
  if not has_role('admin', 'accueil', 'medecin', 'infirmier', 'caisse') then raise exception 'Droits insuffisants'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  if p.deceased_at is not null then raise exception 'Patient décédé : accès impossible'; end if;
  insert into patient_portal_accounts(patient_id, clinic_id, code_hash, active, created_by)
  values (p_patient, current_clinic_id(), p_code_hash, true, auth.uid())
  on conflict (patient_id) do update set code_hash = excluded.code_hash, active = true, created_by = auth.uid(), created_at = now(), revoked_at = null;
  update patient_portal_sessions set ended_at = now() where patient_id = p_patient and ended_at is null;
  if p_sms_body is not null then
    v_phone := regexp_replace(coalesce(p.phone, ''), '[^0-9+]', '', 'g');
    if v_phone ~ '^(7|3)[0-9]{8}$' then v_phone := '+221' || v_phone; elsif v_phone ~ '^221[0-9]{9}$' then v_phone := '+' || v_phone; end if;
    if v_phone !~ '^\+[0-9]{8,15}$' then raise exception 'Numéro de téléphone du patient absent ou invalide'; end if;
    insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, created_by)
    values (current_clinic_id(), p_patient, 'portail', 'sms', v_phone, left(p_sms_body, 640), auth.uid());
  end if;
end $$;

create or replace function portal_revoke(p_patient uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'accueil', 'medecin', 'infirmier', 'caisse') then raise exception 'Droits insuffisants'; end if;
  update patient_portal_accounts set active = false, revoked_at = now() where patient_id = p_patient and clinic_id = current_clinic_id();
  update patient_portal_sessions set ended_at = now() where patient_id = p_patient and ended_at is null;
end $$;

revoke all on function portal_enable(uuid, text, text), portal_revoke(uuid) from public, anon;
grant execute on function portal_enable(uuid, text, text), portal_revoke(uuid) to authenticated;
