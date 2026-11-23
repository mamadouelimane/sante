-- Lot 73 : assistant en wolof pour les patients (espace « Ma santé »).
-- Orientation, rendez-vous et démarches ; jamais d'avis médical. Accord du patient demandé une fois ;
-- 20 questions par jour et par patient ; les échanges sont conservés 90 jours pour le contrôle qualité.

alter table patient_portal_accounts add column if not exists ai_consent_at timestamptz;

create table if not exists portal_ai_turns (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  question text not null check (length(question) between 1 and 500),
  answer text not null check (length(answer) <= 2000),
  language text check (language in ('wo', 'fr', 'autre')),
  urgent boolean not null default false,
  service text,
  provider text not null,
  model text not null,
  feedback text check (feedback in ('utile', 'pas_compris')),
  created_at timestamptz not null default now()
);
create index if not exists portal_ai_turns_patient on portal_ai_turns(patient_id, created_at desc);
alter table portal_ai_turns enable row level security;
drop policy if exists portal_ai_turns_select on portal_ai_turns;
create policy portal_ai_turns_select on portal_ai_turns for select using (clinic_id = current_clinic_id() and has_role('admin', 'qualite', 'direction'));
revoke all on portal_ai_turns from anon, authenticated;
grant select on portal_ai_turns to authenticated;
grant all on portal_ai_turns to service_role;

-- Variantes « service » de la réservation et du journal, pour l'espace patient (pas de compte soignant).
create or replace function ai_reserve_for(p_clinic uuid, p_feature text, p_media text) returns table(provider text, model text)
language plpgsql security definer set search_path = public as $$
declare s ai_settings; v_used int; v_provider text;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into s from ai_settings where clinic_id = p_clinic;
  if s.clinic_id is null or s.provider = 'desactive' then raise exception 'L''intelligence artificielle n''est pas activée pour cet établissement'; end if;
  if p_feature <> 'wolof' or not s.allow_wolof then raise exception 'Cette fonction n''est pas activée par l''établissement'; end if;
  select count(*) into v_used from ai_calls where clinic_id = s.clinic_id and created_at >= date_trunc('day', now()) and status <> 'refuse';
  if v_used >= s.daily_limit then raise exception 'Plafond quotidien d''appels atteint (%)', s.daily_limit; end if;
  v_provider := case when p_media in ('audio', 'image') then 'gemini' else s.provider end;
  return query select v_provider, case when v_provider = 'gemini' then s.gemini_model else s.deepseek_model end;
end $$;

create or replace function ai_log_for(p_clinic uuid, p_feature text, p_provider text, p_model text, p_status text, p_latency int, p_kind text, p_bytes int, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  insert into ai_calls(clinic_id, feature, provider, model, status, latency_ms, input_kind, input_bytes, error, user_id)
  values (p_clinic, p_feature, p_provider, p_model, p_status, p_latency, p_kind, p_bytes, left(p_error, 300), null);
end $$;

create or replace function purge_portal_ai_turns() returns int
language sql security definer set search_path = public as $$
  with d as (delete from portal_ai_turns where created_at < now() - interval '90 days' returning 1) select count(*)::int from d;
$$;

revoke all on function ai_reserve_for(uuid, text, text), ai_log_for(uuid, text, text, text, text, int, text, int, text), purge_portal_ai_turns() from public, anon, authenticated;
grant execute on function ai_reserve_for(uuid, text, text), ai_log_for(uuid, text, text, text, text, int, text, int, text), purge_portal_ai_turns() to service_role;
