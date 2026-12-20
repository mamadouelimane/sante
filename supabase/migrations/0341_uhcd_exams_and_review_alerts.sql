create table public.uhcd_expected_exams (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references er_observations(id) on delete cascade,
  label text not null check (char_length(label) between 3 and 200),
  status text not null default 'attendu' check (status in ('attendu','resultat_recu','annule')),
  created_at timestamptz not null default now(),
  created_by uuid not null references profiles(id),
  completed_at timestamptz,
  completed_by uuid references profiles(id),
  note text check (char_length(note)<=500),
  check ((status='attendu')=(completed_at is null and completed_by is null))
);
create index uhcd_expected_exams_observation on public.uhcd_expected_exams(observation_id,created_at);
alter table public.uhcd_expected_exams enable row level security;
revoke all on public.uhcd_expected_exams from public,anon,authenticated;
grant select on public.uhcd_expected_exams to authenticated;
create policy uhcd_expected_exams_read on public.uhcd_expected_exams for select to authenticated
  using (exists(select 1 from er_observation_plans p where p.observation_id=uhcd_expected_exams.observation_id));

create function public.manage_uhcd_expected_exam(p_observation uuid,p_exam uuid,p_value text,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id(); value text := btrim(p_value); detail text := nullif(btrim(p_note),'');
begin
  if scope is null or not has_role('admin','medecin','infirmier') then raise exception 'Accès soins requis.'; end if;
  perform 1 from er_observations o join er_visits e on e.id=o.er_visit_id
    join er_observation_plans p on p.observation_id=o.id
    where o.id=p_observation and o.clinic_id=scope and o.ended_at is null and e.status='observation'
      and (staff_scope_wards() is null or patient_in_scope(e.patient_id)) for update of o;
  if not found then raise exception 'Plan d’observation actif introuvable.'; end if;
  if p_exam is null then
    if coalesce(char_length(value),0) not between 3 and 200 then raise exception 'Indiquez le nom de l’examen.'; end if;
    if exists(select 1 from uhcd_expected_exams where observation_id=p_observation and status='attendu' and lower(label)=lower(value)) then
      raise exception 'Cet examen est déjà attendu.';
    end if;
    insert into uhcd_expected_exams(observation_id,label,created_by) values(p_observation,value,auth.uid());
  else
    if value is null or value not in ('resultat_recu','annule') or char_length(detail)>500
      or (value='annule' and coalesce(char_length(detail),0)<3) then
      raise exception 'Sélectionnez un état et motivez toute annulation.';
    end if;
    update uhcd_expected_exams set status=value,note=detail,completed_by=auth.uid(),completed_at=now()
      where observation_id=p_observation and id=p_exam and status='attendu';
    if not found then raise exception 'Cet examen a déjà été traité ou est introuvable.'; end if;
  end if;
end $$;
revoke all on function public.manage_uhcd_expected_exam(uuid,uuid,text,text) from public,anon;
grant execute on function public.manage_uhcd_expected_exam(uuid,uuid,text,text) to authenticated;

create table public.uhcd_overdue_notified (
  observation_id uuid not null references er_observations(id) on delete cascade,
  due_at timestamptz not null,
  primary key(observation_id,due_at)
);
alter table public.uhcd_overdue_notified enable row level security;
revoke all on public.uhcd_overdue_notified from public,anon,authenticated;

create function public.notify_uhcd_overdue(p_clinic uuid default null) returns void
language plpgsql security definer set search_path=public as $$
declare row record;
begin
  for row in
    select p.observation_id,p.review_due_at,p.updated_by,o.clinic_id,v.doctor_id
    from er_observation_plans p join er_observations o on o.id=p.observation_id
    join er_visits v on v.id=o.er_visit_id
    where (p_clinic is null or o.clinic_id=p_clinic) and o.ended_at is null and v.status='observation'
      and p.review_due_at<=statement_timestamp()
      and not exists(select from er_observation_reviews r where r.observation_id=o.id and r.planned_at=p.review_due_at)
      and not exists(select from uhcd_overdue_notified a where a.observation_id=o.id and a.due_at=p.review_due_at)
    for update of o skip locked
  loop
    insert into uhcd_overdue_notified values(row.observation_id,row.review_due_at) on conflict do nothing;
    if found then
      with eligible as (select id from profiles where clinic_id=row.clinic_id and active and role in ('admin','medecin','infirmier')),
      assigned as (select id from eligible where id in(row.updated_by,row.doctor_id))
      insert into notifications(clinic_id,user_id,level,title,body,link)
      select row.clinic_id,id,'warn','UHCD · Réexamen en retard','Consultez le plan d’observation et consignez le réexamen.',
        '/urgences/uhcd#observation-'||row.observation_id
      from eligible where id in(select id from assigned) or not exists(select from assigned);
    end if;
  end loop;
end $$;
revoke all on function public.notify_uhcd_overdue(uuid) from public,anon,authenticated;

create function public.uhcd_overdue_reviews() returns setof uuid
language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if scope is null or not has_role('admin','medecin','infirmier') then return; end if;
  perform notify_uhcd_overdue(scope);
  return query select o.id from er_observations o join er_observation_plans p on p.observation_id=o.id
    join er_visits v on v.id=o.er_visit_id
    where o.clinic_id=scope and o.ended_at is null and v.status='observation'
      and (staff_scope_wards() is null or patient_in_scope(v.patient_id)) and p.review_due_at<=statement_timestamp()
      and not exists(select from er_observation_reviews r where r.observation_id=o.id and r.planned_at=p.review_due_at);
end $$;
revoke all on function public.uhcd_overdue_reviews() from public,anon;
grant execute on function public.uhcd_overdue_reviews() to authenticated;

create function public.clear_uhcd_review_notification() returns trigger
language plpgsql security definer set search_path=public as $$
declare oid uuid;
begin
  if tg_table_name='er_observations' then oid := new.id;
  else oid := new.observation_id; end if;
  update notifications set read_at=coalesce(read_at,now()),acknowledged_at=coalesce(acknowledged_at,now())
    where clinic_id=new.clinic_id and title='UHCD · Réexamen en retard'
      and link='/urgences/uhcd#observation-'||oid and acknowledged_at is null;
  return new;
end $$;
revoke all on function public.clear_uhcd_review_notification() from public,anon,authenticated;
create trigger clear_uhcd_notice_on_review after insert on public.er_observation_reviews
  for each row execute function public.clear_uhcd_review_notification();
create trigger clear_uhcd_notice_on_reschedule after update of review_due_at on public.er_observation_plans
  for each row when (old.review_due_at is distinct from new.review_due_at) execute function public.clear_uhcd_review_notification();
create trigger clear_uhcd_notice_on_exit after update of ended_at on public.er_observations
  for each row when (old.ended_at is null and new.ended_at is not null) execute function public.clear_uhcd_review_notification();

do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('gravity-uhcd-overdue','* * * * *','select public.notify_uhcd_overdue()');
    exception when insufficient_privilege or object_not_in_prerequisite_state or undefined_file or feature_not_supported then
      raise notice 'Planificateur UHCD non disponible; évaluation par le tableau UHCD.';
    end;
  end if;
end $$;
