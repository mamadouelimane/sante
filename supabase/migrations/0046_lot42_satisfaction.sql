-- Lot 42 : satisfaction des patients — SMS après la consultation avec un lien vers un court
-- questionnaire (note de 1 à 5, recommandation, commentaire). Réponse anonyme pour l'équipe
-- soignante ; seuls la qualité, la direction et l'administration voient les commentaires.

alter table messaging_settings add column if not exists satisfaction_enabled boolean not null default false;
alter table messaging_settings add column if not exists satisfaction_template text not null
  default 'Merci de votre visite à {etablissement}. Votre avis nous aide à mieux vous soigner (1 minute) : {lien}'
  check (length(satisfaction_template) between 20 and 300);

alter table outbound_messages add column if not exists visit_id uuid references opd_visits(id) on delete cascade;
create unique index if not exists outbound_messages_visit_once on outbound_messages(visit_id, kind) where visit_id is not null;
do $$ begin
  alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
  alter table outbound_messages add constraint outbound_messages_kind_check check (kind in ('rappel_rdv', 'test', 'satisfaction'));
end $$;

create table if not exists satisfaction_surveys (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid not null unique references opd_visits(id) on delete cascade,
  doctor_id uuid references profiles(id) on delete set null,
  department_id uuid,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  answered_at timestamptz,
  score integer check (score between 1 and 5),
  waiting integer check (waiting between 1 and 5),
  welcome integer check (welcome between 1 and 5),
  recommend boolean,
  comment text check (length(comment) <= 1000)
);
create index if not exists satisfaction_surveys_clinic on satisfaction_surveys(clinic_id, created_at desc);
alter table satisfaction_surveys enable row level security;
drop policy if exists satisfaction_surveys_select on satisfaction_surveys;
create policy satisfaction_surveys_select on satisfaction_surveys for select using (clinic_id = current_clinic_id() and has_role('admin', 'qualite', 'direction'));
grant select on satisfaction_surveys to authenticated;
revoke all on satisfaction_surveys from anon;
grant all on satisfaction_surveys to service_role;

-- prépare les questionnaires des consultations terminées depuis moins de 2 jours (une fois par visite)
create or replace function queue_satisfaction(p_clinic uuid, p_base text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; r record; v_token text;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé à la tâche planifiée'; end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin', 'accueil', 'qualite')) then raise exception 'Droits insuffisants'; end if;
  if p_base !~ '^https?://[^ ]+$' then raise exception 'Adresse du site invalide'; end if;
  for r in
    select v.id, v.clinic_id, v.patient_id, v.doctor_id, v.department_id, s.channel, s.satisfaction_template, c.name, normalize_phone_sn(p.phone) phone
    from opd_visits v
    join messaging_settings s on s.clinic_id = v.clinic_id and s.mode <> 'desactive' and s.satisfaction_enabled
    join patients p on p.id = v.patient_id
    join clinics c on c.id = v.clinic_id
    where (p_clinic is null or v.clinic_id = p_clinic) and v.status = 'terminee' and v.visit_date >= current_date - 2
      and not p.reminders_opt_out and p.deceased_at is null and normalize_phone_sn(p.phone) is not null and not p.confidential
      and not exists (select 1 from satisfaction_surveys x where x.visit_id = v.id)
  loop
    insert into satisfaction_surveys(clinic_id, patient_id, visit_id, doctor_id, department_id)
      values (r.clinic_id, r.patient_id, r.id, r.doctor_id, r.department_id) returning token into v_token;
    insert into outbound_messages(clinic_id, patient_id, visit_id, kind, channel, to_phone, body, created_by)
      values (r.clinic_id, r.patient_id, r.id, 'satisfaction', r.channel, r.phone,
              left(replace(replace(r.satisfaction_template, '{etablissement}', r.name), '{lien}', rtrim(p_base, '/') || '/avis/' || v_token), 640), auth.uid());
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function queue_satisfaction(uuid, text) from public, anon;
grant execute on function queue_satisfaction(uuid, text) to authenticated, service_role;

-- page publique : informations minimales du questionnaire (nom de l'établissement seulement)
create or replace function survey_info(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('etablissement', c.name, 'date', v.visit_date, 'repondu', s.answered_at is not null, 'expire', s.expires_at < now())
  from satisfaction_surveys s join clinics c on c.id = s.clinic_id join opd_visits v on v.id = s.visit_id
  where s.token = p_token;
$$;
revoke execute on function survey_info(text) from public;
grant execute on function survey_info(text) to anon, authenticated;

create or replace function answer_survey(p_token text, p_score integer, p_waiting integer, p_welcome integer, p_recommend boolean, p_comment text)
returns void language plpgsql security definer set search_path = public as $$
declare s satisfaction_surveys;
begin
  select * into s from satisfaction_surveys where token = p_token for update;
  if s.id is null then raise exception 'Questionnaire introuvable'; end if;
  if s.answered_at is not null then raise exception 'Vous avez déjà répondu : merci !'; end if;
  if s.expires_at < now() then raise exception 'Ce questionnaire a expiré'; end if;
  if p_score is null or p_score not between 1 and 5 then raise exception 'Donnez une note de 1 à 5'; end if;
  update satisfaction_surveys set answered_at = now(), score = p_score, waiting = p_waiting, welcome = p_welcome, recommend = p_recommend,
    comment = nullif(left(trim(p_comment), 1000), '') where id = s.id;
end $$;
revoke execute on function answer_survey(text, integer, integer, integer, boolean, text) from public;
grant execute on function answer_survey(text, integer, integer, integer, boolean, text) to anon, authenticated;

create or replace function satisfaction_stats(p_days integer default 90)
returns jsonb language sql stable security invoker set search_path = public as $$
  with s as (select * from satisfaction_surveys where clinic_id = current_clinic_id() and created_at >= now() - make_interval(days => p_days)),
  a as (select * from s where answered_at is not null)
  select jsonb_build_object(
    'envoyes', (select count(*) from s), 'reponses', (select count(*) from a),
    'note', (select round(avg(score), 2) from a), 'attente', (select round(avg(waiting), 2) from a), 'accueil', (select round(avg(welcome), 2) from a),
    'recommandent', (select count(*) from a where recommend), 'avis_recommandation', (select count(*) from a where recommend is not null),
    'insatisfaits', (select count(*) from a where score <= 2),
    'par_medecin', (select coalesce(jsonb_agg(x order by x->>'nom'), '[]') from (
       select jsonb_build_object('nom', coalesce(d.full_name, '—'), 'reponses', count(*), 'note', round(avg(a.score), 2)) x
       from a left join profiles d on d.id = a.doctor_id group by d.full_name having count(*) >= 1) q))
  where has_role('admin', 'qualite', 'direction');
$$;
revoke execute on function satisfaction_stats(integer) from public, anon;
grant execute on function satisfaction_stats(integer) to authenticated;
