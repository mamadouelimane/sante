alter table public.uhcd_exam_alerts add column threshold_notified_at timestamptz;

create index uhcd_exam_alerts_threshold_pending on public.uhcd_exam_alerts(escalated_at)
  where escalated_at is not null and handled_at is null and closed_at is null and threshold_notified_at is null;

create or replace function public.sweep_uhcd_exam_alerts(p_clinic uuid default null) returns void
language plpgsql security definer set search_path=public as $$
declare item record; delivered integer;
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
  for item in select a.id,a.kind,a.threshold_minutes,x.id exam_id,o.id observation_id,o.clinic_id
    from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id
    where (p_clinic is null or o.clinic_id=p_clinic) and a.escalated_at is not null
      and a.handled_at is null and a.closed_at is null and a.threshold_notified_at is null
      and a.escalated_at + make_interval(mins=>a.threshold_minutes) < statement_timestamp()
    for update of a skip locked
  loop
    insert into notifications(clinic_id,user_id,level,title,body,link)
      select item.clinic_id,manager.id,'warn',
        'UHCD · Hors délai · '||case item.kind when 'critique' then 'Résultat critique validé' else 'Examen attendu en retard' end,
        'Cette escalade reste sans prise en charge après '||item.threshold_minutes||' min.',
        '/urgences/uhcd?examen='||item.exam_id||'#observation-'||item.observation_id
      from uhcd_exam_managers(item.clinic_id) as manager(id);
    get diagnostics delivered=row_count;
    if delivered>0 then
      update uhcd_exam_alerts set threshold_notified_at=now() where id=item.id;
    end if;
  end loop;
end $$;

