create table public.er_observation_plans (
  observation_id uuid primary key references public.er_observations(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  objective text not null check (length(trim(objective)) between 3 and 500),
  expected_exams text check (length(expected_exams) <= 1000),
  review_due_at timestamptz not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.er_observation_plans enable row level security;
revoke all on public.er_observation_plans from public,anon,authenticated;
grant select on public.er_observation_plans to authenticated;
create policy er_observation_plans_read on public.er_observation_plans for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from er_observations o join er_visits e on e.id = o.er_visit_id
    join patients p on p.id = e.patient_id where o.id = observation_id and p.clinic_id = er_observation_plans.clinic_id)
);
create trigger er_observation_plans_audit after insert or update on public.er_observation_plans
for each row execute function public.trg_audit();

create function public.set_uhcd_observation_plan(p_observation uuid,p_objective text,p_exams text,p_minutes integer,p_version timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  if p_minutes is null or p_minutes not between 1 and 10080 then raise exception 'Délai de réexamen invalide'; end if;
  perform 1 from er_observations o join er_visits e on e.id = o.er_visit_id and e.clinic_id = c
  where o.id = p_observation and o.clinic_id = c and o.ended_at is null and e.status = 'observation'
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id)) for update of o;
  if not found then raise exception 'Observation inaccessible ou terminée'; end if;
  if (select updated_at from er_observation_plans where observation_id = p_observation) is distinct from p_version then
    raise exception 'Le plan a changé. Actualisez le tableau.';
  end if;
  insert into er_observation_plans(observation_id,clinic_id,objective,expected_exams,review_due_at,updated_by)
  values(p_observation,c,trim(p_objective),nullif(trim(p_exams),''),now()+make_interval(mins=>p_minutes),auth.uid())
  on conflict(observation_id) do update set objective=excluded.objective,expected_exams=excluded.expected_exams,
    review_due_at=excluded.review_due_at,updated_by=excluded.updated_by,updated_at=now();
end $$;
revoke all on function public.set_uhcd_observation_plan(uuid,text,text,integer,timestamptz) from public,anon;
grant execute on function public.set_uhcd_observation_plan(uuid,text,text,integer,timestamptz) to authenticated;
