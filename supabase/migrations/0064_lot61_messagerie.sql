-- Lot 61 : messagerie sécurisée entre le patient (portail) et l'équipe soignante.
-- Le patient écrit depuis son espace ; l'équipe répond depuis /messagerie. Aucun contenu médical
-- ne part par SMS : le patient est seulement prévenu qu'une réponse l'attend dans son espace.

create table if not exists message_threads (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  subject text not null check (length(subject) between 3 and 120),
  category text not null check (category in ('question', 'resultat', 'ordonnance', 'rendez_vous', 'administratif')),
  status text not null default 'ouvert' check (status in ('ouvert', 'clos')),
  assigned_to uuid references profiles(id) on delete set null,
  staff_unread boolean not null default true,
  patient_unread boolean not null default false,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  closed_by uuid references profiles(id) on delete set null,
  closed_at timestamptz
);
create index if not exists message_threads_inbox on message_threads(clinic_id, status, last_message_at desc);
create index if not exists message_threads_patient on message_threads(patient_id, last_message_at desc);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  thread_id uuid not null references message_threads(id) on delete cascade,
  author_kind text not null check (author_kind in ('patient', 'equipe')),
  author_id uuid references profiles(id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  check ((author_kind = 'equipe') = (author_id is not null))
);
create index if not exists messages_thread on messages(thread_id, created_at);

alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check
  check (kind in ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance', 'messagerie'));

do $$ declare t text; begin
  foreach t in array array['message_threads','messages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy message_threads_select on message_threads for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil'));
create policy messages_select on messages for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil'));

-- ---------------------------------------------------------------- côté patient (serveur seulement)
create or replace function portal_message_new(p_patient uuid, p_subject text, p_category text, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare p patients; v uuid;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into p from patients where id = p_patient;
  if p.id is null or not exists (select 1 from patient_portal_accounts where patient_id = p_patient and active) then raise exception 'Accès au portail inactif'; end if;
  if (select count(*) from message_threads where patient_id = p_patient and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Vous avez déjà ouvert 5 conversations aujourd''hui : répondez dans une conversation existante ou appelez l''établissement';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Écrivez votre message'; end if;
  insert into message_threads(clinic_id, patient_id, subject, category) values (p.clinic_id, p.id, trim(p_subject), p_category) returning id into v;
  insert into messages(clinic_id, thread_id, author_kind, body) values (p.clinic_id, v, 'patient', trim(p_body));
  return v;
end $$;

create or replace function portal_message_reply(p_patient uuid, p_thread uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare t message_threads;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into t from message_threads where id = p_thread and patient_id = p_patient for update;
  if t.id is null then raise exception 'Conversation introuvable'; end if;
  if t.status = 'clos' then raise exception 'Cette conversation est close : ouvrez-en une nouvelle'; end if;
  if (select count(*) from messages where thread_id = t.id and author_kind = 'patient' and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de messages en une heure : patientez la réponse de l''équipe';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Écrivez votre message'; end if;
  insert into messages(clinic_id, thread_id, author_kind, body) values (t.clinic_id, t.id, 'patient', trim(p_body));
  update message_threads set staff_unread = true, last_message_at = now() where id = t.id;
  if t.assigned_to is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
    values (t.clinic_id, t.assigned_to, 'info', 'Nouveau message d''un patient', t.subject, '/messagerie/' || t.id, t.patient_id);
  end if;
end $$;

create or replace function portal_message_read(p_patient uuid, p_thread uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  update message_threads set patient_unread = false where id = p_thread and patient_id = p_patient;
end $$;

-- ---------------------------------------------------------------- côté équipe
create or replace function staff_message_reply(p_thread uuid, p_body text, p_close boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t message_threads; p patients; v_phone text;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Droits insuffisants'; end if;
  select * into t from message_threads where id = p_thread and clinic_id = current_clinic_id() for update;
  if t.id is null then raise exception 'Conversation introuvable'; end if;
  if t.status = 'clos' then raise exception 'Conversation close'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Écrivez la réponse'; end if;
  insert into messages(clinic_id, thread_id, author_kind, author_id, body) values (t.clinic_id, t.id, 'equipe', auth.uid(), trim(p_body));
  update message_threads set patient_unread = true, staff_unread = false, last_message_at = now(), assigned_to = coalesce(assigned_to, auth.uid()),
         status = case when p_close then 'clos' else status end, closed_by = case when p_close then auth.uid() end, closed_at = case when p_close then now() end
   where id = t.id;
  -- SMS d'avis, sans aucun contenu médical
  select * into p from patients where id = t.patient_id;
  v_phone := normalize_phone_sn(p.phone);
  if v_phone is not null and v_phone ~ '^\+[0-9]{8,15}$' then
    insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, created_by)
    values (t.clinic_id, p.id, 'messagerie', 'sms', v_phone,
            (select name from clinics where id = t.clinic_id) || ' : une réponse de l''équipe vous attend dans votre espace patient.', auth.uid());
  end if;
end $$;

create or replace function staff_message_action(p_thread uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Droits insuffisants'; end if;
  if p_action = 'prendre' then
    update message_threads set assigned_to = auth.uid() where id = p_thread and clinic_id = current_clinic_id();
  elsif p_action = 'lu' then
    update message_threads set staff_unread = false where id = p_thread and clinic_id = current_clinic_id();
  elsif p_action = 'clore' then
    update message_threads set status = 'clos', closed_by = auth.uid(), closed_at = now() where id = p_thread and clinic_id = current_clinic_id() and status = 'ouvert';
  elsif p_action = 'rouvrir' then
    update message_threads set status = 'ouvert', closed_by = null, closed_at = null where id = p_thread and clinic_id = current_clinic_id() and status = 'clos';
  else raise exception 'Action inconnue';
  end if;
  if not found then raise exception 'Conversation introuvable ou déjà dans cet état'; end if;
end $$;

revoke all on function portal_message_new(uuid, text, text, text), portal_message_reply(uuid, uuid, text), portal_message_read(uuid, uuid),
  staff_message_reply(uuid, text, boolean), staff_message_action(uuid, text) from public, anon;
revoke all on function portal_message_new(uuid, text, text, text), portal_message_reply(uuid, uuid, text), portal_message_read(uuid, uuid) from authenticated;
grant execute on function portal_message_new(uuid, text, text, text), portal_message_reply(uuid, uuid, text), portal_message_read(uuid, uuid) to service_role;
grant execute on function staff_message_reply(uuid, text, boolean), staff_message_action(uuid, text) to authenticated, service_role;
