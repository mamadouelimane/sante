create table public.uhcd_alert_thresholds (
  clinic_id uuid primary key references public.clinics(id) on delete cascade,
  delay_minutes integer not null check (delay_minutes between 1 and 1440),
  critical_minutes integer not null check (critical_minutes between 1 and 1440)
);
alter table public.uhcd_alert_thresholds enable row level security;
grant select,insert,update on public.uhcd_alert_thresholds to authenticated;
create policy uhcd_thresholds_read on public.uhcd_alert_thresholds for select to authenticated
  using (clinic_id=(select current_clinic_id()) and has_role('admin','medecin','infirmier'));
create policy uhcd_thresholds_insert on public.uhcd_alert_thresholds for insert to authenticated
  with check (clinic_id=(select current_clinic_id()) and has_role('admin'));
create policy uhcd_thresholds_update on public.uhcd_alert_thresholds for update to authenticated
  using (clinic_id=(select current_clinic_id()) and has_role('admin'))
  with check (clinic_id=(select current_clinic_id()) and has_role('admin'));

alter table public.uhcd_exam_alerts add column threshold_minutes integer not null default 15
  check (threshold_minutes between 1 and 1440);

create function public.set_uhcd_alert_threshold() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.escalated_at is not null and old.escalated_at is null then
    new.threshold_minutes := coalesce((
      select case new.kind when 'critique' then t.critical_minutes else t.delay_minutes end
      from uhcd_expected_exams x join er_observations o on o.id=x.observation_id
      join uhcd_alert_thresholds t on t.clinic_id=o.clinic_id where x.id=new.exam_id
    ),15);
  end if;
  return new;
end;
$$;
revoke all on function public.set_uhcd_alert_threshold() from public,anon,authenticated;
create trigger set_uhcd_alert_threshold before update of escalated_at on public.uhcd_exam_alerts
  for each row execute function public.set_uhcd_alert_threshold();

create or replace function public.uhcd_exam_alert_dashboard(p_state text,p_kind text,p_overdue boolean,p_from date,p_to date)
returns jsonb language sql stable security invoker set search_path=public as $$
  with authorized as (
    select a.id,a.kind,a.created_at,a.reminded_at,a.escalated_at,a.handled_at,a.closed_at,a.acknowledged_at,
      a.resolved_at,a.threshold_minutes,x.id exam_id,x.label,o.id observation_id,p.file_number,
      case when a.closed_at is not null then 'cloturee'
        when a.escalated_at is not null then 'escaladee'
        when a.acknowledged_at is null and a.resolved_at is null then 'attente' end state
    from uhcd_exam_alerts a join uhcd_expected_exams x on x.id=a.exam_id
      join er_observations o on o.id=x.observation_id join er_visits e on e.id=o.er_visit_id
      join patients p on p.id=e.patient_id
    where o.clinic_id=current_clinic_id() and has_role('admin','medecin','infirmier')
      and (p_kind is null or a.kind=p_kind)
      and ((p_from is null and p_to is null) or
        (p_to-p_from between 0 and 365
         and a.created_at >= (p_from::timestamp at time zone 'UTC')
         and a.created_at < ((p_to+1)::timestamp at time zone 'UTC')))
  ), relevant as (
    select *,case when escalated_at is not null then
      greatest(0,floor(extract(epoch from (coalesce(handled_at,statement_timestamp())-escalated_at))))::integer end delay_seconds
         , escalated_at is not null and coalesce(handled_at,statement_timestamp()) >
        escalated_at + make_interval(mins=>threshold_minutes) overdue
    from authorized where p_from is not null or
      (state is not null and (closed_at is null or closed_at>=statement_timestamp()-interval '30 days'))
  ), rollup as (
    select count(*) filter(where state='attente') pending,count(*) filter(where state='escaladee') escalated,
      count(*) filter(where state='cloturee') closed,
      count(*) filter(where overdue and handled_at is null) overdue,
      round((percentile_cont(0.9) within group(order by delay_seconds)
        filter(where handled_at>=statement_timestamp()-interval '30 days'))::numeric)::integer p90_handle_seconds,
      round((percentile_cont(0.5) within group(order by delay_seconds)
        filter(where handled_at>=statement_timestamp()-interval '30 days'))::numeric)::integer median_handle_seconds
    from relevant
  ), rows as (
    select id,kind,created_at,reminded_at,escalated_at,handled_at,closed_at,exam_id,label,observation_id,file_number,state,delay_seconds,overdue,threshold_minutes
    from relevant where (p_state is null or state=p_state) and (not p_overdue or overdue and handled_at is null)
    order by case state when 'escaladee' then 1 when 'attente' then 2 else 3 end,
      case when closed_at is null then created_at end asc,
      closed_at desc,id limit (case when p_from is null then 100 end)
  )
  select to_jsonb(rollup)||jsonb_build_object('alerts',coalesce(
    (select jsonb_agg(to_jsonb(rows) order by
      case state when 'escaladee' then 1 when 'attente' then 2 else 3 end,
      case when closed_at is null then created_at end asc,closed_at desc) from rows),'[]'::jsonb))
  from rollup;
$$;
revoke all on function public.uhcd_exam_alert_dashboard(text,text,boolean,date,date) from public,anon;
grant execute on function public.uhcd_exam_alert_dashboard(text,text,boolean,date,date) to authenticated;
