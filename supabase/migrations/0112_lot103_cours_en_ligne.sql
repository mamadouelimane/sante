-- Gravity Santé — lot 103 : cours en ligne et communication des formations.
-- Complète la formation continue (lot 65) : une formation peut être suivie en salle, en ligne ou les deux.
-- Cours en ligne : leçons (texte, vidéo, document, enregistrement d'une réunion de formation, lien), quiz
-- de validation avec seuil de réussite, attestation vérifiable ; la réussite compte pour la conformité des
-- formations obligatoires. Annonce des formations aux métiers concernés, rappels sur Ma journée,
-- évaluation par les participants. Idempotent.

alter table training_courses add column if not exists description text;
alter table training_courses add column if not exists mode text not null default 'presentiel';
alter table training_courses drop constraint if exists training_courses_mode_check;
alter table training_courses add constraint training_courses_mode_check check (mode in ('presentiel', 'en_ligne', 'mixte'));
alter table training_courses add column if not exists pass_score integer not null default 80;
alter table training_courses drop constraint if exists training_courses_pass_score_check;
alter table training_courses add constraint training_courses_pass_score_check check (pass_score between 50 and 100);
alter table training_courses add column if not exists online_open boolean not null default false;

create table if not exists course_lessons (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  course_id uuid not null references training_courses(id) on delete cascade,
  position integer not null,
  title text not null check (length(trim(title)) >= 2),
  kind text not null check (kind in ('texte', 'video', 'document', 'enregistrement', 'lien')),
  body text,
  url text check (url is null or url ~ '^https?://'),
  recording_id uuid references meeting_recordings(id) on delete set null,
  file_name text,
  file_mime text,
  file_size integer,
  file_content bytea,
  minutes integer check (minutes is null or minutes between 1 and 600),
  created_at timestamptz not null default now()
);
create index if not exists course_lessons_course on course_lessons(course_id, position);
create table if not exists course_questions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  course_id uuid not null references training_courses(id) on delete cascade,
  position integer not null,
  question text not null check (length(trim(question)) >= 5),
  options text[] not null check (cardinality(options) between 2 and 6),
  correct smallint not null,
  explanation text,
  check (correct >= 0 and correct < cardinality(options))
);
create table if not exists course_lesson_views (
  lesson_id uuid not null references course_lessons(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (lesson_id, profile_id)
);
create table if not exists course_attempts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  course_id uuid not null references training_courses(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  answers smallint[] not null default '{}',
  score integer,
  passed boolean not null,
  certificate_code text unique,
  created_at timestamptz not null default now()
);
create index if not exists course_attempts_profile on course_attempts(profile_id, course_id);
create table if not exists training_evaluations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  course_id uuid not null references training_courses(id) on delete cascade,
  session_id uuid references training_sessions(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  usefulness integer not null check (usefulness between 1 and 5),
  comment text,
  created_at timestamptz not null default now()
);
create unique index if not exists training_evaluations_once on training_evaluations(course_id, profile_id, coalesce(session_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- RLS : leçons visibles du personnel si le cours en ligne est ouvert ; les réponses justes du quiz ne sont
-- jamais lisibles directement (colonnes non accordées), seulement via les fonctions.
alter table course_lessons enable row level security;
alter table course_questions enable row level security;
alter table course_lesson_views enable row level security;
alter table course_attempts enable row level security;
alter table training_evaluations enable row level security;
create or replace function training_manager() returns boolean
language sql stable security definer set search_path = public as $$ select has_role('admin', 'rh', 'qualite') $$;
drop policy if exists course_lessons_read on course_lessons;
create policy course_lessons_read on course_lessons for select using (clinic_id = current_clinic_id() and (training_manager()
  or exists (select 1 from training_courses c where c.id = course_id and c.active and c.online_open)));
drop policy if exists course_lessons_write on course_lessons;
create policy course_lessons_write on course_lessons for all using (clinic_id = current_clinic_id() and training_manager())
  with check (clinic_id = current_clinic_id() and training_manager());
drop policy if exists course_questions_read on course_questions;
create policy course_questions_read on course_questions for select using (clinic_id = current_clinic_id() and (training_manager()
  or exists (select 1 from training_courses c where c.id = course_id and c.active and c.online_open)));
drop policy if exists course_lesson_views_read on course_lesson_views;
create policy course_lesson_views_read on course_lesson_views for select using (clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin', 'rh', 'qualite', 'direction')));
drop policy if exists course_attempts_read on course_attempts;
create policy course_attempts_read on course_attempts for select using (clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin', 'rh', 'qualite', 'direction')));
drop policy if exists training_evaluations_read on training_evaluations;
create policy training_evaluations_read on training_evaluations for select using (clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin', 'rh', 'qualite', 'direction')));

grant select (id, clinic_id, course_id, position, title, kind, body, url, recording_id, file_name, file_mime, file_size, minutes, created_at) on course_lessons to authenticated;
grant insert, update, delete on course_lessons to authenticated;
grant select (id, clinic_id, course_id, position, question, options) on course_questions to authenticated;
grant select on course_lesson_views, course_attempts, training_evaluations to authenticated;
grant all on course_lessons, course_questions, course_lesson_views, course_attempts, training_evaluations to service_role;

-- ================================================================ fonctions
-- tous les métiers (y compris ceux ajoutés depuis le lot 65)
create or replace function save_course(p_id uuid, p_title text, p_theme text, p_hours numeric, p_roles text[], p_validity integer, p_provider text, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; r text;
begin
  perform training_guard();
  foreach r in array coalesce(p_roles, '{}') loop
    if not exists (select 1 from unnest(enum_range(null::staff_role)) x where x::text = r) then raise exception 'Métier inconnu : %', r; end if;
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

create or replace function course_set_online(p_course uuid, p_mode text, p_description text, p_pass integer, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c training_courses;
begin
  perform training_guard();
  select * into c from training_courses where id = p_course and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Formation introuvable'; end if;
  if coalesce(p_open, false) and p_mode = 'presentiel' then raise exception 'Choisissez un mode en ligne ou mixte pour ouvrir le cours en ligne'; end if;
  if coalesce(p_open, false) and not exists (select 1 from course_lessons where course_id = c.id) then raise exception 'Ajoutez au moins une leçon avant d''ouvrir le cours'; end if;
  update training_courses set mode = coalesce(p_mode, mode), description = nullif(trim(p_description), ''), pass_score = coalesce(p_pass, pass_score), online_open = coalesce(p_open, false)
  where id = c.id;
  -- première ouverture : les métiers concernés sont prévenus
  if coalesce(p_open, false) and not c.online_open then perform training_announce(c.id, null, null); end if;
end $$;

create or replace function course_question_save(p_id uuid, p_course uuid, p_question text, p_options text[], p_correct integer, p_explanation text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; opts text[];
begin
  perform training_guard();
  select array_agg(trim(o)) into opts from unnest(p_options) o where trim(o) <> '';
  if cardinality(coalesce(opts, '{}')) < 2 then raise exception 'Proposez au moins deux réponses'; end if;
  if p_correct is null or p_correct < 0 or p_correct >= cardinality(opts) then raise exception 'Indiquez la bonne réponse'; end if;
  if p_id is null then
    if not exists (select 1 from training_courses where id = p_course and clinic_id = current_clinic_id()) then raise exception 'Formation introuvable'; end if;
    insert into course_questions(clinic_id, course_id, position, question, options, correct, explanation)
    values (current_clinic_id(), p_course, coalesce((select max(position) from course_questions where course_id = p_course), 0) + 1, trim(p_question), opts, p_correct, nullif(trim(p_explanation), ''))
    returning id into v;
  else
    update course_questions set question = trim(p_question), options = opts, correct = p_correct, explanation = nullif(trim(p_explanation), '')
    where id = p_id and clinic_id = current_clinic_id() returning id into v;
  end if;
  return v;
end $$;

create or replace function course_question_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform training_guard();
  delete from course_questions where id = p_id and clinic_id = current_clinic_id();
end $$;

-- questions avec la bonne réponse : pour les gestionnaires
create or replace function course_questions_full(p_course uuid) returns table(id uuid, q_position integer, question text, options text[], correct smallint, explanation text)
language sql stable security definer set search_path = public as $$
  select q.id, q.position, q.question, q.options, q.correct, q.explanation from course_questions q
  where q.course_id = p_course and q.clinic_id = current_clinic_id() and training_manager() order by q.position
$$;

create or replace function course_view_lesson(p_lesson uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l course_lessons;
begin
  select * into l from course_lessons where id = p_lesson and clinic_id = current_clinic_id();
  if l.id is null then raise exception 'Leçon introuvable'; end if;
  insert into course_lesson_views(lesson_id, profile_id, clinic_id) values (l.id, auth.uid(), l.clinic_id) on conflict do nothing;
end $$;

-- validation : toutes les leçons vues, puis quiz (s'il y en a un) ; attestation si réussite
create or replace function course_submit(p_course uuid, p_answers integer[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c training_courses; nq integer; good integer := 0; q record; sc integer; ok boolean; code text; a uuid;
begin
  select * into c from training_courses where id = p_course and clinic_id = current_clinic_id();
  if c.id is null or not c.online_open or not c.active then raise exception 'Cours en ligne fermé'; end if;
  if exists (select 1 from course_lessons l where l.course_id = c.id and not exists (select 1 from course_lesson_views v where v.lesson_id = l.id and v.profile_id = auth.uid())) then
    raise exception 'Consultez toutes les leçons avant la validation'; end if;
  if (select count(*) from course_attempts where course_id = c.id and profile_id = auth.uid() and created_at > now() - interval '1 hour' and not passed) >= 3 then
    raise exception 'Trois essais en une heure : relisez les leçons et réessayez plus tard'; end if;
  select count(*) into nq from course_questions where course_id = c.id;
  if nq > 0 then
    if cardinality(coalesce(p_answers, '{}')) <> nq then raise exception 'Répondez à toutes les questions'; end if;
    for q in select correct, row_number() over (order by position) rn from course_questions where course_id = c.id loop
      if p_answers[q.rn] = q.correct then good := good + 1; end if;
    end loop;
    sc := round(100.0 * good / nq);
  end if;
  ok := sc is null or sc >= c.pass_score;
  if ok then code := 'FL-' || upper(substr(md5(gen_random_uuid()::text), 1, 10)); end if;
  insert into course_attempts(clinic_id, course_id, profile_id, answers, score, passed, certificate_code)
  values (c.clinic_id, c.id, auth.uid(), coalesce(p_answers::smallint[], '{}'), sc, ok, code) returning id into a;
  return jsonb_build_object('attempt', a, 'score', sc, 'passed', ok, 'good', good, 'total', nq, 'pass_score', c.pass_score);
end $$;

-- correction d'un essai (après soumission) : bonne réponse et explication pour chaque question
create or replace function course_attempt_review(p_attempt uuid) returns table(q_position integer, question text, options text[], answer smallint, correct smallint, explanation text)
language sql stable security definer set search_path = public as $$
  select q.position, q.question, q.options, a.answers[row_number() over (order by q.position)], q.correct, q.explanation
  from course_attempts a join course_questions q on q.course_id = a.course_id
  where a.id = p_attempt and a.clinic_id = current_clinic_id() and (a.profile_id = auth.uid() or training_manager())
  order by q.position
$$;

create or replace function training_evaluate(p_course uuid, p_session uuid, p_rating integer, p_useful integer, p_comment text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_session is not null and not exists (select 1 from training_enrollments where session_id = p_session and profile_id = auth.uid() and status = 'present') then
    raise exception 'Seuls les participants présents évaluent la session'; end if;
  if p_session is null and not exists (select 1 from course_attempts where course_id = p_course and profile_id = auth.uid() and passed) then
    raise exception 'Terminez le cours avant de l''évaluer'; end if;
  insert into training_evaluations(clinic_id, course_id, session_id, profile_id, rating, usefulness, comment)
  values (current_clinic_id(), p_course, p_session, auth.uid(), p_rating, p_useful, nullif(trim(p_comment), ''));
exception when unique_violation then raise exception 'Vous avez déjà donné votre avis';
end $$;

-- annonce d'une formation (cours en ligne ou session) aux métiers concernés, ou à tout le personnel
create or replace function training_announce(p_course uuid, p_session uuid, p_message text) returns integer
language plpgsql security definer set search_path = public as $$
declare c training_courses; s training_sessions; n integer;
begin
  perform training_guard();
  if p_session is not null then
    select * into s from training_sessions where id = p_session and clinic_id = current_clinic_id();
    if s.id is null then raise exception 'Session introuvable'; end if;
  end if;
  select * into c from training_courses where id = coalesce(p_course, s.course_id) and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Formation introuvable'; end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select c.clinic_id, p.id, 'info',
         case when s.id is not null then 'Formation : ' || c.title || ' le ' || to_char(s.starts_at at time zone 'UTC', 'DD/MM à HH24:MI') else 'Cours en ligne : ' || c.title end,
         coalesce(nullif(trim(p_message), ''), case when cardinality(c.mandatory_roles) > 0 and p.role::text = any(c.mandatory_roles) then 'Formation obligatoire pour votre métier.' else 'Ouverte à tout le personnel.' end),
         case when s.id is not null then '/formation-continue?vue=sessions' else '/formation-continue/cours/' || c.id end
  from profiles p
  where p.clinic_id = c.clinic_id and p.active and p.id is distinct from auth.uid()
    and (cardinality(c.mandatory_roles) = 0 or p.role::text = any(c.mandatory_roles));
  get diagnostics n = row_count;
  return n;
end $$;

-- conformité : réussite en salle ou en ligne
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
    left join lateral (select greatest(
        (select max(e.completed_on) from training_enrollments e join training_sessions s on s.id = e.session_id where e.profile_id = p.id and s.course_id = c.id and e.passed),
        (select max(a.created_at)::date from course_attempts a where a.profile_id = p.id and a.course_id = c.id and a.passed)) last_done) d on true
   where p.clinic_id = current_clinic_id() and p.active and has_role('admin', 'rh', 'direction', 'qualite')
   order by p.full_name, c.title
$$;

-- mes formations obligatoires à faire (non suivies, expirées ou à renouveler)
create or replace function my_training_due() returns table(course_id uuid, title text, state text, online boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.title,
         case when d.last_done is null then 'jamais'
              when c.validity_months is not null and (d.last_done + make_interval(months => c.validity_months))::date < current_date then 'expiree'
              else 'a_renouveler' end,
         c.online_open
  from profiles p
  join training_courses c on c.clinic_id = p.clinic_id and c.active and p.role::text = any(c.mandatory_roles)
  left join lateral (select greatest(
      (select max(e.completed_on) from training_enrollments e join training_sessions s on s.id = e.session_id where e.profile_id = p.id and s.course_id = c.id and e.passed),
      (select max(a.created_at)::date from course_attempts a where a.profile_id = p.id and a.course_id = c.id and a.passed)) last_done) d on true
  where p.id = auth.uid()
    and (d.last_done is null or (c.validity_months is not null and (d.last_done + make_interval(months => c.validity_months))::date < current_date + 60))
  order by c.title
$$;

create or replace function verify_training_certificate(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
   (select jsonb_build_object('agent', p.full_name, 'formation', c.title, 'heures', c.hours, 'date', e.completed_on, 'etablissement', cl.name,
                              'valable_jusqu_au', case when c.validity_months is not null then (e.completed_on + make_interval(months => c.validity_months))::date end)
      from training_enrollments e join training_sessions s on s.id = e.session_id join training_courses c on c.id = s.course_id
      join profiles p on p.id = e.profile_id join clinics cl on cl.id = e.clinic_id
     where e.certificate_code = upper(trim(p_code)) and e.passed),
   (select jsonb_build_object('agent', p.full_name, 'formation', c.title || ' (en ligne)', 'heures', c.hours, 'date', a.created_at::date, 'etablissement', cl.name,
                              'valable_jusqu_au', case when c.validity_months is not null then (a.created_at::date + make_interval(months => c.validity_months))::date end)
      from course_attempts a join training_courses c on c.id = a.course_id join profiles p on p.id = a.profile_id join clinics cl on cl.id = a.clinic_id
     where a.certificate_code = upper(trim(p_code)) and a.passed))
$$;

do $$ declare f text; begin
  foreach f in array array['training_manager()', 'course_set_online(uuid, text, text, integer, boolean)', 'course_question_save(uuid, uuid, text, text[], integer, text)', 'course_question_delete(uuid)',
      'course_questions_full(uuid)', 'course_view_lesson(uuid)', 'course_submit(uuid, integer[])', 'course_attempt_review(uuid)', 'training_evaluate(uuid, uuid, integer, integer, text)',
      'training_announce(uuid, uuid, text)', 'training_compliance()', 'my_training_due()', 'save_course(uuid, text, text, numeric, text[], integer, text, boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
grant execute on function verify_training_certificate(text) to anon, authenticated, service_role;

-- ================================================================ démonstration : un cours en ligne prêt à suivre
do $$
declare cl record; c uuid;
begin
  for cl in select id from clinics where is_demo loop
    select id into c from training_courses where clinic_id = cl.id and title = 'Hygiène des mains et précautions standard';
    if c is null then
      insert into training_courses(clinic_id, title, theme, hours, mandatory_roles, validity_months)
      values (cl.id, 'Hygiène des mains et précautions standard', 'hygiene', 3, '{medecin,infirmier,labo,imagerie,pharmacie,technique}', 12) returning id into c;
    end if;
    if exists (select 1 from course_lessons where course_id = c) then continue; end if;
    update training_courses set mode = 'mixte', online_open = true, pass_score = 80,
      description = 'Les 5 indications de l''hygiène des mains, la friction hydroalcoolique et les précautions standard. Environ 30 minutes, avec un quiz de validation.' where id = c;
    insert into course_lessons(clinic_id, course_id, position, title, kind, body, minutes) values
      (cl.id, c, 1, 'Pourquoi l''hygiène des mains', 'texte', E'## L''enjeu\nLes mains des soignants sont le premier vecteur des infections associées aux soins.\n\nUne friction hydroalcoolique bien faite réduit fortement la transmission des micro-organismes.\n\n## Les prérequis\n- Ongles courts, sans vernis ni faux ongles\n- Pas de bijoux aux mains et aux poignets\n- Avant-bras dégagés', 8),
      (cl.id, c, 2, 'Les 5 indications', 'texte', E'1. Avant de toucher un patient\n2. Avant un geste aseptique\n3. Après un risque d''exposition à un liquide biologique\n4. Après avoir touché un patient\n5. Après avoir touché l''environnement du patient', 7),
      (cl.id, c, 3, 'La friction hydroalcoolique', 'texte', E'## Technique\n- Remplir le creux de la main de solution\n- Frictionner paumes, dos des mains, entre les doigts, pouces, ongles et poignets\n- **20 à 30 secondes**, jusqu''à séchage complet\n\nLe lavage au savon reste indiqué si les mains sont visiblement souillées.', 10);
    insert into course_questions(clinic_id, course_id, position, question, options, correct, explanation) values
      (cl.id, c, 1, 'Combien de temps dure une friction hydroalcoolique ?', '{"5 secondes","20 à 30 secondes","2 minutes"}', 1, 'Il faut 20 à 30 secondes, jusqu''à séchage complet des mains.'),
      (cl.id, c, 2, 'Quand faut-il se laver les mains au savon plutôt qu''avec la solution hydroalcoolique ?', '{"Toujours","Quand les mains sont visiblement souillées","Jamais"}', 1, 'Le savon est réservé aux mains visiblement souillées ; sinon la friction est plus efficace.'),
      (cl.id, c, 3, 'Laquelle de ces situations est une des 5 indications ?', '{"Avant de toucher un patient","Avant de lire un dossier","Après avoir répondu au téléphone"}', 0, 'Avant de toucher un patient est l''indication n° 1.'),
      (cl.id, c, 4, 'Le port d''une alliance pendant les soins est :', '{"Recommandé","Toléré sans conséquence","À éviter : les bijoux gênent l''hygiène des mains"}', 2, 'Les bijoux empêchent une friction efficace.'),
      (cl.id, c, 5, 'Les gants dispensent-ils de l''hygiène des mains ?', '{"Oui","Non, une friction est nécessaire avant et après le port de gants"}', 1, 'Les gants ne remplacent pas l''hygiène des mains.');
  end loop;
end $$;

notify pgrst, 'reload schema';
