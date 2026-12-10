alter table public.er_visits add column departure_note text,
  add column departure_kind text
  check (departure_kind is null or (
    status = 'sorti' and orientation is not distinct from 'parti_sans_soins'
    and length(trim(coalesce(departure_note,''))) between 3 and 500
    and (departure_kind = 'refus'
      or (departure_kind = 'avant_evaluation' and seen_at is null)
      or (departure_kind = 'apres_evaluation' and seen_at is not null))
  ));
create or replace function public.er_flow_metrics(p_from date, p_to date)
returns table (
  triage integer, shift_label text, visits bigint, left_before_assessment bigint, rechecks_overdue bigint,
  tri_count bigint, tri_p50 double precision, tri_p90 double precision,
  assessment_count bigint, assessment_p50 double precision, assessment_p90 double precision,
  handoff_count bigint, handoff_p50 double precision, handoff_p90 double precision
)
language sql stable security definer set search_path = public as $$
  with visits as (
    select coalesce(h.triage,e.triage) as initial_triage,
      case extract(hour from e.arrived_at at time zone 'Africa/Dakar')::int / 8
        when 0 then '00 h–08 h' when 1 then '08 h–16 h' else '16 h–00 h' end as arrival_shift,
      (e.departure_kind = 'avant_evaluation' or (e.departure_kind is null
        and e.orientation = 'parti_sans_soins' and e.seen_at is null)) as left_early,
      (e.status <> 'sorti' or (e.ward_handoff_started_at is not null and e.ward_handoff_received_at is null
        and a.status = 'en_cours'))
        and coalesce(e.reevaluated_at,e.arrived_at) < now() - make_interval(mins =>
          (array[15,15,60,120,240])[e.triage]) as overdue,
      case when h.recorded_at >= e.arrived_at then extract(epoch from h.recorded_at - e.arrived_at)/60 end as to_triage,
      case when e.seen_at >= h.recorded_at then extract(epoch from e.seen_at - h.recorded_at)/60 end as to_assessment,
      case when e.ward_handoff_received_at >= e.decision_at then
        extract(epoch from e.ward_handoff_received_at - e.decision_at)/60 end as to_ward
    from er_visits e
    left join admissions a on a.id = e.admission_id and a.clinic_id = e.clinic_id
    left join lateral (
      select t.recorded_at,t.triage from er_triage_history t
      where t.er_visit_id = e.id and t.clinic_id = e.clinic_id and t.event = 'initial'
      order by t.recorded_at limit 1
    ) h on true
    where e.clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction','qualite')
      and e.arrived_at >= p_from::timestamp at time zone 'Africa/Dakar'
      and e.arrived_at < (p_to + 1)::timestamp at time zone 'Africa/Dakar'
      and p_to - p_from between 0 and 366
  )
  select initial_triage,arrival_shift,count(*),count(*) filter(where left_early),count(*) filter(where overdue),
    count(to_triage),percentile_cont(0.5) within group(order by to_triage),percentile_cont(0.9) within group(order by to_triage),
    count(to_assessment),percentile_cont(0.5) within group(order by to_assessment),percentile_cont(0.9) within group(order by to_assessment),
    count(to_ward),percentile_cont(0.5) within group(order by to_ward),percentile_cont(0.9) within group(order by to_ward)
  from visits group by initial_triage,arrival_shift order by initial_triage,arrival_shift
$$;
revoke all on function public.er_flow_metrics(date,date) from public,anon;
grant execute on function public.er_flow_metrics(date,date) to authenticated;
