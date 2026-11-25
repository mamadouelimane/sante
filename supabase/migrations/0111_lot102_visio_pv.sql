-- Gravity Santé — lot 102 : réunions en visioconférence, enregistrements, procès-verbaux.
-- Visioconférence : salle Jitsi propre à chaque réunion, sur le serveur déjà utilisé par la télésanté
-- (NEXT_PUBLIC_VISIO_URL : serveur souverain du ministère, ou meet.jit.si).
-- Enregistrements : audio de la salle (micro) ou de la visioconférence (onglet partagé), envoyés par morceaux
-- pendant la réunion (rien n'est perdu si le navigateur se ferme), information préalable des participants
-- obligatoire, durée de conservation, accès réservé aux participants.
-- Procès-verbal : document officiel numéroté (présents, excusés, absents, quorum, délibérations, décisions,
-- votes), figé par une empreinte SHA-256 et signé par le président et le secrétaire de séance. Idempotent.

alter table meetings add column if not exists mode text not null default 'presentiel';
alter table meetings drop constraint if exists meetings_mode_check;
alter table meetings add constraint meetings_mode_check check (mode in ('presentiel', 'visio', 'hybride'));
alter table meetings add column if not exists video_room text;
update meetings set video_room = 'gs-' || replace(gen_random_uuid()::text, '-', '') where video_room is null;
alter table meetings alter column video_room set default 'gs-' || replace(gen_random_uuid()::text, '-', '');
alter table clinics add column if not exists recording_retention_days integer not null default 365;
alter table clinics drop constraint if exists clinics_recording_retention_check;
alter table clinics add constraint clinics_recording_retention_check check (recording_retention_days between 30 and 3650);

-- ================================================================ enregistrements
create table if not exists meeting_recordings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  meeting_id uuid not null references meetings(id) on delete cascade,
  kind text not null check (kind in ('audio', 'video')),
  source text not null check (source in ('salle', 'visio', 'import')),
  mime text not null check (mime ~ '^(audio|video)/[a-z0-9.+-]+(;.*)?$'),
  file_name text,
  size bigint not null default 0,
  chunks integer not null default 0,
  duration_s integer,
  status text not null default 'en_cours' check (status in ('en_cours', 'termine')),
  consent_note text not null,
  started_by uuid references profiles(id) on delete set null default auth.uid(),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  retain_until date not null
);
create index if not exists meeting_recordings_meeting on meeting_recordings(meeting_id);
create table if not exists meeting_recording_chunks (
  recording_id uuid not null references meeting_recordings(id) on delete cascade,
  seq integer not null check (seq >= 0),
  clinic_id uuid not null references clinics(id) on delete cascade,
  size integer not null,
  path text,              -- objet du stockage de fichiers (bucket « reunions »)
  data bytea,             -- à défaut, dans la base
  primary key (recording_id, seq),
  check ((path is null) <> (data is null))
);

alter table meeting_recordings enable row level security;
alter table meeting_recording_chunks enable row level security;
drop policy if exists meeting_recordings_read on meeting_recordings;
create policy meeting_recordings_read on meeting_recordings for select using (clinic_id = current_clinic_id() and meeting_can_read(meeting_id));
grant select on meeting_recordings to authenticated;
grant all on meeting_recordings, meeting_recording_chunks to service_role;

