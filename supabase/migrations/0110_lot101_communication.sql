-- Gravity Santé — lot 101 : module Communication.
-- Messagerie interne entre agents (conversations directes, groupes, fil de chaque service), réunions
-- (convocation, réponses, présences, compte rendu, actions suivies), courrier entrant et sortant
-- (enregistrement, imputation, traitement, réponse signée, envoi), notes de service, notes administratives,
-- circulaires, décisions et informations (validation, publication numérotée, diffusion ciblée, lecture),
-- communication externe (plan, validation, publication). S'appuie sur les rôles, services, notifications et
-- circuits de validation existants. Idempotent ; la valeur d'énumération 'communication' est ajoutée en 0109.

-- ================================================================ circuits : nouveaux objets
alter table approval_circuits drop constraint if exists approval_circuits_object_type_check;
alter table approval_circuits add constraint approval_circuits_object_type_check check (object_type in
  ('demande_interne', 'demande_achat', 'bon_commande', 'document', 'courrier_sortant', 'note', 'communication_externe'));

-- pièces jointes (courriers scannés, supports de réunion, annexes de notes)
create table if not exists comm_attachments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  owner_type text not null check (owner_type in ('courrier', 'reunion', 'note', 'externe')),
  owner_id uuid not null,
  file_name text not null,
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')),
  size integer not null check (size between 1 and 5242880),
  sha256 text not null,
  content bytea not null,
  uploaded_by uuid references profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create index if not exists comm_attachments_owner on comm_attachments(owner_type, owner_id);

