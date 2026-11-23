-- Lot 70 : passerelle d'intelligence artificielle (Gemini, DeepSeek) et dictée vocale.
-- Principes : désactivée par défaut ; activée fonction par fonction par l'administrateur, après acceptation explicite
-- du transfert de données vers un prestataire extérieur ; données pseudonymisées (ni nom, ni NIN, ni téléphone) ;
-- chaque appel est journalisé sans son contenu ; plafond quotidien par établissement ; le soignant valide toujours.

create table if not exists ai_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  provider text not null default 'desactive' check (provider in ('desactive', 'gemini', 'deepseek')),   -- texte
  gemini_model text not null default 'gemini-3.8-flash' check (gemini_model ~ '^[a-z0-9.-]{3,60}$'),
  deepseek_model text not null default 'deepseek-flash' check (deepseek_model ~ '^[a-z0-9.-]{3,60}$'),
  allow_dictation boolean not null default false,
  allow_imaging boolean not null default false,
  allow_search boolean not null default false,
  allow_wolof boolean not null default false,
  daily_limit int not null default 300 check (daily_limit between 0 and 20000),
  accepted_by uuid references profiles(id) on delete set null,
  accepted_at timestamptz,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists ai_calls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  feature text not null check (feature in ('dictee', 'radio', 'recherche', 'wolof')),
  provider text not null check (provider in ('gemini', 'deepseek')),
  model text not null,
  status text not null check (status in ('ok', 'erreur', 'refuse')),
  latency_ms int,
  input_kind text check (input_kind in ('audio', 'image', 'texte')),
  input_bytes int,
  error text,
  user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ai_calls_clinic_day on ai_calls(clinic_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array['ai_settings', 'ai_calls'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy ai_settings_select on ai_settings for select using (clinic_id = current_clinic_id());
create policy ai_calls_select on ai_calls for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'qualite'));

create or replace function set_ai_settings(p_provider text, p_gemini_model text, p_deepseek_model text, p_dictation boolean, p_imaging boolean,
  p_search boolean, p_wolof boolean, p_limit int, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_accepted timestamptz;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select accepted_at into v_accepted from ai_settings where clinic_id = current_clinic_id();
  if p_provider <> 'desactive' and v_accepted is null and not coalesce(p_accept, false) then
    raise exception 'Acceptez d''abord les conditions de transfert des données vers le prestataire';
  end if;
  insert into ai_settings(clinic_id, provider, gemini_model, deepseek_model, allow_dictation, allow_imaging, allow_search, allow_wolof, daily_limit,
                          accepted_by, accepted_at, updated_by, updated_at)
  values (current_clinic_id(), p_provider, coalesce(nullif(trim(p_gemini_model), ''), 'gemini-3.8-flash'), coalesce(nullif(trim(p_deepseek_model), ''), 'deepseek-flash'),
          p_dictation, p_imaging, p_search, p_wolof, coalesce(p_limit, 300),
          case when p_accept then auth.uid() end, case when p_accept then now() end, auth.uid(), now())
  on conflict (clinic_id) do update set provider = excluded.provider, gemini_model = excluded.gemini_model, deepseek_model = excluded.deepseek_model,
    allow_dictation = excluded.allow_dictation, allow_imaging = excluded.allow_imaging, allow_search = excluded.allow_search, allow_wolof = excluded.allow_wolof,
    daily_limit = excluded.daily_limit, updated_by = auth.uid(), updated_at = now(),
    accepted_by = coalesce(ai_settings.accepted_by, excluded.accepted_by), accepted_at = coalesce(ai_settings.accepted_at, excluded.accepted_at);
end $$;

-- Réserve un appel : vérifie l'activation de la fonction et le plafond du jour. Renvoie le prestataire à utiliser.
-- p_media : 'audio' ou 'image' imposent Gemini (DeepSeek ne traite que le texte ici).
create or replace function ai_reserve(p_feature text, p_media text) returns table(provider text, model text)
language plpgsql security definer set search_path = public as $$
declare s ai_settings; v_used int; v_provider text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select * into s from ai_settings where clinic_id = current_clinic_id();
  if s.clinic_id is null or s.provider = 'desactive' then raise exception 'L''intelligence artificielle n''est pas activée pour cet établissement'; end if;
  if (p_feature = 'dictee' and not s.allow_dictation) or (p_feature = 'radio' and not s.allow_imaging)
     or (p_feature = 'recherche' and not s.allow_search) or (p_feature = 'wolof' and not s.allow_wolof) then
    raise exception 'Cette fonction n''est pas activée par l''administrateur';
  end if;
  select count(*) into v_used from ai_calls where clinic_id = s.clinic_id and created_at >= date_trunc('day', now()) and status <> 'refuse';
  if v_used >= s.daily_limit then raise exception 'Plafond quotidien d''appels atteint (%)', s.daily_limit; end if;
  v_provider := case when p_media in ('audio', 'image') then 'gemini' else s.provider end;
  return query select v_provider, case when v_provider = 'gemini' then s.gemini_model else s.deepseek_model end;
end $$;

create or replace function ai_log_call(p_feature text, p_provider text, p_model text, p_status text, p_latency int, p_kind text, p_bytes int, p_error text) returns void
language sql security definer set search_path = public as $$
  insert into ai_calls(clinic_id, feature, provider, model, status, latency_ms, input_kind, input_bytes, error, user_id)
  select current_clinic_id(), p_feature, p_provider, p_model, p_status, p_latency, p_kind, p_bytes, left(p_error, 300), auth.uid()
   where auth.uid() is not null;
$$;

alter table ai_suggestions drop constraint if exists ai_suggestions_kind_check;
alter table ai_suggestions add constraint ai_suggestions_kind_check check (kind in ('codage', 'resume', 'dictee', 'radio', 'recherche', 'wolof'));

revoke all on function set_ai_settings(text, text, text, boolean, boolean, boolean, boolean, int, boolean), ai_reserve(text, text),
  ai_log_call(text, text, text, text, int, text, int, text) from public, anon;
grant execute on function set_ai_settings(text, text, text, boolean, boolean, boolean, boolean, int, boolean), ai_reserve(text, text),
  ai_log_call(text, text, text, text, int, text, int, text) to authenticated, service_role;
