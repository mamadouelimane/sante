-- Lot 85 : IA de nouvelle génération — scribe d'ambiance et codage, préparation de la consultation par le patient,
-- brouillons de réponse aux messages, assistant de rendez-vous par WhatsApp (français et wolof).

alter table ai_settings add column if not exists allow_scribe boolean not null default false;
alter table ai_settings add column if not exists allow_prep boolean not null default false;
alter table ai_settings add column if not exists allow_reply boolean not null default false;
alter table ai_settings add column if not exists allow_bot boolean not null default false;

alter table ai_calls drop constraint if exists ai_calls_feature_check;
alter table ai_calls add constraint ai_calls_feature_check check (feature in ('dictee', 'radio', 'recherche', 'wolof', 'scribe', 'codage', 'preparation', 'reponse', 'rdv'));
alter table ai_suggestions drop constraint if exists ai_suggestions_kind_check;
alter table ai_suggestions add constraint ai_suggestions_kind_check check (kind in ('codage', 'resume', 'dictee', 'radio', 'recherche', 'wolof', 'scribe', 'preparation', 'reponse'));

create or replace function ai_feature_on(s ai_settings, p_feature text) returns boolean language sql immutable as $$
  select case p_feature when 'dictee' then s.allow_dictation when 'radio' then s.allow_imaging when 'recherche' then s.allow_search when 'wolof' then s.allow_wolof
    when 'scribe' then s.allow_scribe when 'codage' then s.allow_scribe when 'preparation' then s.allow_prep when 'reponse' then s.allow_reply when 'rdv' then s.allow_bot else false end
$$;

create or replace function ai_reserve(p_feature text, p_media text) returns table(provider text, model text)
language plpgsql security definer set search_path = public as $$
declare s ai_settings; v_used int; v_provider text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select * into s from ai_settings where clinic_id = current_clinic_id();
  if s.clinic_id is null or s.provider = 'desactive' then raise exception 'L''intelligence artificielle n''est pas activée pour cet établissement'; end if;
  if not ai_feature_on(s, p_feature) then raise exception 'Cette fonction n''est pas activée par l''administrateur'; end if;
  select count(*) into v_used from ai_calls where clinic_id = s.clinic_id and created_at >= date_trunc('day', now()) and status <> 'refuse';
  if v_used >= s.daily_limit then raise exception 'Plafond quotidien d''appels atteint (%)', s.daily_limit; end if;
  v_provider := case when p_media in ('audio', 'image') then 'gemini' else s.provider end;
  return query select v_provider, case when v_provider = 'gemini' then s.gemini_model else s.deepseek_model end;
end $$;

-- Appels sans session soignant (portail, WhatsApp) : seulement les fonctions tournées vers les patients.
create or replace function ai_reserve_for(p_clinic uuid, p_feature text, p_media text) returns table(provider text, model text)
language plpgsql security definer set search_path = public as $$
declare s ai_settings; v_used int; v_provider text;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into s from ai_settings where clinic_id = p_clinic;
  if s.clinic_id is null or s.provider = 'desactive' then raise exception 'L''intelligence artificielle n''est pas activée pour cet établissement'; end if;
  if p_feature not in ('wolof', 'preparation', 'rdv') or not ai_feature_on(s, p_feature) then raise exception 'Cette fonction n''est pas activée par l''établissement'; end if;
  select count(*) into v_used from ai_calls where clinic_id = s.clinic_id and created_at >= date_trunc('day', now()) and status <> 'refuse';
  if v_used >= s.daily_limit then raise exception 'Plafond quotidien d''appels atteint (%)', s.daily_limit; end if;
  v_provider := case when p_media in ('audio', 'image') then 'gemini' else s.provider end;
  return query select v_provider, case when v_provider = 'gemini' then s.gemini_model else s.deepseek_model end;
end $$;

