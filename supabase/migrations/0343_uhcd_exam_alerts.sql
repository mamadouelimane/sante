alter table public.uhcd_expected_exams add column due_at timestamptz;
create index uhcd_expected_exams_due on public.uhcd_expected_exams(due_at)
  where status='attendu' and due_at is not null;

create table public.uhcd_exam_alerts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.uhcd_expected_exams(id) on delete cascade,
  kind text not null check(kind in ('retard','critique')),
  created_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged_by uuid references public.profiles(id),
  reminded_at timestamptz,
  resolved_at timestamptz,
  unique(exam_id,kind)
);
alter table public.uhcd_exam_alerts enable row level security;
revoke all on public.uhcd_exam_alerts from public,anon,authenticated;
grant select on public.uhcd_exam_alerts to authenticated;
create policy uhcd_exam_alerts_read on public.uhcd_exam_alerts for select to authenticated
  using (exists(select from uhcd_expected_exams x where x.id=uhcd_exam_alerts.exam_id));

create function public.notify_uhcd_exam_alert(p_alert uuid,p_reminder boolean) returns integer
language plpgsql security definer set search_path=public as $$
declare context record; n integer;
begin
  select a.kind,x.id exam_id,x.created_by,o.id observation_id,o.clinic_id,v.doctor_id
    into context from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id join er_visits v on v.id=o.er_visit_id where a.id=p_alert;
  if not found then return 0; end if;
  with eligible as (select id from profiles where clinic_id=context.clinic_id and active and role in ('admin','medecin','infirmier')),
    assigned as (select id from eligible where id in(context.created_by,context.doctor_id))
  insert into notifications(clinic_id,user_id,level,title,body,link)
    select context.clinic_id,id,'warn',
      'UHCD · '||(case when p_reminder then 'Relance · ' else '' end)||
      (case when context.kind='critique' then 'Résultat critique validé' else 'Examen attendu en retard' end),
      'Consultez le suivi UHCD et confirmez la réception de l’alerte.',
      '/urgences/uhcd?examen='||context.exam_id||'#observation-'||context.observation_id
    from eligible where id in(select id from assigned) or not exists(select from assigned);
  get diagnostics n=row_count;
  return n;
end $$;

create function public.create_uhcd_exam_alert(p_exam uuid,p_kind text) returns void
language plpgsql security definer set search_path=public as $$
declare alert_id uuid;
begin
  insert into uhcd_exam_alerts(exam_id,kind) values(p_exam,p_kind)
    on conflict(exam_id,kind) do nothing returning id into alert_id;
  if found then perform notify_uhcd_exam_alert(alert_id,false); end if;
end $$;

create function public.clear_uhcd_exam_notifications() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  update notifications n set read_at=coalesce(n.read_at,now()),acknowledged_at=now()
    from uhcd_expected_exams x join er_observations o on o.id=x.observation_id
    where x.id=new.exam_id and n.clinic_id=o.clinic_id and n.acknowledged_at is null
      and n.link='/urgences/uhcd?examen='||x.id||'#observation-'||o.id
      and n.title like case when new.kind='critique' then 'UHCD · %Résultat critique validé' else 'UHCD · %Examen attendu en retard' end;
  return new;
end $$;
create trigger uhcd_exam_alert_clear after update of acknowledged_at,resolved_at on public.uhcd_exam_alerts
  for each row when (new.acknowledged_at is distinct from old.acknowledged_at or new.resolved_at is distinct from old.resolved_at)
  execute function public.clear_uhcd_exam_notifications();

create function public.detect_uhcd_critical_result() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  update uhcd_exam_alerts set resolved_at=now() where exam_id=new.id and kind='retard' and resolved_at is null;
  if new.status='resultat_recu' and (
    exists(select from lab_orders l join lab_result_values r on r.order_id=l.id and r.clinic_id=l.clinic_id
      where l.id=new.lab_order_id and l.status='validee' and r.critical)
    or exists(select from imaging_orders i where i.id=new.imaging_order_id and i.status='validee' and i.critical)
  ) then perform create_uhcd_exam_alert(new.id,'critique'); end if;
  return new;
end $$;
create trigger uhcd_exam_result_alert after update of status on public.uhcd_expected_exams
  for each row when (new.status is distinct from old.status and new.status<>'attendu')
  execute function public.detect_uhcd_critical_result();

