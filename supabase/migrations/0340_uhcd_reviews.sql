create table public.er_observation_reviews (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references public.er_observations(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  reviewed_by uuid not null references public.profiles(id),
  reviewed_at timestamptz not null default now(),
  planned_at timestamptz not null,
  summary text not null check(char_length(summary) between 3 and 1500),
  unique(observation_id,planned_at)
);
alter table public.er_observation_reviews enable row level security;
revoke all on public.er_observation_reviews from public,anon,authenticated;
grant select on public.er_observation_reviews to authenticated;
create policy er_observation_reviews_read on public.er_observation_reviews for select to authenticated
  using (clinic_id=current_clinic_id() and exists(
    select 1 from er_observation_plans p where p.observation_id=er_observation_reviews.observation_id));

create function public.record_uhcd_review(p_observation uuid,p_version timestamptz,p_summary text)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id(); planned timestamptz;
begin
  if scope is null or not has_role('admin','medecin','infirmier') then raise exception 'Accès soins requis.'; end if;
  if coalesce(char_length(btrim(p_summary)),0) not between 3 and 1500 then raise exception 'Renseignez le bilan du réexamen.'; end if;
  perform 1 from er_observations o join er_visits e on e.id=o.er_visit_id
    where o.id=p_observation and o.clinic_id=scope and e.clinic_id=scope and o.ended_at is null
      and e.status='observation' and (staff_scope_wards() is null or patient_in_scope(e.patient_id)) for update of o;
  if not found then raise exception 'Observation inaccessible ou terminée.'; end if;
  select review_due_at into planned from er_observation_plans
    where observation_id=p_observation and clinic_id=scope and updated_at=p_version;
  if not found then raise exception 'Le plan a changé. Actualisez le tableau.'; end if;
  insert into er_observation_reviews(observation_id,clinic_id,reviewed_by,planned_at,summary)
    values(p_observation,scope,auth.uid(),planned,btrim(p_summary))
    on conflict(observation_id,planned_at) do nothing;
  if not found then raise exception 'Ce réexamen est déjà enregistré.'; end if;
end $$;
revoke all on function public.record_uhcd_review(uuid,timestamptz,text) from public,anon;
grant execute on function public.record_uhcd_review(uuid,timestamptz,text) to authenticated;