-- ================================================================ messagerie interne
create table if not exists chat_threads (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('direct', 'groupe', 'service')),
  title text,
  department_id uuid references departments(id) on delete cascade,
  direct_key text,                      -- 'uuid1:uuid2' trié, pour retrouver une conversation directe
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  unique (clinic_id, direct_key),
  unique (clinic_id, department_id)
);
create table if not exists chat_members (
  thread_id uuid not null references chat_threads(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  last_read_at timestamptz not null default '-infinity',
  joined_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
create index if not exists chat_members_user on chat_members(user_id);
create table if not exists chat_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references chat_threads(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  author_id uuid references profiles(id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_thread on chat_messages(thread_id, created_at);

create or replace function chat_is_member(p_thread uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from chat_members where thread_id = p_thread and user_id = auth.uid())
$$;

-- fil du service : tous les agents actifs rattachés au service en sont membres
create or replace function chat_sync_service(p_thread uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t chat_threads;
begin
  select * into t from chat_threads where id = p_thread;
  if t.kind <> 'service' then return; end if;
  insert into chat_members(thread_id, user_id, clinic_id)
  select t.id, p.id, t.clinic_id from profiles p where p.clinic_id = t.clinic_id and p.active and p.department_id = t.department_id
  on conflict do nothing;
  delete from chat_members m using profiles p where m.thread_id = t.id and p.id = m.user_id and (not p.active or p.department_id is distinct from t.department_id);
end $$;

create or replace function chat_open_direct(p_other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); k text; t uuid;
begin
  if p_other = auth.uid() then raise exception 'Choisissez un collègue'; end if;
  if not exists (select 1 from profiles where id = p_other and clinic_id = c and active) then raise exception 'Collègue introuvable'; end if;
  k := least(auth.uid()::text, p_other::text) || ':' || greatest(auth.uid()::text, p_other::text);
  select id into t from chat_threads where clinic_id = c and direct_key = k;
  if t is null then
    insert into chat_threads(clinic_id, kind, direct_key, created_by) values (c, 'direct', k, auth.uid()) returning id into t;
    insert into chat_members(thread_id, user_id, clinic_id) values (t, auth.uid(), c), (t, p_other, c);
  end if;
  return t;
end $$;

create or replace function chat_create_group(p_title text, p_members uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); t uuid;
begin
  if coalesce(trim(p_title), '') = '' then raise exception 'Nommez le groupe'; end if;
  insert into chat_threads(clinic_id, kind, title, created_by) values (c, 'groupe', trim(p_title), auth.uid()) returning id into t;
  insert into chat_members(thread_id, user_id, clinic_id)
  select t, p.id, c from profiles p where p.clinic_id = c and p.active and (p.id = any(coalesce(p_members, '{}')) or p.id = auth.uid())
  on conflict do nothing;
  if (select count(*) from chat_members where thread_id = t) < 2 then raise exception 'Ajoutez au moins un collègue'; end if;
  return t;
end $$;

create or replace function chat_service_thread(p_department uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); t uuid; nm text;
begin
  select name into nm from departments where id = p_department and clinic_id = c;
  if nm is null then raise exception 'Service introuvable'; end if;
  select id into t from chat_threads where clinic_id = c and department_id = p_department;
  if t is null then
    insert into chat_threads(clinic_id, kind, title, department_id, created_by) values (c, 'service', nm, p_department, auth.uid()) returning id into t;
  end if;
  perform chat_sync_service(t);
  return t;
end $$;

create or replace function chat_post(p_thread uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare m uuid; c uuid;
begin
  if not chat_is_member(p_thread) then raise exception 'Vous ne participez pas à cette conversation'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception 'Message vide'; end if;
  select clinic_id into c from chat_threads where id = p_thread;
  insert into chat_messages(thread_id, clinic_id, author_id, body) values (p_thread, c, auth.uid(), trim(p_body)) returning id into m;
  update chat_threads set last_message_at = now() where id = p_thread;
  update chat_members set last_read_at = now() where thread_id = p_thread and user_id = auth.uid();
  return m;
end $$;

create or replace function chat_mark_read(p_thread uuid) returns void
language sql security definer set search_path = public as $$
  update chat_members set last_read_at = now() where thread_id = p_thread and user_id = auth.uid()
$$;

-- conversations non lues de la personne connectée
create or replace function chat_unread() returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer from chat_members m join chat_threads t on t.id = m.thread_id
  where m.user_id = auth.uid() and exists (select 1 from chat_messages x where x.thread_id = t.id and x.created_at > m.last_read_at and x.author_id is distinct from auth.uid())
$$;

-- ================================================================ réunions
create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  title text not null check (length(trim(title)) >= 3),
  kind text not null default 'service' check (kind in ('direction', 'cme', 'service', 'staff_medical', 'comite', 'commission', 'formation', 'externe', 'autre')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  online_link text,
  organizer_id uuid references profiles(id) on delete set null default auth.uid(),
  department_id uuid references departments(id) on delete set null,
  agenda text,
  external_participants text,
  status text not null default 'planifiee' check (status in ('planifiee', 'tenue', 'annulee')),
  minutes text,
  minutes_published_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);
create table if not exists meeting_participants (
  meeting_id uuid not null references meetings(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  role text not null default 'participant' check (role in ('participant', 'president', 'secretaire')),
  response text not null default 'en_attente' check (response in ('en_attente', 'accepte', 'decline')),
  present boolean,
  primary key (meeting_id, user_id)
);
create index if not exists meeting_participants_user on meeting_participants(user_id);
create table if not exists meeting_actions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  title text not null,
  owner_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'a_faire' check (status in ('a_faire', 'fait')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function meeting_can_edit(p_meeting uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin', 'direction') or exists (select 1 from meetings where id = p_meeting and organizer_id = auth.uid())
    or exists (select 1 from meeting_participants where meeting_id = p_meeting and user_id = auth.uid() and role in ('president', 'secretaire'))
$$;
create or replace function meeting_can_read(p_meeting uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select meeting_can_edit(p_meeting) or exists (select 1 from meeting_participants where meeting_id = p_meeting and user_id = auth.uid())
$$;

create or replace function meeting_create(p_title text, p_kind text, p_start timestamptz, p_end timestamptz, p_location text, p_link text, p_department uuid,
  p_agenda text, p_external text, p_participants uuid[], p_secretary uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m uuid;
begin
  if c is null then raise exception 'Non connecté'; end if;
  if p_start is null then raise exception 'Indiquez la date et l''heure'; end if;
  insert into meetings(clinic_id, title, kind, starts_at, ends_at, location, online_link, department_id, agenda, external_participants)
  values (c, trim(p_title), coalesce(p_kind, 'service'), p_start, p_end, nullif(trim(p_location), ''), nullif(trim(p_link), ''), p_department, p_agenda, nullif(trim(p_external), ''))
  returning id into m;
  insert into meeting_participants(meeting_id, user_id, clinic_id, role, response) values (m, auth.uid(), c, 'president', 'accepte') on conflict do nothing;
  insert into meeting_participants(meeting_id, user_id, clinic_id)
  select m, p.id, c from profiles p where p.clinic_id = c and p.active and p.id = any(coalesce(p_participants, '{}')) on conflict do nothing;
  if p_secretary is not null then
    update meeting_participants set role = 'secretaire' where meeting_id = m and user_id = p_secretary and role <> 'president';
  end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select c, user_id, 'info', 'Convocation : ' || trim(p_title), to_char(p_start at time zone 'Africa/Dakar', 'DD/MM/YYYY à HH24:MI') || coalesce(' · ' || nullif(trim(p_location), ''), ''), '/communication/reunions/' || m
  from meeting_participants where meeting_id = m and user_id <> auth.uid();
  return m;
end $$;

create or replace function meeting_respond(p_meeting uuid, p_response text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_response not in ('accepte', 'decline') then raise exception 'Réponse invalide'; end if;
  update meeting_participants set response = p_response where meeting_id = p_meeting and user_id = auth.uid();
  if not found then raise exception 'Vous n''êtes pas convoqué(e) à cette réunion'; end if;
end $$;

-- compte rendu : présences, texte, actions ; publication = diffusion aux participants
create or replace function meeting_save_minutes(p_meeting uuid, p_minutes text, p_present uuid[], p_publish boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  if not meeting_can_edit(p_meeting) then raise exception 'Réservé à l''organisateur, au président et au secrétaire de séance'; end if;
  select * into m from meetings where id = p_meeting and clinic_id = current_clinic_id() for update;
  if m.status = 'annulee' then raise exception 'Réunion annulée'; end if;
  if m.minutes_published_at is not null then raise exception 'Compte rendu déjà diffusé'; end if;
  if p_publish and length(trim(coalesce(p_minutes, ''))) < 20 then raise exception 'Le compte rendu est trop court pour être diffusé'; end if;
  update meeting_participants set present = (user_id = any(coalesce(p_present, '{}'))) where meeting_id = m.id;
  update meetings set minutes = p_minutes, status = 'tenue', minutes_published_at = case when p_publish then now() end where id = m.id;
  if p_publish then
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select m.clinic_id, user_id, 'info', 'Compte rendu : ' || m.title, 'Le compte rendu de la réunion est disponible.', '/communication/reunions/' || m.id
    from meeting_participants where meeting_id = m.id and user_id <> auth.uid();
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select m.clinic_id, owner_id, 'info', 'Action à mener : ' || title, coalesce('Échéance ' || to_char(due_date, 'DD/MM/YYYY'), 'Décidée en réunion'), '/communication/reunions/' || m.id
    from meeting_actions where meeting_id = m.id and owner_id is not null and owner_id <> auth.uid();
  end if;
end $$;

create or replace function meeting_cancel(p_meeting uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  if not meeting_can_edit(p_meeting) then raise exception 'Réservé à l''organisateur'; end if;
  update meetings set status = 'annulee', cancel_reason = nullif(trim(p_reason), '') where id = p_meeting and status = 'planifiee' returning * into m;
  if m.id is null then raise exception 'Réunion déjà tenue ou annulée'; end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select m.clinic_id, user_id, 'warn', 'Réunion annulée : ' || m.title, coalesce(m.cancel_reason, ''), '/communication/reunions/' || m.id
  from meeting_participants where meeting_id = m.id and user_id <> auth.uid();
end $$;

-- ================================================================ courrier
create table if not exists mail_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  direction text not null check (direction in ('entrant', 'sortant')),
  mail_date date not null default current_date,
  correspondent text not null,
  correspondent_address text,
  subject text not null check (length(trim(subject)) >= 3),
  category text not null default 'administration' check (category in ('ministere', 'administration', 'partenaire', 'fournisseur', 'assurance', 'juridique', 'patient', 'personnel', 'syndicat', 'autre')),
  channel text not null default 'poste' check (channel in ('poste', 'depot', 'email', 'coursier', 'fax')),
  external_ref text,
  confidential boolean not null default false,
  urgent boolean not null default false,
  summary text,
  body text,                                   -- texte du courrier sortant
  department_id uuid references departments(id) on delete set null,
  assignee_id uuid references profiles(id) on delete set null,
  instruction text check (instruction in ('attribution', 'information', 'avis', 'signature')),
  imputation_note text,
  due_date date,
  status text not null default 'enregistre' check (status in ('enregistre', 'impute', 'en_traitement', 'repondu', 'classe', 'brouillon', 'en_validation', 'valide', 'envoye', 'rejete')),
  in_reply_to uuid references mail_items(id) on delete set null,
  signatory text,
  sent_at timestamptz,
  rejection_note text,
  registered_by uuid references profiles(id) on delete set null default auth.uid(),
  imputed_by uuid references profiles(id) on delete set null,
  imputed_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mail_items_clinic on mail_items(clinic_id, direction, created_at desc);
create table if not exists mail_log (
  id bigint generated always as identity primary key,
  mail_id uuid not null references mail_items(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  at timestamptz not null default now(),
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  action text not null,
  note text
);

create or replace function mail_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number is null then
    new.number := case new.direction when 'entrant' then 'CA' else 'CD' end || to_char(coalesce(new.mail_date, current_date), 'YY') || '-' ||
      lpad(next_counter(new.clinic_id, 'courrier_' || new.direction)::text, 5, '0');
  end if;
  return new;
end $$;
drop trigger if exists mail_items_before on mail_items;
create trigger mail_items_before before insert on mail_items for each row execute function mail_before();

-- bureau du courrier : enregistre, impute, voit tout (sauf confidentiel réservé)
create or replace function mail_office() returns boolean
language sql stable security definer set search_path = public as $$ select has_role('admin', 'direction', 'secretariat', 'communication') $$;

create or replace function mail_can_read(m mail_items) returns boolean
language sql stable security definer set search_path = public as $$
  select m.clinic_id = current_clinic_id() and (
    has_role('admin', 'direction')
    or m.assignee_id = auth.uid() or m.registered_by = auth.uid()
    or (not m.confidential and (mail_office()
        or (m.department_id is not null and m.department_id = (select department_id from profiles where id = auth.uid())))))
$$;

create or replace function mail_log_add(p_mail uuid, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into mail_log(mail_id, clinic_id, action, note) select id, clinic_id, p_action, nullif(trim(p_note), '') from mail_items where id = p_mail
$$;

create or replace function mail_register(p_direction text, p_date date, p_correspondent text, p_address text, p_subject text, p_category text, p_channel text,
  p_ref text, p_confidential boolean, p_urgent boolean, p_summary text, p_body text, p_reply_to uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m uuid; parent mail_items;
begin
  if p_direction = 'entrant' and not mail_office() then raise exception 'L''enregistrement du courrier arrivé revient au bureau du courrier'; end if;
  if coalesce(trim(p_correspondent), '') = '' then raise exception 'Indiquez l''expéditeur ou le destinataire'; end if;
  if p_reply_to is not null then
    select * into parent from mail_items where id = p_reply_to and clinic_id = c;
    if parent.id is null or not mail_can_read(parent) then raise exception 'Courrier d''origine introuvable'; end if;
  end if;
  insert into mail_items(clinic_id, direction, mail_date, correspondent, correspondent_address, subject, category, channel, external_ref, confidential, urgent, summary, body,
                         in_reply_to, status, department_id)
  values (c, p_direction, coalesce(p_date, current_date), trim(p_correspondent), nullif(trim(p_address), ''), trim(p_subject), coalesce(p_category, 'administration'),
          coalesce(p_channel, 'poste'), nullif(trim(p_ref), ''), coalesce(p_confidential, parent.confidential, false), coalesce(p_urgent, false), nullif(trim(p_summary), ''), p_body,
          p_reply_to, case p_direction when 'entrant' then 'enregistre' else 'brouillon' end,
          case when p_direction = 'sortant' then coalesce(parent.department_id, (select department_id from profiles where id = auth.uid())) end)
  returning id into m;
  perform mail_log_add(m, case p_direction when 'entrant' then 'Enregistré à l''arrivée' else 'Projet de réponse rédigé' end, null);
  if p_reply_to is not null then
    update mail_items set status = 'en_traitement' where id = p_reply_to and status in ('enregistre', 'impute');
    perform mail_log_add(p_reply_to, 'Réponse en préparation', null);
  end if;
  return m;
end $$;

-- imputation par la direction (ou le bureau du courrier) : service et/ou personne, consigne, échéance
create or replace function mail_impute(p_mail uuid, p_department uuid, p_assignee uuid, p_instruction text, p_due date, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare m mail_items;
begin
  if not mail_office() then raise exception 'Imputation réservée à la direction et au bureau du courrier'; end if;
  select * into m from mail_items where id = p_mail and clinic_id = current_clinic_id() and direction = 'entrant' for update;
  if m.id is null then raise exception 'Courrier introuvable'; end if;
  if m.status in ('repondu', 'classe') then raise exception 'Courrier déjà traité'; end if;
  if p_department is null and p_assignee is null then raise exception 'Imputez à un service ou à une personne'; end if;
  update mail_items set department_id = p_department, assignee_id = p_assignee, instruction = coalesce(p_instruction, 'attribution'), due_date = p_due,
    imputation_note = nullif(trim(p_note), ''), status = 'impute', imputed_by = auth.uid(), imputed_at = now() where id = m.id;
  perform mail_log_add(m.id, 'Imputé' || coalesce(' à ' || (select full_name from profiles where id = p_assignee), '') || coalesce(' · ' || (select name from departments where id = p_department), '')
    || ' (' || coalesce(p_instruction, 'attribution') || ')', p_note);
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select m.clinic_id, u, case when m.urgent then 'warn' else 'info' end, 'Courrier imputé : ' || m.subject,
    'Pour ' || coalesce(p_instruction, 'attribution') || coalesce(' · réponse avant le ' || to_char(p_due, 'DD/MM/YYYY'), ''), '/communication/courrier/' || m.id
  from (select p_assignee u where p_assignee is not null
        union select head_id from departments where id = p_department and head_id is not null and p_assignee is null) x
  where u is distinct from auth.uid();
end $$;

create or replace function mail_close(p_mail uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare m mail_items;
begin
  select * into m from mail_items where id = p_mail and clinic_id = current_clinic_id() for update;
  if m.id is null or not mail_can_read(m) then raise exception 'Courrier introuvable'; end if;
  if not (mail_office() or m.assignee_id = auth.uid()) then raise exception 'Seul le destinataire de l''imputation ou le bureau du courrier classe ce courrier'; end if;
  if m.direction <> 'entrant' or m.status in ('repondu', 'classe') then raise exception 'Courrier déjà traité'; end if;
  update mail_items set status = 'classe', closed_at = now() where id = m.id;
  perform mail_log_add(m.id, 'Classé', p_note);
end $$;

create or replace function mail_save_draft(p_mail uuid, p_subject text, p_body text, p_correspondent text, p_signatory text) returns void
language plpgsql security definer set search_path = public as $$
declare m mail_items;
begin
  select * into m from mail_items where id = p_mail and clinic_id = current_clinic_id() for update;
  if m.id is null or not mail_can_read(m) then raise exception 'Courrier introuvable'; end if;
  if m.direction <> 'sortant' or m.status not in ('brouillon', 'rejete') then raise exception 'Seul un projet de courrier est modifiable'; end if;
  update mail_items set subject = coalesce(nullif(trim(p_subject), ''), subject), body = p_body, correspondent = coalesce(nullif(trim(p_correspondent), ''), correspondent),
    signatory = nullif(trim(p_signatory), ''), status = 'brouillon', rejection_note = null where id = m.id;
end $$;

-- soumission à la signature : circuit « courrier sortant » ; sans circuit, la direction ou le bureau valide
create or replace function mail_submit(p_mail uuid) returns text
language plpgsql security definer set search_path = public as $$
declare m mail_items; n integer;
begin
  select * into m from mail_items where id = p_mail and clinic_id = current_clinic_id() for update;
  if m.id is null or not mail_can_read(m) then raise exception 'Courrier introuvable'; end if;
  if m.direction <> 'sortant' or m.status not in ('brouillon', 'rejete') then raise exception 'Courrier déjà soumis'; end if;
  if length(trim(coalesce(m.body, ''))) < 30 then raise exception 'Rédigez le texte du courrier avant de le soumettre'; end if;
  update mail_items set status = 'en_validation' where id = m.id;
  n := approval_start('courrier_sortant', m.id, 0, m.department_id, 'Courrier ' || m.number || ' à ' || m.correspondent || ' : ' || m.subject, '/communication/courrier/' || m.id);
  perform mail_log_add(m.id, 'Soumis à la signature', null);
  if n > 0 then return 'en_validation'; end if;
  if not has_role('admin', 'direction') then
    update mail_items set status = 'brouillon' where id = m.id;
    raise exception 'Aucun circuit de signature : la direction valide ce courrier';
  end if;
  update mail_items set status = 'valide' where id = m.id;
  perform mail_log_add(m.id, 'Validé pour envoi', null);
  return 'valide';
end $$;

create or replace function mail_mark_sent(p_mail uuid, p_channel text, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
declare m mail_items;
begin
  if not mail_office() then raise exception 'L''expédition revient au bureau du courrier'; end if;
  select * into m from mail_items where id = p_mail and clinic_id = current_clinic_id() for update;
  if m.direction <> 'sortant' or m.status <> 'valide' then raise exception 'Le courrier doit être validé avant envoi'; end if;
  update mail_items set status = 'envoye', sent_at = now(), channel = coalesce(p_channel, channel), external_ref = coalesce(nullif(trim(p_ref), ''), external_ref) where id = m.id;
  perform mail_log_add(m.id, 'Expédié', p_ref);
  if m.in_reply_to is not null then
    update mail_items set status = 'repondu', closed_at = now() where id = m.in_reply_to and status not in ('classe');
    perform mail_log_add(m.in_reply_to, 'Réponse expédiée (' || m.number || ')', null);
  end if;
end $$;

-- ================================================================ notes de service, notes administratives, circulaires, décisions, informations
create table if not exists staff_notes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  kind text not null default 'note_service' check (kind in ('note_service', 'note_administrative', 'circulaire', 'decision', 'information')),
  title text not null check (length(trim(title)) >= 3),
  body text not null default '',
  audience staff_role[] not null default '{}',
  department_id uuid references departments(id) on delete set null,
  require_ack boolean not null default true,
  pinned boolean not null default false,
  signatory text,
  status text not null default 'brouillon' check (status in ('brouillon', 'en_validation', 'publiee', 'rejetee', 'archivee')),
  author_id uuid references profiles(id) on delete set null default auth.uid(),
  published_at timestamptz,
  expires_on date,
  rejection_note text,
  created_at timestamptz not null default now()
);
create table if not exists staff_note_reads (
  note_id uuid not null references staff_notes(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (note_id, user_id)
);

create or replace function note_readers(p_note uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p join staff_notes n on n.id = p_note
  where p.clinic_id = n.clinic_id and p.active
    and (cardinality(n.audience) = 0 or p.role = any(n.audience) or p.extra_roles && n.audience)
    and (n.department_id is null or p.department_id = n.department_id)
$$;

create or replace function note_writer() returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin', 'direction', 'communication', 'rh', 'qualite', 'secretariat') or exists (select 1 from departments where head_id = auth.uid())
$$;

create or replace function note_save(p_id uuid, p_kind text, p_title text, p_body text, p_audience staff_role[], p_department uuid, p_ack boolean, p_pinned boolean, p_signatory text, p_expires date)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); n staff_notes; nid uuid;
begin
  if not note_writer() then raise exception 'La rédaction des notes est réservée à la direction, à la communication, aux RH, à la qualité, aux secrétariats et aux chefs de service'; end if;
  if p_id is null then
    insert into staff_notes(clinic_id, kind, title, body, audience, department_id, require_ack, pinned, signatory, expires_on)
    values (c, coalesce(p_kind, 'note_service'), trim(p_title), coalesce(p_body, ''), coalesce(p_audience, '{}'), p_department, coalesce(p_ack, true), coalesce(p_pinned, false), nullif(trim(p_signatory), ''), p_expires)
    returning id into nid;
    return nid;
  end if;
  select * into n from staff_notes where id = p_id and clinic_id = c for update;
  if n.id is null then raise exception 'Note introuvable'; end if;
  if n.status not in ('brouillon', 'rejetee') then raise exception 'Une note publiée ne se modifie plus : publiez une nouvelle note'; end if;
  if n.author_id is distinct from auth.uid() and not has_role('admin', 'direction', 'communication') then raise exception 'Seul l''auteur modifie ce brouillon'; end if;
  update staff_notes set kind = coalesce(p_kind, kind), title = trim(p_title), body = coalesce(p_body, ''), audience = coalesce(p_audience, '{}'), department_id = p_department,
    require_ack = coalesce(p_ack, true), pinned = coalesce(p_pinned, false), signatory = nullif(trim(p_signatory), ''), expires_on = p_expires, status = 'brouillon', rejection_note = null
  where id = n.id;
  return n.id;
end $$;

create or replace function note_publish(p_note uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n staff_notes; prefix text;
begin
  select * into n from staff_notes where id = p_note for update;
  prefix := case n.kind when 'note_service' then 'NS' when 'note_administrative' then 'NA' when 'circulaire' then 'CIRC' when 'decision' then 'DEC' else 'INFO' end;
  update staff_notes set status = 'publiee', published_at = now(),
    number = coalesce(number, prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(next_counter(n.clinic_id, 'note_' || prefix || to_char(now(), 'YYYY'))::text, 3, '0'))
  where id = n.id;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select n.clinic_id, r, 'info', case n.kind when 'information' then 'Information : ' else 'Nouvelle note : ' end || n.title, null, '/communication/notes/' || n.id
  from note_readers(n.id) r where r is distinct from auth.uid();
end $$;

create or replace function note_submit(p_note uuid) returns text
language plpgsql security definer set search_path = public as $$
declare n staff_notes; k integer;
begin
  select * into n from staff_notes where id = p_note and clinic_id = current_clinic_id() for update;
  if n.id is null then raise exception 'Note introuvable'; end if;
  if n.status not in ('brouillon', 'rejetee') then raise exception 'Note déjà soumise'; end if;
  if n.author_id is distinct from auth.uid() and not has_role('admin', 'direction', 'communication') then raise exception 'Seul l''auteur soumet ce brouillon'; end if;
  if length(trim(n.body)) < 20 then raise exception 'Le texte de la note est trop court'; end if;
  update staff_notes set status = 'en_validation' where id = n.id;
  k := approval_start('note', n.id, 0, n.department_id, n.title, '/communication/notes/' || n.id);
  if k > 0 then return 'en_validation'; end if;
  if not has_role('admin', 'direction', 'communication') then
    update staff_notes set status = 'brouillon' where id = n.id;
    raise exception 'Aucun circuit de validation des notes : la direction ou la communication publie';
  end if;
  perform note_publish(n.id);
  return 'publiee';
end $$;

create or replace function note_ack(p_note uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from staff_notes where id = p_note and clinic_id = current_clinic_id() and status = 'publiee') then raise exception 'Note introuvable'; end if;
  insert into staff_note_reads(note_id, user_id, clinic_id) values (p_note, auth.uid(), current_clinic_id()) on conflict do nothing;
end $$;

create or replace function note_archive(p_note uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction', 'communication') then raise exception 'Réservé à la direction et à la communication'; end if;
  update staff_notes set status = 'archivee', pinned = false where id = p_note and clinic_id = current_clinic_id() and status = 'publiee';
end $$;

create or replace function my_unread_notes() returns table(note_id uuid, number text, kind text, title text, published_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.number, n.kind, n.title, n.published_at from staff_notes n
  where n.clinic_id = current_clinic_id() and n.status = 'publiee' and n.require_ack and (n.expires_on is null or n.expires_on >= current_date)
    and auth.uid() in (select note_readers(n.id))
    and not exists (select 1 from staff_note_reads r where r.note_id = n.id and r.user_id = auth.uid())
  order by n.published_at desc
$$;

create or replace function note_read_stats(p_note uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('attendus', (select count(*) from note_readers(p_note)),
    'lus', (select count(*) from staff_note_reads r where r.note_id = p_note and r.user_id in (select note_readers(p_note))))
  where exists (select 1 from staff_notes where id = p_note and clinic_id = current_clinic_id())
$$;

-- ================================================================ communication externe
create table if not exists ext_comms (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  title text not null check (length(trim(title)) >= 3),
  channel text not null default 'communique' check (channel in ('communique', 'presse', 'reseaux_sociaux', 'site_web', 'radio_tv', 'affichage', 'sms', 'evenement')),
  target text,
  planned_on date,
  body text not null default '',
  status text not null default 'redaction' check (status in ('redaction', 'en_validation', 'valide', 'publie', 'annule', 'rejete')),
  link text,
  reach integer check (reach is null or reach >= 0),
  published_at timestamptz,
  rejection_note text,
  author_id uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create or replace function ext_submit(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare e ext_comms; k integer;
begin
  if not has_role('admin', 'direction', 'communication') then raise exception 'Réservé à la communication et à la direction'; end if;
  select * into e from ext_comms where id = p_id and clinic_id = current_clinic_id() for update;
  if e.id is null then raise exception 'Publication introuvable'; end if;
  if e.status not in ('redaction', 'rejete') then raise exception 'Déjà soumise'; end if;
  if length(trim(e.body)) < 20 then raise exception 'Rédigez le texte avant de le soumettre'; end if;
  update ext_comms set status = 'en_validation', rejection_note = null where id = e.id;
  k := approval_start('communication_externe', e.id, 0, null, e.title, '/communication/externe/' || e.id);
  if k > 0 then return 'en_validation'; end if;
  update ext_comms set status = 'valide' where id = e.id;
  return 'valide';
end $$;

-- ================================================================ validation : décisions finales
create or replace function approval_finalize(p_type text, p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type = 'demande_interne' then
    update requisitions set status = case when p_ok then 'validee' else 'rejetee' end, decided_at = now(), decision_note = p_note where id = p_id;
  elsif p_type = 'demande_achat' then
    update purchase_requests set status = case when p_ok then 'approuvee' else 'rejetee' end, decided_by = auth.uid(), decided_at = now(), decision_note = p_note
    where id = p_id and status = 'soumise';
  elsif p_type = 'bon_commande' then
    update purchase_orders set status = case when p_ok then 'approuve' else 'brouillon' end,
      approved_by = case when p_ok then auth.uid() end, approved_at = case when p_ok then now() end
    where id = p_id and status = 'a_approuver';
  elsif p_type = 'document' then
    if p_ok then perform qdoc_publish(p_id);
    else update qdoc_versions set status = 'rejetee', rejection_note = p_note where id = p_id; end if;
  elsif p_type = 'courrier_sortant' then
    update mail_items set status = case when p_ok then 'valide' else 'rejete' end, rejection_note = case when p_ok then null else p_note end,
      signatory = coalesce(signatory, case when p_ok then (select full_name from profiles where id = auth.uid()) end) where id = p_id;
    perform mail_log_add(p_id, case when p_ok then 'Signé, validé pour envoi' else 'Refusé à la signature' end, p_note);
  elsif p_type = 'note' then
    if p_ok then perform note_publish(p_id);
    else update staff_notes set status = 'rejetee', rejection_note = p_note where id = p_id; end if;
  elsif p_type = 'communication_externe' then
    update ext_comms set status = case when p_ok then 'valide' else 'rejete' end, rejection_note = case when p_ok then null else p_note end where id = p_id;
  end if;
end $$;

-- ================================================================ RLS et droits
alter table comm_attachments enable row level security;
alter table chat_threads enable row level security;
alter table chat_members enable row level security;
alter table chat_messages enable row level security;
alter table meetings enable row level security;
alter table meeting_participants enable row level security;
alter table meeting_actions enable row level security;
alter table mail_items enable row level security;
alter table mail_log enable row level security;
alter table staff_notes enable row level security;
alter table staff_note_reads enable row level security;
alter table ext_comms enable row level security;

drop policy if exists chat_threads_read on chat_threads;
create policy chat_threads_read on chat_threads for select using (chat_is_member(id));
drop policy if exists chat_members_read on chat_members;
create policy chat_members_read on chat_members for select using (chat_is_member(thread_id));
drop policy if exists chat_messages_read on chat_messages;
create policy chat_messages_read on chat_messages for select using (chat_is_member(thread_id));

drop policy if exists meetings_read on meetings;
create policy meetings_read on meetings for select using (clinic_id = current_clinic_id() and meeting_can_read(id));
drop policy if exists meetings_write on meetings;
create policy meetings_write on meetings for update using (clinic_id = current_clinic_id() and meeting_can_edit(id) and status = 'planifiee')
  with check (clinic_id = current_clinic_id());
drop policy if exists meeting_participants_read on meeting_participants;
create policy meeting_participants_read on meeting_participants for select using (meeting_can_read(meeting_id));
drop policy if exists meeting_actions_read on meeting_actions;
create policy meeting_actions_read on meeting_actions for select using (meeting_can_read(meeting_id) or owner_id = auth.uid());
drop policy if exists meeting_actions_write on meeting_actions;
create policy meeting_actions_write on meeting_actions for all using (meeting_can_edit(meeting_id) or owner_id = auth.uid())
  with check (clinic_id = current_clinic_id() and (meeting_can_edit(meeting_id) or owner_id = auth.uid()));

drop policy if exists mail_items_read on mail_items;
create policy mail_items_read on mail_items for select using (mail_can_read(mail_items));
drop policy if exists mail_log_read on mail_log;
create policy mail_log_read on mail_log for select using (exists (select 1 from mail_items m where m.id = mail_id));

drop policy if exists staff_notes_read on staff_notes;
create policy staff_notes_read on staff_notes for select using (clinic_id = current_clinic_id() and (
  (status in ('publiee', 'archivee') and auth.uid() in (select note_readers(id))) or author_id = auth.uid() or has_role('admin', 'direction', 'communication')
  or exists (select 1 from approvals a where a.object_type = 'note' and a.object_id = staff_notes.id and approval_can_decide(a))));
drop policy if exists staff_note_reads_read on staff_note_reads;
create policy staff_note_reads_read on staff_note_reads for select using (clinic_id = current_clinic_id() and (user_id = auth.uid() or has_role('admin', 'direction', 'communication')));

drop policy if exists ext_comms_read on ext_comms;
create policy ext_comms_read on ext_comms for select using (clinic_id = current_clinic_id() and (has_role('admin', 'direction', 'communication') or status = 'publie'
  or exists (select 1 from approvals a where a.object_type = 'communication_externe' and a.object_id = ext_comms.id and approval_can_decide(a))));
drop policy if exists ext_comms_write on ext_comms;
create policy ext_comms_write on ext_comms for all using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'communication') and status in ('redaction', 'rejete', 'valide'))
  with check (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'communication'));

-- pièces jointes : visibles si l'objet l'est ; dépôt via le serveur après contrôle
create or replace function comm_attachment_visible(p_type text, p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_type
    when 'courrier' then exists (select 1 from mail_items m where m.id = p_owner and mail_can_read(m))
    when 'reunion' then meeting_can_read(p_owner)
    when 'note' then exists (select 1 from staff_notes n where n.id = p_owner and n.clinic_id = current_clinic_id()
                             and (n.status in ('publiee', 'archivee') or n.author_id = auth.uid() or has_role('admin', 'direction', 'communication')))
    when 'externe' then exists (select 1 from ext_comms e where e.id = p_owner and e.clinic_id = current_clinic_id())
    else false end
$$;
drop policy if exists comm_attachments_read on comm_attachments;
create policy comm_attachments_read on comm_attachments for select using (clinic_id = current_clinic_id() and comm_attachment_visible(owner_type, owner_id));
drop policy if exists comm_attachments_insert on comm_attachments;
create policy comm_attachments_insert on comm_attachments for insert with check (clinic_id = current_clinic_id() and comm_attachment_visible(owner_type, owner_id));

grant select on chat_threads, chat_members, chat_messages, meeting_participants, mail_items, mail_log, staff_notes, staff_note_reads to authenticated;
grant select, update on meetings to authenticated;
grant select, insert, update, delete on meeting_actions, ext_comms to authenticated;
grant select, insert on comm_attachments to authenticated;
grant all on comm_attachments, chat_threads, chat_members, chat_messages, meetings, meeting_participants, meeting_actions, mail_items, mail_log, staff_notes, staff_note_reads, ext_comms to service_role;

do $$ declare f text; begin
  foreach f in array array['chat_sync_service(uuid)', 'note_publish(uuid)', 'mail_log_add(uuid, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['chat_is_member(uuid)', 'chat_open_direct(uuid)', 'chat_create_group(text, uuid[])', 'chat_service_thread(uuid)', 'chat_post(uuid, text)', 'chat_mark_read(uuid)', 'chat_unread()',
      'meeting_can_edit(uuid)', 'meeting_can_read(uuid)', 'meeting_create(text, text, timestamptz, timestamptz, text, text, uuid, text, text, uuid[], uuid)', 'meeting_respond(uuid, text)',
      'meeting_save_minutes(uuid, text, uuid[], boolean)', 'meeting_cancel(uuid, text)',
      'mail_office()', 'mail_can_read(mail_items)', 'mail_register(text, date, text, text, text, text, text, text, boolean, boolean, text, text, uuid)',
      'mail_impute(uuid, uuid, uuid, text, date, text)', 'mail_close(uuid, text)', 'mail_save_draft(uuid, text, text, text, text)', 'mail_submit(uuid)', 'mail_mark_sent(uuid, text, text)',
      'note_readers(uuid)', 'note_writer()', 'note_save(uuid, text, text, text, staff_role[], uuid, boolean, boolean, text, date)', 'note_submit(uuid)', 'note_ack(uuid)', 'note_archive(uuid)', 'my_unread_notes()', 'note_read_stats(uuid)',
      'ext_submit(uuid)', 'comm_attachment_visible(text, uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  execute 'revoke all on function approval_finalize(text, uuid, boolean, text) from public, anon, authenticated';
end $$;

-- profil type
insert into staff_templates(code, label, category, role, extra_roles, description, sort)
values ('charge_communication', 'Chargé(e) de communication', 'administratif', 'communication', '{}',
        'Notes et informations au personnel, communication externe (communiqués, réseaux sociaux, presse), courrier et réunions de direction.', 46)
on conflict (code) do update set label = excluded.label, role = excluded.role, description = excluded.description;

-- ================================================================ démonstration
do $$
declare cl record; ci uuid; dir uuid; adm uuid; med uuid; inf uuid; m uuid; t uuid; n uuid; ped uuid;
begin
  for cl in select id from clinics where is_demo loop
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'note') on conflict do nothing returning id into ci;
    if ci is not null then insert into approval_steps(clinic_id, circuit_id, position, label, approver_role) values (cl.id, ci, 1, 'Signature de la direction', 'direction'); end if;
    ci := null;
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'courrier_sortant') on conflict do nothing returning id into ci;
    if ci is not null then insert into approval_steps(clinic_id, circuit_id, position, label, approver_role) values (cl.id, ci, 1, 'Signature de la direction', 'direction'); end if;
    ci := null;
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'communication_externe') on conflict do nothing returning id into ci;
    if ci is not null then insert into approval_steps(clinic_id, circuit_id, position, label, approver_role) values (cl.id, ci, 1, 'Validation de la direction', 'direction'); end if;

    if exists (select 1 from staff_notes where clinic_id = cl.id) then continue; end if;
    select id into dir from profiles where clinic_id = cl.id and role = 'direction' and active order by created_at limit 1;
    select id into adm from profiles where clinic_id = cl.id and role = 'admin' and active order by created_at limit 1;
    select id into med from profiles where clinic_id = cl.id and role = 'medecin' and active order by created_at limit 1;
    select id into inf from profiles where clinic_id = cl.id and role = 'infirmier' and active order by created_at limit 1;
    select id into ped from departments where clinic_id = cl.id and name = 'Pédiatrie';
    -- notes publiées
    insert into staff_notes(clinic_id, number, kind, title, body, status, published_at, author_id, signatory, pinned)
    values (cl.id, 'NS-' || to_char(now(), 'YYYY') || '-001', 'note_service', 'Port obligatoire du badge professionnel',
      E'À compter du 1er décembre, le port du badge professionnel est obligatoire pour tout le personnel, dans tous les services.\n\nLe badge doit être visible et porté au-dessus de la ceinture. Les agents qui n''ont pas encore leur badge le retirent auprès des ressources humaines.\n\nLes chefs de service veillent à l''application de la présente note.',
      'publiee', now() - interval '3 days', dir, 'Le Directeur', true),
      (cl.id, 'INFO-' || to_char(now(), 'YYYY') || '-001', 'information', 'Journée de vaccination gratuite contre la grippe pour le personnel',
      E'Une journée de vaccination contre la grippe est organisée pour le personnel jeudi prochain, de 8 h à 16 h, à la salle de réunion du rez-de-chaussée.\n\nPrésentez-vous avec votre badge.',
      'publiee', now() - interval '1 day', dir, 'La Direction', false);
    perform next_counter(cl.id, 'note_NS' || to_char(now(), 'YYYY')); perform next_counter(cl.id, 'note_INFO' || to_char(now(), 'YYYY'));
    -- réunion de direction à venir et une réunion tenue
    insert into meetings(clinic_id, title, kind, starts_at, ends_at, location, organizer_id, agenda)
    values (cl.id, 'Comité de direction hebdomadaire', 'direction', date_trunc('day', now()) + interval '2 days 9 hours', date_trunc('day', now()) + interval '2 days 10 hours 30 minutes',
      'Salle du conseil', dir, E'1. Activité de la semaine et taux d''occupation\n2. Point sur le magasin central et les achats\n3. Préparation de la visite du ministère\n4. Divers')
    returning id into m;
    insert into meeting_participants(meeting_id, user_id, clinic_id, role, response)
    select m, p, cl.id, case when p = dir then 'president' else 'participant' end, case when p = dir then 'accepte' else 'en_attente' end
    from unnest(array[dir, adm, med]) p where p is not null on conflict do nothing;
    -- conversation de service et message
    if ped is not null then
      insert into chat_threads(clinic_id, kind, title, department_id) values (cl.id, 'service', 'Pédiatrie', ped) on conflict do nothing returning id into t;
      if t is not null then
        perform chat_sync_service(t);
        insert into chat_messages(thread_id, clinic_id, author_id, body)
        select t, cl.id, user_id, 'Bonjour à tous : la réunion de service est avancée à 8 h demain.' from chat_members where thread_id = t limit 1;
      end if;
    end if;
    -- courrier arrivé
    insert into mail_items(clinic_id, direction, mail_date, correspondent, subject, category, channel, external_ref, summary, status, registered_by, urgent)
    values (cl.id, 'entrant', current_date - 2, 'Ministère de la Santé et de l''Action sociale', 'Enquête nationale sur la disponibilité des médicaments traceurs', 'ministere', 'poste',
            'N° 0451/MSAS/DPM', 'Demande de transmission des données de disponibilité des médicaments traceurs du trimestre, avant la fin du mois.', 'enregistre', adm, true),
           (cl.id, 'entrant', current_date - 5, 'Caisse de sécurité sociale', 'Relevé des factures en attente de règlement', 'assurance', 'email', 'CSS/2026/1187',
            'Liste de 14 factures dont le règlement est suspendu faute de pièces justificatives.', 'enregistre', adm, false);
    -- plan de communication externe
    insert into ext_comms(clinic_id, title, channel, target, planned_on, body, status, author_id)
    values (cl.id, 'Campagne de dépistage gratuit du diabète', 'reseaux_sociaux', 'Grand public, quartiers environnants', current_date + 10,
      'Samedi, dépistage gratuit du diabète de 8 h à 13 h à l''hôpital. Venez à jeun. Résultat immédiat et conseils par nos médecins.', 'redaction', adm),
           (cl.id, 'Ouverture du nouveau service de néonatologie', 'communique', 'Presse, partenaires, autorités', current_date + 20,
      'L''hôpital annonce l''ouverture d''un service de néonatologie de 12 berceaux, équipé de couveuses et de photothérapie.', 'redaction', adm);
  end loop;
end $$;

notify pgrst, 'reload schema';