create function public.sweep_uhcd_exam_alerts(p_clinic uuid default null) returns void
language plpgsql security definer set search_path=public as $$
declare item record;
begin
  for item in select x.id from uhcd_expected_exams x join er_observations o on o.id=x.observation_id
    where (p_clinic is null or o.clinic_id=p_clinic) and o.ended_at is null and x.status='attendu'
      and x.due_at<=statement_timestamp() and not exists(select from uhcd_exam_alerts a where a.exam_id=x.id and a.kind='retard')
    for update of x skip locked
  loop
    perform create_uhcd_exam_alert(item.id,'retard');
  end loop;
  update uhcd_exam_alerts a set resolved_at=now()
    from uhcd_expected_exams x join er_observations o on o.id=x.observation_id
    where (p_clinic is null or o.clinic_id=p_clinic) and a.exam_id=x.id and a.kind='retard'
      and a.resolved_at is null and (o.ended_at is not null or x.status<>'attendu');
  for item in select a.id from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id
    where (p_clinic is null or o.clinic_id=p_clinic) and a.acknowledged_at is null and a.reminded_at is null
      and a.resolved_at is null and a.created_at<=statement_timestamp()-interval '2 minutes'
    for update of a skip locked
  loop
    if notify_uhcd_exam_alert(item.id,true)>0 then
      update uhcd_exam_alerts set reminded_at=now() where id=item.id;
    end if;
  end loop;
end $$;

create function public.refresh_uhcd_exam_alerts() returns void
language plpgsql security definer set search_path=public as $$
begin
  if current_clinic_id() is not null and has_role('admin','medecin','infirmier') then
    perform sweep_uhcd_exam_alerts(current_clinic_id());
  end if;
end $$;

create function public.ack_uhcd_exam_alert(p_alert uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id join er_visits v on v.id=o.er_visit_id
    where a.id=p_alert and o.clinic_id=current_clinic_id() and has_role('admin','medecin','infirmier')
      and (staff_scope_wards() is null or patient_in_scope(v.patient_id))) then raise exception 'Alerte inaccessible.'; end if;
  update uhcd_exam_alerts set acknowledged_at=now(),acknowledged_by=auth.uid()
    where id=p_alert and acknowledged_at is null and resolved_at is null;
  if not found then raise exception 'Alerte déjà confirmée ou résolue.'; end if;
end $$;

revoke all on function public.notify_uhcd_exam_alert(uuid,boolean), public.create_uhcd_exam_alert(uuid,text),
  public.clear_uhcd_exam_notifications(),public.detect_uhcd_critical_result(),public.sweep_uhcd_exam_alerts(uuid) from public,anon,authenticated;
revoke all on function public.refresh_uhcd_exam_alerts(),public.ack_uhcd_exam_alert(uuid) from public,anon;
grant execute on function public.refresh_uhcd_exam_alerts(),public.ack_uhcd_exam_alert(uuid) to authenticated;

do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('gravity-uhcd-exam-alerts','* * * * *','select public.sweep_uhcd_exam_alerts()');
    exception when insufficient_privilege or object_not_in_prerequisite_state or undefined_file or feature_not_supported then
      raise notice 'Planificateur UHCD des examens non disponible; évaluation par le tableau UHCD.';
    end;
  end if;
end $$;

drop function public.manage_uhcd_expected_exam(uuid,uuid,text,text);
create function public.manage_uhcd_expected_exam(p_observation uuid,p_exam uuid,p_value text,p_note text,p_due_minutes integer default null)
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
    if p_due_minutes is not null and p_due_minutes not between 1 and 10080 then raise exception 'Échéance invalide.'; end if;
    insert into uhcd_expected_exams(observation_id,label,created_by,due_at)
      values(p_observation,value,auth.uid(),now()+make_interval(mins=>p_due_minutes));
  else
    if value is null or value not in ('resultat_recu','annule') or char_length(detail)>500
      or (value='annule' and coalesce(char_length(detail),0)<3) then
      raise exception 'Sélectionnez un état et motivez toute annulation.';
    end if;
    update uhcd_expected_exams set status=value,note=detail,completed_by=auth.uid(),completed_at=now()
      where observation_id=p_observation and id=p_exam and status='attendu' and lab_order_id is null and imaging_order_id is null;
    if not found then raise exception 'Cet examen a déjà été traité ou est introuvable.'; end if;
  end if;
end $$;

revoke all on function public.manage_uhcd_expected_exam(uuid,uuid,text,text,integer) from public,anon;
grant execute on function public.manage_uhcd_expected_exam(uuid,uuid,text,text,integer) to authenticated;