create or replace function recording_start(p_meeting uuid, p_kind text, p_source text, p_mime text, p_file text, p_informed boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare m meetings; r uuid; days integer;
begin
  select * into m from meetings where id = p_meeting and clinic_id = current_clinic_id();
  if m.id is null then raise exception 'Réunion introuvable'; end if;
  if not meeting_can_edit(m.id) then raise exception 'Seuls l''organisateur, le président et le secrétaire de séance enregistrent la réunion'; end if;
  if m.status = 'annulee' then raise exception 'Réunion annulée'; end if;
  if not coalesce(p_informed, false) then raise exception 'Informez les participants avant d''enregistrer la réunion'; end if;
  select recording_retention_days into days from clinics where id = m.clinic_id;
  insert into meeting_recordings(clinic_id, meeting_id, kind, source, mime, file_name, consent_note, retain_until)
  values (m.clinic_id, m.id, p_kind, p_source, p_mime, nullif(trim(p_file), ''),
          'Participants informés de l''enregistrement, déclaré par ' || (select full_name from profiles where id = auth.uid()) || ' le ' || to_char(now(), 'DD/MM/YYYY HH24:MI'),
          current_date + coalesce(days, 365))
  returning id into r;
  return r;
end $$;

-- appelé par le serveur (clé de service) après contrôle des droits : ajoute un morceau
create or replace function recording_add_chunk(p_recording uuid, p_seq integer, p_size integer, p_path text, p_data bytea) returns void
language plpgsql security definer set search_path = public as $$
declare r meeting_recordings;
begin
  select * into r from meeting_recordings where id = p_recording for update;
  if r.id is null or r.status <> 'en_cours' then raise exception 'Enregistrement clos ou introuvable'; end if;
  insert into meeting_recording_chunks(recording_id, seq, clinic_id, size, path, data) values (r.id, p_seq, r.clinic_id, p_size, p_path, p_data)
  on conflict (recording_id, seq) do update set size = excluded.size, path = excluded.path, data = excluded.data;
  update meeting_recordings set chunks = (select count(*) from meeting_recording_chunks where recording_id = r.id),
    size = (select coalesce(sum(size), 0) from meeting_recording_chunks where recording_id = r.id) where id = r.id;
end $$;

create or replace function recording_finish(p_recording uuid, p_duration integer) returns void
language plpgsql security definer set search_path = public as $$
declare r meeting_recordings;
begin
  select * into r from meeting_recordings where id = p_recording and clinic_id = current_clinic_id() for update;
  if r.id is null then raise exception 'Enregistrement introuvable'; end if;
  if not meeting_can_edit(r.meeting_id) then raise exception 'Non autorisé'; end if;
  if r.chunks = 0 then delete from meeting_recordings where id = r.id; raise exception 'Enregistrement vide : rien n''a été conservé'; end if;
  update meeting_recordings set status = 'termine', ended_at = now(), duration_s = greatest(0, coalesce(p_duration, extract(epoch from now() - started_at)::integer)) where id = r.id;
end $$;

-- suppression (organisateur, direction) : renvoie les chemins de stockage à effacer
create or replace function recording_delete(p_recording uuid) returns setof text
language plpgsql security definer set search_path = public as $$
declare r meeting_recordings;
begin
  select * into r from meeting_recordings where id = p_recording and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Enregistrement introuvable'; end if;
  if not meeting_can_edit(r.meeting_id) then raise exception 'Non autorisé'; end if;
  return query select path from meeting_recording_chunks where recording_id = r.id and path is not null;
  delete from meeting_recordings where id = r.id;
end $$;

-- purge des enregistrements arrivés à échéance (tâche quotidienne, clé de service)
create or replace function recordings_purge() returns setof text
language plpgsql security definer set search_path = public as $$
begin
  return query select c.path from meeting_recording_chunks c join meeting_recordings r on r.id = c.recording_id where r.retain_until < current_date and c.path is not null;
  delete from meeting_recordings where retain_until < current_date;
  -- enregistrements interrompus depuis plus de deux jours : clos en l'état
  update meeting_recordings set status = 'termine', ended_at = coalesce(ended_at, now()) where status = 'en_cours' and started_at < now() - interval '2 days' and chunks > 0;
  delete from meeting_recordings where status = 'en_cours' and started_at < now() - interval '2 days' and chunks = 0;
end $$;

-- ================================================================ procès-verbal
create table if not exists meeting_pv (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  meeting_id uuid not null unique references meetings(id) on delete cascade,
  number text,
  instance text not null,
  opened_at time,
  closed_at time,
  quorum_required integer check (quorum_required is null or quorum_required >= 0),
  preamble text,
  conclusion text,
  president_id uuid references profiles(id) on delete set null,
  secretary_id uuid references profiles(id) on delete set null,
  status text not null default 'brouillon' check (status in ('brouillon', 'a_signer', 'signe')),
  content_hash text,
  submitted_at timestamptz,
  president_signed_at timestamptz,
  secretary_signed_at timestamptz,
  adopted_note text,
  created_at timestamptz not null default now()
);
create table if not exists meeting_pv_items (
  id uuid primary key default gen_random_uuid(),
  pv_id uuid not null references meeting_pv(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  position integer not null,
  title text not null,
  discussion text,
  decision text,
  decision_kind text not null default 'information' check (decision_kind in ('information', 'decision', 'recommandation', 'vote')),
  votes_for integer check (votes_for is null or votes_for >= 0),
  votes_against integer check (votes_against is null or votes_against >= 0),
  votes_abstain integer check (votes_abstain is null or votes_abstain >= 0)
);
create index if not exists meeting_pv_items_pv on meeting_pv_items(pv_id, position);

alter table meeting_pv enable row level security;
alter table meeting_pv_items enable row level security;
drop policy if exists meeting_pv_read on meeting_pv;
create policy meeting_pv_read on meeting_pv for select using (clinic_id = current_clinic_id() and meeting_can_read(meeting_id));
drop policy if exists meeting_pv_write on meeting_pv;
create policy meeting_pv_write on meeting_pv for update using (clinic_id = current_clinic_id() and status = 'brouillon' and meeting_can_edit(meeting_id))
  with check (clinic_id = current_clinic_id() and status = 'brouillon');
drop policy if exists meeting_pv_items_read on meeting_pv_items;
create policy meeting_pv_items_read on meeting_pv_items for select using (exists (select 1 from meeting_pv p where p.id = pv_id));
drop policy if exists meeting_pv_items_write on meeting_pv_items;
create policy meeting_pv_items_write on meeting_pv_items for all
  using (exists (select 1 from meeting_pv p where p.id = pv_id and p.status = 'brouillon' and meeting_can_edit(p.meeting_id)))
  with check (clinic_id = current_clinic_id() and exists (select 1 from meeting_pv p where p.id = pv_id and p.status = 'brouillon' and meeting_can_edit(p.meeting_id)));
grant select, update on meeting_pv to authenticated;
grant select, insert, update, delete on meeting_pv_items to authenticated;
grant all on meeting_pv, meeting_pv_items to service_role;

-- création du PV à partir de la réunion : instance, président, secrétaire, points de l'ordre du jour
create or replace function pv_init(p_meeting uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare m meetings; pv uuid; pres uuid; sec uuid; line text; pos integer := 0;
begin
  select * into m from meetings where id = p_meeting and clinic_id = current_clinic_id();
  if m.id is null then raise exception 'Réunion introuvable'; end if;
  if not meeting_can_edit(m.id) then raise exception 'Réservé à l''organisateur, au président et au secrétaire de séance'; end if;
  select id into pv from meeting_pv where meeting_id = m.id;
  if pv is not null then return pv; end if;
  select user_id into pres from meeting_participants where meeting_id = m.id and role = 'president' limit 1;
  select user_id into sec from meeting_participants where meeting_id = m.id and role = 'secretaire' limit 1;
  insert into meeting_pv(clinic_id, meeting_id, instance, opened_at, closed_at, president_id, secretary_id, preamble)
  values (m.clinic_id, m.id, m.title, (m.starts_at at time zone 'UTC')::time, (m.ends_at at time zone 'UTC')::time, coalesce(pres, m.organizer_id), coalesce(sec, pres, m.organizer_id),
          'La séance est ouverte par le président, qui constate le quorum et rappelle l''ordre du jour.')
  returning id into pv;
  for line in select trim(regexp_replace(l, '^\s*(\d+[.)]|[-•])\s*', '')) from regexp_split_to_table(coalesce(m.agenda, ''), E'\n') l where trim(l) <> '' loop
    continue when line = '';
    pos := pos + 1;
    insert into meeting_pv_items(pv_id, clinic_id, position, title) values (pv, m.clinic_id, pos, line);
  end loop;
  return pv;
end $$;

-- texte canonique du PV : ce que signent le président et le secrétaire
create or replace function pv_canonical(p_pv uuid) returns text
language sql stable security definer set search_path = public as $$
  select concat_ws(E'\n',
    'PV ' || coalesce(p.number, ''), p.instance, to_char(m.starts_at at time zone 'UTC', 'YYYY-MM-DD'), coalesce(m.location, ''),
    coalesce(p.opened_at::text, ''), coalesce(p.closed_at::text, ''), coalesce(p.quorum_required::text, ''),
    coalesce(p.president_id::text, ''), coalesce(p.secretary_id::text, ''), coalesce(p.preamble, ''), coalesce(p.conclusion, ''),
    (select string_agg(mp.user_id::text || ':' || coalesce(mp.present::text, '?') || ':' || mp.response, ',' order by mp.user_id) from meeting_participants mp where mp.meeting_id = m.id),
    (select string_agg(concat_ws('|', i.position, i.title, coalesce(i.discussion, ''), coalesce(i.decision, ''), i.decision_kind, coalesce(i.votes_for, -1), coalesce(i.votes_against, -1), coalesce(i.votes_abstain, -1)), E'\n' order by i.position, i.id)
       from meeting_pv_items i where i.pv_id = p.id))
  from meeting_pv p join meetings m on m.id = p.meeting_id where p.id = p_pv
$$;

create or replace function pv_submit(p_pv uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare p meeting_pv;
begin
  select * into p from meeting_pv where id = p_pv and clinic_id = current_clinic_id() for update;
  if p.id is null then raise exception 'Procès-verbal introuvable'; end if;
  if not meeting_can_edit(p.meeting_id) then raise exception 'Non autorisé'; end if;
  if p.status <> 'brouillon' then raise exception 'Procès-verbal déjà soumis'; end if;
  if p.president_id is null or p.secretary_id is null then raise exception 'Désignez le président et le secrétaire de séance'; end if;
  if not exists (select 1 from meeting_pv_items where pv_id = p.id and coalesce(trim(decision), trim(discussion), '') <> '') then
    raise exception 'Rédigez au moins une délibération ou une décision'; end if;
  if exists (select 1 from meeting_participants where meeting_id = p.meeting_id and present is null) then
    raise exception 'Relevez d''abord les présences dans le compte rendu de la réunion'; end if;
  update meeting_pv set number = coalesce(number, 'PV-' || to_char(now(), 'YYYY') || '-' || lpad(next_counter(p.clinic_id, 'pv_' || to_char(now(), 'YYYY'))::text, 3, '0'))
  where id = p.id;
  update meeting_pv set status = 'a_signer', submitted_at = now(), content_hash = encode(digest(pv_canonical(p.id), 'sha256'), 'hex') where id = p.id;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select p.clinic_id, u, 'info', 'Procès-verbal à signer : ' || p.instance, null, '/communication/reunions/' || p.meeting_id || '/pv'
  from (select p.president_id u union select p.secretary_id) x where u is distinct from auth.uid();
end $$;

-- signature : l'empreinte recalculée doit être identique à celle figée à la soumission
create or replace function pv_sign(p_pv uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare p meeting_pv; h text;
begin
  select * into p from meeting_pv where id = p_pv and clinic_id = current_clinic_id() for update;
  if p.id is null then raise exception 'Procès-verbal introuvable'; end if;
  if p.status <> 'a_signer' then raise exception 'Le procès-verbal n''est pas en attente de signature'; end if;
  h := encode(digest(pv_canonical(p.id), 'sha256'), 'hex');
  if h <> p.content_hash then raise exception 'Le contenu a changé depuis la soumission : signature refusée'; end if;
  if auth.uid() = p.president_id and p.president_signed_at is null then update meeting_pv set president_signed_at = now() where id = p.id;
  elsif auth.uid() = p.secretary_id and p.secretary_signed_at is null then update meeting_pv set secretary_signed_at = now() where id = p.id;
  else raise exception 'Seuls le président et le secrétaire de séance signent ce procès-verbal';
  end if;
  select * into p from meeting_pv where id = p.id;
  if p.president_signed_at is not null and p.secretary_signed_at is not null then
    update meeting_pv set status = 'signe' where id = p.id;
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select p.clinic_id, user_id, 'info', 'Procès-verbal signé : ' || p.instance, p.number, '/communication/reunions/' || p.meeting_id || '/pv'
    from meeting_participants where meeting_id = p.meeting_id and user_id is distinct from auth.uid();
    return 'signe';
  end if;
  return 'a_signer';
end $$;

-- renvoi en rédaction (avant signature complète), par exemple pour corriger une erreur
create or replace function pv_reopen(p_pv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p meeting_pv;
begin
  select * into p from meeting_pv where id = p_pv and clinic_id = current_clinic_id() for update;
  if p.id is null or not meeting_can_edit(p.meeting_id) then raise exception 'Non autorisé'; end if;
  if p.status <> 'a_signer' then raise exception 'Un procès-verbal signé ne se modifie plus'; end if;
  update meeting_pv set status = 'brouillon', president_signed_at = null, secretary_signed_at = null, content_hash = null where id = p.id;
end $$;

create or replace function pv_verify(p_pv uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select p.content_hash is not null and p.content_hash = encode(digest(pv_canonical(p.id), 'sha256'), 'hex')
  from meeting_pv p where p.id = p_pv and p.clinic_id = current_clinic_id() and meeting_can_read(p.meeting_id)
$$;

-- ================================================================ IA : projet de PV à partir de l'enregistrement
alter table ai_settings add column if not exists allow_meeting boolean not null default false;
alter table ai_calls drop constraint if exists ai_calls_feature_check;
alter table ai_calls add constraint ai_calls_feature_check check (feature in ('dictee', 'radio', 'recherche', 'wolof', 'scribe', 'codage', 'preparation', 'reponse', 'rdv', 'reunion'));
create or replace function ai_feature_on(s ai_settings, p_feature text) returns boolean
language sql immutable as $$
  select case p_feature when 'dictee' then s.allow_dictation when 'radio' then s.allow_imaging when 'recherche' then s.allow_search when 'wolof' then s.allow_wolof
    when 'scribe' then s.allow_scribe when 'codage' then s.allow_scribe when 'preparation' then s.allow_prep when 'reponse' then s.allow_reply when 'rdv' then s.allow_bot
    when 'reunion' then s.allow_meeting else false end
$$;
create or replace function set_ai_meeting(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  update ai_settings set allow_meeting = coalesce(p_on, false), updated_by = auth.uid(), updated_at = now() where clinic_id = current_clinic_id();
  if not found then raise exception 'Choisissez d''abord le service d''IA'; end if;
end $$;

do $$ declare f text; begin
  foreach f in array array['recording_add_chunk(uuid, integer, integer, text, bytea)', 'recordings_purge()', 'pv_canonical(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  foreach f in array array['recording_start(uuid, text, text, text, text, boolean)', 'recording_finish(uuid, integer)', 'recording_delete(uuid)',
      'pv_init(uuid)', 'pv_submit(uuid)', 'pv_sign(uuid)', 'pv_reopen(uuid)', 'pv_verify(uuid)', 'set_ai_meeting(boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
