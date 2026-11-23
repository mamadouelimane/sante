-- Lot 65 : formation continue du personnel.
-- Catalogue de formations (obligatoires par métier, avec durée de validité), sessions planifiées, inscriptions,
-- présence et réussite, attestation vérifiable, et tableau de conformité : qui est à jour, qui doit être recyclé.

create table if not exists training_courses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  title text not null check (length(title) between 3 and 160),
  theme text not null check (theme in ('hygiene', 'urgence', 'securite_patient', 'soins', 'qualite', 'management', 'informatique', 'autre')),
  hours numeric not null check (hours > 0 and hours <= 400),
  mandatory_roles text[] not null default '{}',      -- métiers pour qui elle est obligatoire
  validity_months integer check (validity_months is null or validity_months between 1 and 120),
  provider text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, title)
);

create table if not exists training_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  course_id uuid not null references training_courses(id) on delete cascade,
  starts_at timestamptz not null,
  place text,
  trainer text,
  capacity integer not null default 15 check (capacity between 1 and 200),
  status text not null default 'planifiee' check (status in ('planifiee', 'realisee', 'annulee')),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists training_sessions_date on training_sessions(clinic_id, starts_at);

create table if not exists training_enrollments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  session_id uuid not null references training_sessions(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  status text not null default 'inscrit' check (status in ('inscrit', 'present', 'absent', 'annule')),
  passed boolean,
  completed_on date,
  certificate_code text unique,
  enrolled_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (session_id, profile_id)
);
create index if not exists training_enrollments_profile on training_enrollments(profile_id);

