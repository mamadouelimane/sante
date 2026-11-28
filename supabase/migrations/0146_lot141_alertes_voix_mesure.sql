-- Lot 141 : alertes à trois niveaux, mesure de l'ergonomie (temps et clics par tâche, questionnaire SUS),
-- bris de glace notifié et revue hebdomadaire guidée.
-- Les mesures sont anonymes : ni nom ni identifiant d'agent dans les temps de tâche ; le rapport ne donne que des agrégats.

-- ---------------------------------------------------------------- 1. Alertes critiques : report (« me le rappeler »)
alter table notifications add column if not exists snoozed_until timestamptz;

-- ---------------------------------------------------------------- 2. Mesure des tâches clés
alter table clinics add column if not exists ux_measure boolean not null default true;

create table if not exists ux_task_timings (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  task text not null check (task in ('accueil', 'prescription', 'labo_validation', 'encaissement')),
  duration_ms integer not null check (duration_ms between 500 and 3600000),
  clicks integer not null default 0 check (clicks between 0 and 500),
  role staff_role,
  workspace text,
  ui_style text check (ui_style in ('gravity', 'expanse', 'epic')),
  density text,
  created_at timestamptz not null default now()
);
create index if not exists ux_task_timings_idx on ux_task_timings(clinic_id, task, created_at desc);
alter table ux_task_timings enable row level security;
-- aucune lecture ni écriture directe : enregistrement et rapport passent par les fonctions ci-dessous
revoke all on ux_task_timings from anon, authenticated;

create or replace function record_task_timing(p_task text, p_ms integer, p_clicks integer, p_workspace text, p_style text, p_density text)
returns void language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id(); v_role staff_role;
begin
  if v_clinic is null then return; end if;
  if not (select ux_measure from clinics where id = v_clinic) then return; end if;
  select role into v_role from profiles where id = auth.uid();
  insert into ux_task_timings(clinic_id, task, duration_ms, clicks, role, workspace, ui_style, density)
  values (v_clinic, p_task, p_ms, greatest(0, least(coalesce(p_clicks, 0), 500)), v_role, left(p_workspace, 30),
          case when p_style in ('gravity', 'expanse', 'epic') then p_style end, left(p_density, 12));
end $$;
revoke all on function record_task_timing(text, integer, integer, text, text, text) from public, anon;
grant execute on function record_task_timing(text, integer, integer, text, text, text) to authenticated;

-- ---------------------------------------------------------------- 3. Questionnaire SUS (System Usability Scale, 10 questions, 1 à 5)
create table if not exists ux_sus (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role staff_role,
  workspace text,
  ui_style text,
  answers smallint[] not null check (array_length(answers, 1) = 10),
  score numeric(5,1) not null check (score between 0 and 100),
  comment text,
  created_at timestamptz not null default now()
);
create index if not exists ux_sus_idx on ux_sus(clinic_id, created_at desc);
create index if not exists ux_sus_user_idx on ux_sus(user_id, created_at desc);
alter table ux_sus enable row level security;
revoke all on ux_sus from anon, authenticated;

-- score SUS : questions impaires (x − 1), paires (5 − x), somme × 2,5
create or replace function sus_score(a smallint[]) returns numeric language sql immutable as $$
  select (sum(case when i % 2 = 1 then a[i] - 1 else 5 - a[i] end) * 2.5)::numeric(5,1) from generate_series(1, 10) i
$$;

-- une réponse par agent et par période de 30 jours : une nouvelle réponse dans la période remplace la précédente
create or replace function submit_sus(p_answers integer[], p_comment text, p_workspace text, p_style text)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id(); v_role staff_role; v_a smallint[]; v_score numeric; v_id bigint;
begin
  if v_clinic is null then raise exception 'Non autorisé'; end if;
  if array_length(p_answers, 1) is distinct from 10 or exists (select 1 from unnest(p_answers) x where x not between 1 and 5) then
    raise exception 'Répondez aux dix questions (de 1 à 5).';
  end if;
  v_a := p_answers::smallint[];
  v_score := sus_score(v_a);
  select role into v_role from profiles where id = auth.uid();
  select id into v_id from ux_sus where user_id = auth.uid() and created_at > now() - interval '30 days' order by created_at desc limit 1;
  if v_id is not null then
    update ux_sus set answers = v_a, score = v_score, comment = nullif(trim(p_comment), ''), workspace = left(p_workspace, 30),
      ui_style = case when p_style in ('gravity', 'expanse', 'epic') then p_style end, role = v_role, created_at = now() where id = v_id;
  else
    insert into ux_sus(clinic_id, user_id, role, workspace, ui_style, answers, score, comment)
    values (v_clinic, auth.uid(), v_role, left(p_workspace, 30), case when p_style in ('gravity', 'expanse', 'epic') then p_style end, v_a, v_score, nullif(trim(p_comment), ''));
  end if;
  return v_score;
end $$;
revoke all on function submit_sus(integer[], text, text, text) from public, anon;
grant execute on function submit_sus(integer[], text, text, text) to authenticated;

-- dernière réponse de l'agent connecté (pour savoir s'il faut la proposer)
create or replace function my_last_sus() returns timestamptz language sql stable security definer set search_path = public as $$
  select max(created_at) from ux_sus where user_id = auth.uid()
$$;
grant execute on function my_last_sus() to authenticated;

