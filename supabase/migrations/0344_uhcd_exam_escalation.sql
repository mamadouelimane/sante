alter table public.uhcd_exam_alerts add column escalated_at timestamptz;
create index uhcd_exam_alerts_escalation_due on public.uhcd_exam_alerts(reminded_at)
  where escalated_at is null and acknowledged_at is null and resolved_at is null;

create function public.escalate_uhcd_exam_alert(p_alert uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare target record; delivered integer;
begin
  select a.kind,x.id exam_id,o.id observation_id,o.clinic_id into target
    from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id where a.id=p_alert;
  if not found then return 0; end if;
  with managers as (
    select distinct p.id,case when d.code='UHCD' then 1 else 2 end priority
    from departments d join profiles p on p.id in(d.head_id,d.nurse_manager_id) and p.clinic_id=d.clinic_id
    where d.clinic_id=target.clinic_id and d.active and d.code in ('UHCD','URG')
      and p.active and p.role in ('admin','medecin','infirmier')
    union
    select id,3 from profiles where clinic_id=target.clinic_id and active and role='admin'
  )
  insert into notifications(clinic_id,user_id,level,title,body,link)
  select target.clinic_id,id,'warn',
    'UHCD · Escalade · '||(case when target.kind='critique' then 'Résultat critique validé' else 'Examen attendu en retard' end),
    'L’alerte est restée sans accusé après la relance. Consultez le suivi UHCD.',
    '/urgences/uhcd?examen='||target.exam_id||'#observation-'||target.observation_id
  from managers where priority=(select min(priority) from managers);
  get diagnostics delivered=row_count;
  return delivered;
end $$;
revoke all on function public.escalate_uhcd_exam_alert(uuid) from public,anon,authenticated;

create or replace function public.sweep_uhcd_exam_alerts(p_clinic uuid default null) returns void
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
  for item in select a.id from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id
    where (p_clinic is null or o.clinic_id=p_clinic) and a.acknowledged_at is null
      and a.resolved_at is null and a.escalated_at is null
      and a.reminded_at<=statement_timestamp()-interval '2 minutes'
    for update of a skip locked
  loop
    if escalate_uhcd_exam_alert(item.id)>0 then
      update uhcd_exam_alerts set escalated_at=now() where id=item.id;
    end if;
  end loop;
end $$;