create or replace function set_ai_extras(p_scribe boolean, p_prep boolean, p_reply boolean, p_bot boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  update ai_settings set allow_scribe = p_scribe, allow_prep = p_prep, allow_reply = p_reply, allow_bot = p_bot, updated_by = auth.uid(), updated_at = now()
   where clinic_id = current_clinic_id();
  if not found then raise exception 'Choisissez d''abord le service d''IA'; end if;
end $$;

-- -------------------------------------------------- préparation de la consultation par le patient
create table if not exists visit_preparations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  appointment_id uuid not null unique references appointments(id) on delete cascade,
  answers jsonb not null,
  topics jsonb,              -- points à aborder proposés par l'IA (liste), relus par le médecin
  topics_source text check (topics_source in ('ia', 'regles')),
  seen_by uuid references profiles(id) on delete set null,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table visit_preparations enable row level security;
drop policy if exists visit_preparations_select on visit_preparations;
create policy visit_preparations_select on visit_preparations for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier'));
revoke all on visit_preparations from anon;
grant select on visit_preparations to authenticated;
grant all on visit_preparations to service_role;

create or replace function mark_prep_seen(p_prep uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  update visit_preparations set seen_by = auth.uid(), seen_at = now() where id = p_prep and clinic_id = current_clinic_id() and seen_at is null;
end $$;

-- -------------------------------------------------- assistant de rendez-vous WhatsApp
alter table clinics add column if not exists whatsapp_phone_id text;
create unique index if not exists clinics_whatsapp_phone on clinics(whatsapp_phone_id) where whatsapp_phone_id is not null;

create table if not exists bot_conversations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  phone text not null,
  patient_id uuid references patients(id) on delete set null,
  lang text not null default 'fr' check (lang in ('fr', 'wo')),
  state text not null default 'accueil',
  context jsonb not null default '{}',
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'simulation')),
  last_at timestamptz not null default now(),
  unique (clinic_id, phone)
);
create table if not exists bot_messages (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  conversation_id uuid not null references bot_conversations(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  body text not null,
  delivered boolean,
  at timestamptz not null default now()
);
create index if not exists bot_messages_conv on bot_messages(conversation_id, at);
do $$ declare t text; begin
  foreach t in array array['bot_conversations', 'bot_messages'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''accueil'', ''direction''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

alter table appointments drop constraint if exists appointments_source_check;
alter table appointments add constraint appointments_source_check check (source in ('accueil', 'portail', 'ussd', 'whatsapp'));
CREATE OR REPLACE FUNCTION public.book_online(p_clinic uuid, p_patient uuid, p_doctor uuid, p_start timestamp with time zone, p_source text, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_min integer; v uuid; n integer;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if p_source not in ('portail', 'ussd', 'whatsapp') then raise exception 'Origine inconnue'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = p_clinic and deceased_at is null) then raise exception 'Patient introuvable'; end if;
  select count(*) into n from appointments where patient_id = p_patient and status = 'prevu' and start_at > now() and source in ('portail', 'ussd', 'whatsapp');
  if n >= 3 then raise exception 'Vous avez déjà 3 rendez-vous à venir'; end if;
  select f.slot_min into v_min from free_slots(p_clinic, p_doctor, p_start::date, 1) f where f.start_at = p_start;
  if v_min is null then raise exception 'Ce créneau n''est plus disponible'; end if;
  perform pg_advisory_xact_lock(hashtext(p_doctor::text || p_start::text));
  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, status, reason, source)
  values (p_clinic, p_patient, p_doctor, p_start, p_start + make_interval(mins => v_min), 'prevu', left(coalesce(nullif(trim(p_reason), ''), 'Rendez-vous pris en ligne'), 200), p_source)
  returning id into v;
  return v;
exception when exclusion_violation then raise exception 'Ce créneau n''est plus disponible';
end $function$;

-- établissement de démonstration : nouvelles fonctions activées comme les précédentes
update ai_settings set allow_scribe = true, allow_prep = true, allow_reply = true, allow_bot = true
 where clinic_id in (select id from clinics where is_demo) and provider <> 'desactive';

revoke all on function ai_feature_on(ai_settings, text), set_ai_extras(boolean, boolean, boolean, boolean), mark_prep_seen(uuid) from public, anon;
grant execute on function ai_feature_on(ai_settings, text), set_ai_extras(boolean, boolean, boolean, boolean), mark_prep_seen(uuid) to authenticated, service_role;
