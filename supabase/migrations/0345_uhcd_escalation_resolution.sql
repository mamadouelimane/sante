alter table public.uhcd_exam_alerts
  add column handled_at timestamptz,
  add column handled_by uuid references public.profiles(id),
  add column closed_at timestamptz,
  add column closed_by uuid references public.profiles(id),
  add column closure_reason text,
  add constraint uhcd_escalation_resolution_order check (
    num_nonnulls(handled_at,handled_by) in (0,2)
    and num_nonnulls(closed_at,closed_by,closure_reason) in (0,3)
    and (handled_at is null or escalated_at is not null and handled_at>=escalated_at)
    and (closed_at is null or handled_at is not null and closed_at>=handled_at and char_length(closure_reason) between 3 and 500));

create function public.uhcd_exam_managers(p_clinic uuid) returns setof uuid
language sql stable security definer set search_path=public as $$
  with managers as (
    select distinct p.id,case when d.code='UHCD' then 1 else 2 end priority
    from departments d join profiles p on p.id in(d.head_id,d.nurse_manager_id) and p.clinic_id=d.clinic_id
    where d.clinic_id=p_clinic and d.active and d.code in ('UHCD','URG')
      and p.active and p.role in ('admin','medecin','infirmier')
    union
    select id,3 from profiles where clinic_id=p_clinic and active and role='admin'
  )
  select id from managers where priority=(select min(priority) from managers);
$$;
revoke all on function public.uhcd_exam_managers(uuid) from public,anon,authenticated;

create or replace function public.escalate_uhcd_exam_alert(p_alert uuid) returns integer
language plpgsql security definer set search_path=public as $$
declare target record; delivered integer;
begin
  select a.kind,x.id exam_id,o.id observation_id,o.clinic_id into target
    from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id where a.id=p_alert;
  if not found then return 0; end if;
  insert into notifications(clinic_id,user_id,level,title,body,link)
  select target.clinic_id,id,'warn',
    'UHCD · Escalade · '||(case when target.kind='critique' then 'Résultat critique validé' else 'Examen attendu en retard' end),
    'L’alerte est restée sans accusé après la relance. Consultez le suivi UHCD.',
    '/urgences/uhcd?examen='||target.exam_id||'#observation-'||target.observation_id
  from uhcd_exam_managers(target.clinic_id) as manager(id);
  get diagnostics delivered=row_count;
  return delivered;
end $$;

create function public.may_manage_uhcd_exam_escalation() returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from uhcd_exam_managers(current_clinic_id()) as manager(id) where id=auth.uid());
$$;

create function public.manage_uhcd_exam_escalation(p_alert uuid,p_step text,p_reason text default null)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if scope is null or not may_manage_uhcd_exam_escalation() then
    raise exception 'Action réservée au responsable de l’UHCD.';
  end if;
  perform 1 from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id join er_visits v on v.id=o.er_visit_id
    where a.id=p_alert and o.clinic_id=scope and a.escalated_at is not null
      and (staff_scope_wards() is null or patient_in_scope(v.patient_id)) for update of a;
  if not found then raise exception 'Escalade inaccessible.'; end if;
  if p_step='prise_en_charge' then
    update uhcd_exam_alerts set handled_at=now(),handled_by=auth.uid()
      where id=p_alert and handled_at is null;
  elsif p_step='cloture' then
    if coalesce(char_length(btrim(p_reason)),0) not between 3 and 500 then
      raise exception 'Indiquez le motif de clôture (3 à 500 caractères).';
    end if;
    update uhcd_exam_alerts set closed_at=now(),closed_by=auth.uid(),closure_reason=btrim(p_reason)
      where id=p_alert and handled_at is not null and closed_at is null;
  else
    raise exception 'Étape inconnue.';
  end if;
  if not found then raise exception 'Étape indisponible ou déjà enregistrée.'; end if;
end $$;
revoke all on function public.may_manage_uhcd_exam_escalation(),public.manage_uhcd_exam_escalation(uuid,text,text) from public,anon;
grant execute on function public.may_manage_uhcd_exam_escalation(),public.manage_uhcd_exam_escalation(uuid,text,text) to authenticated;

create trigger uhcd_exam_alert_clear_on_close after update of closed_at on public.uhcd_exam_alerts
  for each row when (old.closed_at is null and new.closed_at is not null)
  execute function public.clear_uhcd_exam_notifications();

create or replace function public.ack_uhcd_exam_alert(p_alert uuid) returns void
language plpgsql security definer set search_path=public as $$
begin
  if not exists(select from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
    join er_observations o on o.id=x.observation_id join er_visits v on v.id=o.er_visit_id
    where a.id=p_alert and o.clinic_id=current_clinic_id() and has_role('admin','medecin','infirmier')
      and (staff_scope_wards() is null or patient_in_scope(v.patient_id))) then raise exception 'Alerte inaccessible.'; end if;
  update uhcd_exam_alerts set acknowledged_at=now(),acknowledged_by=auth.uid()
    where id=p_alert and acknowledged_at is null and resolved_at is null and closed_at is null;
  if not found then raise exception 'Alerte déjà confirmée ou résolue.'; end if;
end $$;