do $$ declare t text; begin
  foreach t in array array['training_courses','training_sessions','training_enrollments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy training_courses_select on training_courses for select using (clinic_id = current_clinic_id());
create policy training_sessions_select on training_sessions for select using (clinic_id = current_clinic_id());
-- chacun voit ses propres inscriptions ; RH, direction, qualité et administrateur voient tout
create policy training_enrollments_select on training_enrollments for select
  using (clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin', 'rh', 'direction', 'qualite')));

create or replace function training_guard() returns void language plpgsql stable as $$
begin
  if not has_role('admin', 'rh', 'qualite') then raise exception 'Réservé aux ressources humaines, à la qualité et à l''administrateur'; end if;
end $$;

create or replace function save_course(p_id uuid, p_title text, p_theme text, p_hours numeric, p_roles text[], p_validity integer, p_provider text, p_active boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; r text;
begin
  perform training_guard();
  foreach r in array coalesce(p_roles, '{}') loop
    if r not in ('admin', 'direction', 'medecin', 'infirmier', 'accueil', 'caisse', 'pharmacie', 'labo', 'imagerie', 'technique', 'comptable', 'rh', 'achats', 'qualite') then
      raise exception 'Métier inconnu : %', r;
    end if;
  end loop;
  if p_id is null then
    insert into training_courses(clinic_id, title, theme, hours, mandatory_roles, validity_months, provider)
    values (current_clinic_id(), trim(p_title), p_theme, p_hours, coalesce(p_roles, '{}'), p_validity, nullif(trim(p_provider), '')) returning id into v;
  else
    update training_courses set title = trim(p_title), theme = p_theme, hours = p_hours, mandatory_roles = coalesce(p_roles, '{}'), validity_months = p_validity,
           provider = nullif(trim(p_provider), ''), active = coalesce(p_active, active)
     where id = p_id and clinic_id = current_clinic_id() returning id into v;
    if v is null then raise exception 'Formation introuvable'; end if;
  end if;
  return v;
exception when unique_violation then raise exception 'Une formation porte déjà ce titre';
end $$;

-- catalogue de base : les formations réglementaires courantes d'un établissement de santé
create or replace function seed_courses() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform training_guard();
  insert into training_courses(clinic_id, title, theme, hours, mandatory_roles, validity_months)
  values
    (current_clinic_id(), 'Hygiène des mains et précautions standard', 'hygiene', 3, '{medecin,infirmier,labo,imagerie,pharmacie,technique}', 12),
    (current_clinic_id(), 'Gestes et soins d''urgence (réanimation cardio-pulmonaire)', 'urgence', 14, '{medecin,infirmier,imagerie,labo}', 24),
    (current_clinic_id(), 'Sécurité incendie et évacuation', 'securite_patient', 3, '{admin,direction,medecin,infirmier,accueil,caisse,pharmacie,labo,imagerie,technique,comptable,rh,achats,qualite}', 12),
    (current_clinic_id(), 'Identitovigilance', 'securite_patient', 2, '{accueil,infirmier,medecin,labo,imagerie,caisse}', 24),
    (current_clinic_id(), 'Sécurité transfusionnelle', 'soins', 4, '{medecin,infirmier,labo}', 24),
    (current_clinic_id(), 'Radioprotection des patients', 'securite_patient', 6, '{imagerie}', 60),
    (current_clinic_id(), 'Confidentialité et protection des données de santé', 'qualite', 2, '{admin,direction,medecin,infirmier,accueil,caisse,pharmacie,labo,imagerie,comptable,rh,qualite}', 36),
    (current_clinic_id(), 'Prévention des infections associées aux soins', 'hygiene', 4, '{infirmier,medecin}', 24)
  on conflict (clinic_id, title) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function plan_session(p_course uuid, p_starts timestamptz, p_place text, p_trainer text, p_capacity integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform training_guard();
  if not exists (select 1 from training_courses where id = p_course and clinic_id = current_clinic_id() and active) then raise exception 'Formation introuvable ou inactive'; end if;
  if p_starts < now() - interval '1 day' then raise exception 'La date de la session est passée'; end if;
  insert into training_sessions(clinic_id, course_id, starts_at, place, trainer, capacity)
  values (current_clinic_id(), p_course, p_starts, nullif(trim(p_place), ''), nullif(trim(p_trainer), ''), coalesce(p_capacity, 15)) returning id into v;
  return v;
end $$;

-- inscription : soi-même, ou un agent par les RH ; places limitées
create or replace function enroll_session(p_session uuid, p_profile uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s training_sessions; v uuid; who uuid := coalesce(p_profile, auth.uid());
begin
  if who <> auth.uid() then perform training_guard(); end if;
  select * into s from training_sessions where id = p_session and clinic_id = current_clinic_id() for update;
  if s.id is null then raise exception 'Session introuvable'; end if;
  if s.status <> 'planifiee' then raise exception 'Session close aux inscriptions'; end if;
  if not exists (select 1 from profiles where id = who and clinic_id = current_clinic_id() and active) then raise exception 'Agent introuvable'; end if;
  if (select count(*) from training_enrollments where session_id = s.id and status <> 'annule') >= s.capacity then raise exception 'Session complète'; end if;
  insert into training_enrollments(clinic_id, session_id, profile_id) values (s.clinic_id, s.id, who)
  on conflict (session_id, profile_id) do update set status = 'inscrit' where training_enrollments.status = 'annule'
  returning id into v;
  if v is null then raise exception 'Déjà inscrit à cette session'; end if;
  return v;
end $$;

create or replace function cancel_enrollment(p_enrollment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e training_enrollments;
begin
  select * into e from training_enrollments where id = p_enrollment and clinic_id = current_clinic_id() for update;
  if e.id is null then raise exception 'Inscription introuvable'; end if;
  if e.profile_id <> auth.uid() then perform training_guard(); end if;
  if e.status <> 'inscrit' then raise exception 'Inscription déjà traitée'; end if;
  update training_enrollments set status = 'annule' where id = e.id;
end $$;

-- clôture : présence et réussite de chaque inscrit ; attestation pour les présents qui ont réussi
create or replace function close_session(p_session uuid, p_present uuid[], p_failed uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare s training_sessions; n integer;
begin
  perform training_guard();
  select * into s from training_sessions where id = p_session and clinic_id = current_clinic_id() for update;
  if s.id is null then raise exception 'Session introuvable'; end if;
  if s.status <> 'planifiee' then raise exception 'Session déjà close'; end if;
  if s.starts_at > now() then raise exception 'La session n''a pas encore eu lieu'; end if;
  update training_enrollments set
         status = case when profile_id = any(coalesce(p_present, '{}')) then 'present' else 'absent' end,
         passed = case when profile_id = any(coalesce(p_present, '{}')) then not (profile_id = any(coalesce(p_failed, '{}'))) end,
         completed_on = case when profile_id = any(coalesce(p_present, '{}')) and not (profile_id = any(coalesce(p_failed, '{}'))) then s.starts_at::date end,
         certificate_code = case when profile_id = any(coalesce(p_present, '{}')) and not (profile_id = any(coalesce(p_failed, '{}')))
                                 then 'FC-' || upper(substr(md5(gen_random_uuid()::text), 1, 10)) end
   where session_id = s.id and status = 'inscrit';
  get diagnostics n = row_count;
  update training_sessions set status = 'realisee' where id = s.id;
  return n;
end $$;

-- conformité : pour chaque agent et chaque formation obligatoire pour son métier, dernière réussite et échéance
create or replace function training_compliance() returns table(profile_id uuid, full_name text, role text, course_id uuid, title text, last_done date, due date, state text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role::text, c.id, c.title, d.last_done,
         case when d.last_done is not null and c.validity_months is not null then (d.last_done + make_interval(months => c.validity_months))::date end,
         case when d.last_done is null then 'jamais'
              when c.validity_months is not null and (d.last_done + make_interval(months => c.validity_months))::date < current_date then 'expiree'
              when c.validity_months is not null and (d.last_done + make_interval(months => c.validity_months))::date < current_date + 60 then 'a_renouveler'
              else 'a_jour' end
    from profiles p
    join training_courses c on c.clinic_id = p.clinic_id and c.active and p.role::text = any(c.mandatory_roles)
    left join lateral (select max(e.completed_on) last_done from training_enrollments e join training_sessions s on s.id = e.session_id
                        where e.profile_id = p.id and s.course_id = c.id and e.passed) d on true
   where p.clinic_id = current_clinic_id() and p.active and has_role('admin', 'rh', 'direction', 'qualite')
   order by p.full_name, c.title
$$;

-- vérification publique d'une attestation (sans compte) : nom, formation, date
create or replace function verify_training_certificate(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('agent', p.full_name, 'formation', c.title, 'heures', c.hours, 'date', e.completed_on, 'etablissement', cl.name,
                            'valable_jusqu_au', case when c.validity_months is not null then (e.completed_on + make_interval(months => c.validity_months))::date end)
    from training_enrollments e join training_sessions s on s.id = e.session_id join training_courses c on c.id = s.course_id
    join profiles p on p.id = e.profile_id join clinics cl on cl.id = e.clinic_id
   where e.certificate_code = upper(trim(p_code)) and e.passed
$$;

revoke all on function training_guard(), save_course(uuid, text, text, numeric, text[], integer, text, boolean), seed_courses(), plan_session(uuid, timestamptz, text, text, integer),
  enroll_session(uuid, uuid), cancel_enrollment(uuid), close_session(uuid, uuid[], uuid[]), training_compliance(), verify_training_certificate(text) from public, anon;
grant execute on function training_guard(), save_course(uuid, text, text, numeric, text[], integer, text, boolean), seed_courses(), plan_session(uuid, timestamptz, text, text, integer),
  enroll_session(uuid, uuid), cancel_enrollment(uuid), close_session(uuid, uuid[], uuid[]), training_compliance() to authenticated, service_role;
grant execute on function verify_training_certificate(text) to anon, authenticated, service_role;
