alter table public.job_openings
  add column forecast_year integer check (forecast_year between 2020 and 2100),
  add column forecast_cost_per_position bigint check (forecast_cost_per_position between 1 and 1000000000000),
  add constraint job_openings_forecast_pair check (
    (forecast_year is null) = (forecast_cost_per_position is null)
  );

-- Agrégats pour les finances, sans accès aux candidatures ni aux salaires individuels.
create function public.budget_recruitment_forecast(p_year integer)
returns table(department_id uuid, department_name text, positions bigint, projected_cost numeric)
language sql stable security definer set search_path = public as $$
  select j.department_id, coalesce(d.name, 'Sans service'),
    sum(j.positions::bigint), sum(j.forecast_cost_per_position::numeric * j.positions)
  from public.job_openings j
  left join public.departments d on d.id = j.department_id and d.clinic_id = j.clinic_id
  where public.has_role('admin','direction','comptable')
    and j.clinic_id = public.current_clinic_id()
    and j.forecast_year = p_year and j.status = 'ouvert'
  group by j.department_id, d.name
  order by coalesce(d.name, 'Sans service'), j.department_id;
$$;
revoke all on function public.budget_recruitment_forecast(integer) from public, anon;
grant execute on function public.budget_recruitment_forecast(integer) to authenticated;
