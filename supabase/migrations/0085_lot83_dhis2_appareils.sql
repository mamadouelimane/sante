-- Lot 83 : envoi automatique du rapport mensuel DHIS2 et appareils autorisés à se connecter.

-- ---------------------------------------------------------------- DHIS2
alter table national_connectors drop constraint if exists national_connectors_kind_check;
alter table national_connectors add constraint national_connectors_kind_check check (kind in ('csu', 'registre_patients', 'openhim', 'sencsu', 'dhis2'));

create table if not exists dhis2_submissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  period text not null check (period ~ '^\d{6}$'),
  mode text not null check (mode in ('simulation', 'api')),
  trigger text not null check (trigger in ('auto', 'manuel')),
  status text not null check (status in ('accepte', 'partiel', 'rejete', 'erreur')),
  http int,
  imported int not null default 0,
  updated int not null default 0,
  ignored int not null default 0,
  conflicts jsonb not null default '[]',
  error text,
  payload_sha text,
  sent_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists dhis2_submissions_clinic on dhis2_submissions(clinic_id, period, created_at desc);
alter table dhis2_submissions enable row level security;
drop policy if exists dhis2_submissions_select on dhis2_submissions;
create policy dhis2_submissions_select on dhis2_submissions for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction'));
revoke all on dhis2_submissions from anon;
grant select on dhis2_submissions to authenticated;
grant all on dhis2_submissions to service_role;
drop trigger if exists dhis2_submissions_audit on dhis2_submissions;
create trigger dhis2_submissions_audit after insert on dhis2_submissions for each row execute function trg_audit();

-- ---------------------------------------------------------------- appareils
alter table clinics add column if not exists device_policy text not null default 'libre';
alter table clinics drop constraint if exists clinics_device_policy_check;
alter table clinics add constraint clinics_device_policy_check check (device_policy in ('libre', 'restreint'));

create table if not exists staff_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  device_hash text not null check (length(device_hash) = 64),
  label text not null,
  status text not null check (status in ('en_attente', 'autorise', 'revoque')),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  unique (user_id, device_hash)
);
create index if not exists staff_devices_clinic on staff_devices(clinic_id, status);
alter table staff_devices enable row level security;
drop policy if exists staff_devices_select on staff_devices;
create policy staff_devices_select on staff_devices for select using (clinic_id = current_clinic_id() and (has_role('admin') or user_id = auth.uid()));
revoke all on staff_devices from anon;
grant select on staff_devices to authenticated;
grant all on staff_devices to service_role;
drop trigger if exists staff_devices_audit on staff_devices;
create trigger staff_devices_audit after insert or delete or update of status on staff_devices for each row execute function trg_audit();

-- Appelée à chaque page : enregistre l'appareil et dit s'il peut ouvrir une session.
-- En politique « libre », tout appareil est autorisé (et inventorié). En « restreint », un nouvel appareil
-- attend l'accord d'un administrateur ; les administrateurs ne sont jamais bloqués (pas de verrouillage de l'établissement).
create or replace function device_check(p_hash text, p_label text) returns text
language plpgsql security definer set search_path = public as $$
declare me profiles; pol text; d staff_devices;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null or me.clinic_id is null then return 'autorise'; end if;
  if p_hash is null or length(p_hash) <> 64 then return 'autorise'; end if;
  select device_policy into pol from clinics where id = me.clinic_id;
  select * into d from staff_devices where user_id = me.id and device_hash = p_hash;
  if d.id is null then
    insert into staff_devices(clinic_id, user_id, device_hash, label, status)
    values (me.clinic_id, me.id, p_hash, left(coalesce(nullif(trim(p_label), ''), 'Appareil inconnu'), 120),
            case when pol = 'restreint' and me.role <> 'admin' then 'en_attente' else 'autorise' end)
    returning * into d;
  elsif d.last_seen < now() - interval '10 minutes' then
    update staff_devices set last_seen = now() where id = d.id;
  end if;
  if pol <> 'restreint' or me.role = 'admin' then return 'autorise'; end if;
  return d.status;
end $$;

create or replace function decide_device(p_device uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_status not in ('autorise', 'revoque') then raise exception 'Décision inconnue'; end if;
  update staff_devices set status = p_status, decided_by = auth.uid(), decided_at = now() where id = p_device and clinic_id = current_clinic_id();
  if not found then raise exception 'Appareil introuvable'; end if;
end $$;

create or replace function set_device_policy(p_policy text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_policy not in ('libre', 'restreint') then raise exception 'Politique inconnue'; end if;
  update clinics set device_policy = p_policy where id = current_clinic_id();
  -- passage en restreint : les appareils déjà utilisés restent autorisés, seuls les nouveaux attendent
end $$;

revoke all on function device_check(text, text), decide_device(uuid, text), set_device_policy(text) from public, anon;
grant execute on function device_check(text, text), decide_device(uuid, text), set_device_policy(text) to authenticated, service_role;