-- ---------------------------------------------------------------- 4. Rapport d'ergonomie (agrégats seulement)
create or replace function ux_report(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id(); v_since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 366)));
begin
  if v_clinic is null or not has_role('admin', 'direction', 'qualite') then raise exception 'Réservé à la direction, à la qualité et à l''administration'; end if;
  return jsonb_build_object(
    'days', p_days,
    'measure', (select ux_measure from clinics where id = v_clinic),
    'tasks', coalesce((select jsonb_agg(t order by t->>'task', t->>'style') from (
        select jsonb_build_object('task', task, 'style', case when grouping(ui_style) = 1 then 'tous' else coalesce(ui_style, '—') end, 'n', count(*),
          'median_ms', percentile_cont(0.5) within group (order by duration_ms),
          'p90_ms', percentile_cont(0.9) within group (order by duration_ms),
          'median_clicks', percentile_cont(0.5) within group (order by clicks)) t
        from ux_task_timings where clinic_id = v_clinic and created_at >= v_since
        group by grouping sets ((task, ui_style), (task))) x), '[]'::jsonb),
    'sus', coalesce((select jsonb_agg(s) from (
        select jsonb_build_object('style', case when grouping(ui_style) = 1 then 'tous' else coalesce(ui_style, '—') end, 'n', count(*), 'mean', round(avg(score), 1)) s
        from ux_sus where clinic_id = v_clinic and created_at >= v_since
        group by grouping sets ((ui_style), ())) y), '[]'::jsonb),
    'alerts', (select jsonb_build_object(
        'info', count(*) filter (where level = 'info'),
        'warn', count(*) filter (where level = 'warn'),
        'critical', count(*) filter (where level = 'critical'),
        'critical_ack', count(*) filter (where level = 'critical' and acknowledged_at is not null),
        'critical_ack_24h', count(*) filter (where level = 'critical' and acknowledged_at <= created_at + interval '24 hours'),
        'median_ack_min', round((percentile_cont(0.5) within group (order by extract(epoch from acknowledged_at - created_at) / 60) filter (where level = 'critical' and acknowledged_at is not null))::numeric, 1))
      from notifications where clinic_id = v_clinic and created_at >= v_since),
    'access', (select jsonb_build_object(
        'out_of_scope', count(*) filter (where out_of_scope),
        'break_glass', count(*) filter (where emergency),
        'break_glass_reviewed', count(*) filter (where emergency and reviewed_at is not null))
      from access_log where clinic_id = v_clinic and at >= v_since)
  );
end $$;
revoke all on function ux_report(integer) from public, anon;
grant execute on function ux_report(integer) to authenticated;

create or replace function set_ux_measure(p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administration'; end if;
  update clinics set ux_measure = p_on where id = current_clinic_id();
end $$;
grant execute on function set_ux_measure(boolean) to authenticated;

-- ---------------------------------------------------------------- 5. Bris de glace : notifié au responsable, revue guidée
alter table access_log add column if not exists review_outcome text check (review_outcome in ('justifie', 'non_justifie'));
alter table access_log add column if not exists review_note text;
alter table clinics add column if not exists break_glass_digest_at timestamptz;

create or replace function access_log_notify_glass() returns trigger language plpgsql security definer set search_path = public as $$
declare v_agent text; v_file text;
begin
  if new.emergency then
    select full_name into v_agent from profiles where id = new.user_id;
    select file_number into v_file from patients where id = new.patient_id;
    perform notify_staff(new.clinic_id, array['admin']::staff_role[], 'warn', 'Accès d''urgence à un dossier',
      coalesce(v_agent, 'Un agent') || ' a ouvert le dossier ' || coalesce(v_file, '') || ' en bris de glace. Motif : ' || coalesce(new.reason, '—'),
      '/securite?vue=urgences', null);
  end if;
  return new;
end $$;
drop trigger if exists access_log_glass_notify on access_log;
create trigger access_log_glass_notify after insert on access_log for each row when (new.emergency) execute function access_log_notify_glass();

-- revue : justifié, ou non justifié (signalé à la direction, à traiter selon le règlement intérieur)
create or replace function review_access_outcome(p_id bigint, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v access_log;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administration'; end if;
  if p_outcome not in ('justifie', 'non_justifie') then raise exception 'Décision invalide'; end if;
  if p_outcome = 'non_justifie' and length(coalesce(trim(p_note), '')) < 5 then raise exception 'Expliquez pourquoi l''accès n''est pas justifié.'; end if;
  update access_log set reviewed_by = auth.uid(), reviewed_at = now(), review_outcome = p_outcome, review_note = nullif(trim(p_note), '')
    where id = p_id and clinic_id = current_clinic_id() and emergency returning * into v;
  if v.id is null then raise exception 'Accès introuvable'; end if;
  if p_outcome = 'non_justifie' then
    perform notify_staff(v.clinic_id, array['direction']::staff_role[], 'warn', 'Accès d''urgence non justifié',
      'La revue a conclu qu''un accès en bris de glace n''était pas justifié : ' || coalesce(trim(p_note), ''), '/securite?vue=urgences', null);
  end if;
end $$;
grant execute on function review_access_outcome(bigint, text, text) to authenticated;

-- rappel hebdomadaire aux administrateurs : accès d'urgence restant à revoir
create or replace function break_glass_weekly_digest(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare c record; n integer; total integer := 0;
begin
  for c in select id from clinics where (p_clinic is null or id = p_clinic)
           and (break_glass_digest_at is null or break_glass_digest_at < now() - interval '7 days') loop
    select count(*) into n from access_log where clinic_id = c.id and emergency and reviewed_at is null;
    update clinics set break_glass_digest_at = now() where id = c.id;
    if n > 0 then
      perform notify_staff(c.id, array['admin']::staff_role[], 'warn', 'Revue hebdomadaire des accès d''urgence',
        n || ' accès en bris de glace restent à revoir. Pour chacun : justifié, ou non justifié avec une explication.', '/securite?vue=urgences', null);
      total := total + 1;
    end if;
  end loop;
  return total;
end $$;
revoke all on function break_glass_weekly_digest(uuid) from public, anon, authenticated;
