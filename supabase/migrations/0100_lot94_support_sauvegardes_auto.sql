-- Lot 94 : support avec tickets et délais garantis ; sauvegardes automatiques chiffrées par la clé publique de l'établissement.

-- ================================================================ support
create table if not exists support_tickets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  category text not null check (category in ('panne', 'erreur', 'acces', 'donnees', 'formation', 'demande', 'securite')),
  priority text not null check (priority in ('critique', 'haute', 'normale', 'basse')),
  subject text not null check (length(subject) between 3 and 200),
  description text not null check (length(description) between 3 and 5000),
  page_url text,
  status text not null default 'ouvert' check (status in ('ouvert', 'pris_en_charge', 'attente_client', 'resolu', 'clos')),
  assigned_to uuid,
  first_response_at timestamptz,
  resolved_at timestamptz,
  due_response_at timestamptz not null,
  due_resolution_at timestamptz not null,
  satisfaction int check (satisfaction between 1 and 5),
  unique (clinic_id, number)
);
create index if not exists support_tickets_open on support_tickets(status, due_resolution_at) where status not in ('resolu', 'clos');

create table if not exists support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  author_id uuid,
  author_name text not null,
  from_support boolean not null default false,
  internal boolean not null default false,
  body text not null check (length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists support_messages_ticket on support_messages(ticket_id, created_at);

alter table support_tickets enable row level security;
alter table support_messages enable row level security;
grant select on support_tickets, support_messages to authenticated;
grant all on support_tickets, support_messages to service_role;
drop policy if exists support_tickets_read on support_tickets;
create policy support_tickets_read on support_tickets for select using (
  (clinic_id = current_clinic_id() and (created_by = auth.uid() or has_role('admin'))) or is_platform_operator());
drop policy if exists support_messages_read on support_messages;
create policy support_messages_read on support_messages for select using (
  exists (select 1 from support_tickets t where t.id = ticket_id and ((t.clinic_id = current_clinic_id() and (t.created_by = auth.uid() or has_role('admin')) and not internal) or is_platform_operator())));

-- délais garantis (heures) : prise en charge et résolution
create or replace function support_sla(p_priority text) returns int[] language sql immutable as $$
  select case p_priority when 'critique' then array[1, 4] when 'haute' then array[4, 24] when 'normale' then array[8, 72] else array[24, 168] end
$$;

create or replace function open_ticket(p_category text, p_priority text, p_subject text, p_description text, p_page text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v uuid; sla int[] := support_sla(p_priority); n int;
begin
  if c is null then raise exception 'Non connecté'; end if;
  -- « critique » = activité de soins bloquée : réservé à l'administrateur et à la direction pour éviter les abus
  if p_priority = 'critique' and not has_role('admin', 'direction') then raise exception 'La priorité critique est réservée à l''administrateur et à la direction'; end if;
  select count(*) + 1 into n from support_tickets where clinic_id = c;
  insert into support_tickets(clinic_id, number, created_by, category, priority, subject, description, page_url, due_response_at, due_resolution_at)
  values (c, 'SUP-' || lpad(n::text, 5, '0'), auth.uid(), p_category, p_priority, trim(p_subject), trim(p_description), left(p_page, 300),
    now() + make_interval(hours => sla[1]), now() + make_interval(hours => sla[2]))
  returning id into v;
  return v;
end $$;
revoke all on function open_ticket(text, text, text, text, text) from public, anon;
grant execute on function open_ticket(text, text, text, text, text) to authenticated, service_role;

create or replace function reply_ticket(p_ticket uuid, p_body text, p_internal boolean default false, p_status text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t support_tickets; op boolean := is_platform_operator(); nm text;
begin
  select * into t from support_tickets where id = p_ticket for update;
  if t.id is null then raise exception 'Demande introuvable'; end if;
  if not op and not (t.clinic_id = current_clinic_id() and (t.created_by = auth.uid() or has_role('admin'))) then raise exception 'Accès refusé'; end if;
  if p_internal and not op then raise exception 'Note interne réservée au support'; end if;
  if p_status is not null and p_status not in ('ouvert', 'pris_en_charge', 'attente_client', 'resolu', 'clos') then raise exception 'État inconnu'; end if;
  if p_status is not null and not op and p_status not in ('clos', 'ouvert') then raise exception 'Seul le support change cet état'; end if;
  nm := coalesce((select full_name from profiles where id = auth.uid()), (select email from auth.users where id = auth.uid()), 'Support');
  if coalesce(trim(p_body), '') <> '' then
    insert into support_messages(ticket_id, author_id, author_name, from_support, internal, body) values (p_ticket, auth.uid(), nm, op, p_internal, trim(p_body));
  end if;
  update support_tickets set
    first_response_at = case when op and not p_internal and first_response_at is null then now() else first_response_at end,
    status = coalesce(p_status, case when op and not p_internal and status = 'ouvert' then 'pris_en_charge' when not op and status = 'attente_client' then 'pris_en_charge' else status end),
    resolved_at = case when coalesce(p_status, status) in ('resolu', 'clos') then coalesce(resolved_at, now()) else null end,
    assigned_to = case when op and assigned_to is null then auth.uid() else assigned_to end
  where id = p_ticket;
end $$;
revoke all on function reply_ticket(uuid, text, boolean, text) from public, anon;
grant execute on function reply_ticket(uuid, text, boolean, text) to authenticated, service_role;

create or replace function rate_ticket(p_ticket uuid, p_score int) returns void
language plpgsql security definer set search_path = public as $$
begin
  update support_tickets set satisfaction = p_score where id = p_ticket and clinic_id = current_clinic_id() and created_by = auth.uid() and status in ('resolu', 'clos');
  if not found then raise exception 'Évaluation possible une fois la demande résolue, par son auteur'; end if;
end $$;
revoke all on function rate_ticket(uuid, int) from public, anon;
grant execute on function rate_ticket(uuid, int) to authenticated, service_role;

-- indicateurs de service pour la console
create or replace function support_stats() returns jsonb language sql stable security definer set search_path = public as $$
  select case when not is_platform_operator() then null else jsonb_build_object(
    'ouverts', (select count(*) from support_tickets where status not in ('resolu', 'clos')),
    'critiques', (select count(*) from support_tickets where status not in ('resolu', 'clos') and priority = 'critique'),
    'en_retard', (select count(*) from support_tickets where status not in ('resolu', 'clos') and (due_resolution_at < now() or (first_response_at is null and due_response_at < now()))),
    'respect_prise_en_charge', (select round(100.0 * count(*) filter (where first_response_at <= due_response_at) / nullif(count(*) filter (where first_response_at is not null), 0), 1) from support_tickets where created_at > now() - interval '90 days'),
    'respect_resolution', (select round(100.0 * count(*) filter (where resolved_at <= due_resolution_at) / nullif(count(*) filter (where resolved_at is not null), 0), 1) from support_tickets where created_at > now() - interval '90 days'),
    'satisfaction', (select round(avg(satisfaction), 1) from support_tickets where satisfaction is not null and created_at > now() - interval '90 days')) end
$$;
revoke all on function support_stats() from public, anon;
grant execute on function support_stats() to authenticated, service_role;

-- ================================================================ sauvegardes automatiques chiffrées
-- L'établissement dépose sa clé publique ; la plateforme chiffre chaque nuit une copie complète avec cette clé.
-- Seul l'établissement, détenteur de la clé privée (protégée par sa phrase secrète), peut relire ces copies.
alter table clinics add column if not exists backup_public_key jsonb;
alter table clinics add column if not exists backup_key_set_at timestamptz;
alter table clinics add column if not exists backup_key_fingerprint text;

create table if not exists backup_archives (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  created_at timestamptz not null default now(),
  storage text not null check (storage in ('stockage', 'base')),
  path text,
  data bytea,
  size_bytes bigint not null,
  sha256 text not null,
  total_rows int not null,
  key_fingerprint text not null
);
create index if not exists backup_archives_clinic on backup_archives(clinic_id, created_at desc);
alter table backup_archives enable row level security;
grant select (id, clinic_id, created_at, storage, size_bytes, sha256, total_rows, key_fingerprint) on backup_archives to authenticated;
grant all on backup_archives to service_role;
drop policy if exists backup_archives_read on backup_archives;
create policy backup_archives_read on backup_archives for select using (clinic_id = current_clinic_id() and has_role('admin'));

create or replace function set_backup_public_key(p_key jsonb, p_fingerprint text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_key ->> 'kty' <> 'RSA' or length(p_key ->> 'n') < 600 or (p_key ? 'd') then raise exception 'Clé publique RSA de 4096 bits attendue (jamais la clé privée)'; end if;
  update clinics set backup_public_key = p_key, backup_key_set_at = now(), backup_key_fingerprint = p_fingerprint where id = current_clinic_id();
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), current_clinic_id(), 'cle_sauvegarde', 'etablissement', 'Clé des sauvegardes automatiques', jsonb_build_object('empreinte', p_fingerprint));
end $$;
revoke all on function set_backup_public_key(jsonb, text) from public, anon;
grant execute on function set_backup_public_key(jsonb, text) to authenticated, service_role;

-- lecture d'une table complète d'un établissement par le serveur (sauvegarde automatique)
create or replace function backup_table_for(p_clinic uuid, p_table text, p_offset int, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c) - 'backup_public_key'), '[]') into r from clinics c where c.id = p_clinic; return r;
  end if;
  if p_table in ('account_activations', 'backup_archives') or not exists (select 1 from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
      where c.table_schema = 'public' and c.table_name = p_table and c.column_name = 'clinic_id' and x.table_type = 'BASE TABLE') then raise exception 'Table non sauvegardable : %', p_table; end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table) into r using p_clinic, least(p_limit, 5000), p_offset;
  return r;
end $$;
revoke all on function backup_table_for(uuid, text, int, int) from public, anon, authenticated;
grant execute on function backup_table_for(uuid, text, int, int) to service_role;

create or replace function backup_tables_for(p_clinic uuid) returns table(name text, rows bigint)
language plpgsql stable security definer set search_path = public as $$
declare t text; n bigint;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  for t in select c.table_name from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
           where c.table_schema = 'public' and c.column_name = 'clinic_id' and x.table_type = 'BASE TABLE' and c.table_name not in ('account_activations', 'backup_archives') order by 1 loop
    execute format('select count(*) from %I where clinic_id = $1', t) into n using p_clinic;
    name := t; rows := n; return next;
  end loop;
  name := 'clinics'; rows := 1; return next;
end $$;
revoke all on function backup_tables_for(uuid) from public, anon, authenticated;
grant execute on function backup_tables_for(uuid) to service_role;

-- contenu chiffré d'une archive (administrateur de l'établissement, pour la tester ou la télécharger)
create or replace function backup_archive_data(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select encode(data, 'base64') from backup_archives where id = p_id and clinic_id = current_clinic_id() and has_role('admin') and storage = 'base'
$$;
revoke all on function backup_archive_data(uuid) from public, anon;
grant execute on function backup_archive_data(uuid) to authenticated, service_role;
