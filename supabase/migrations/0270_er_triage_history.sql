create table public.er_triage_history (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  er_visit_id uuid not null references public.er_visits(id) on delete cascade,
  event text not null check (event in ('initial', 'triage', 'reevaluation')),
  previous_triage integer,
  triage integer not null,
  suggested_triage integer,
  vitals jsonb,
  recorded_by uuid references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp()
);

create index er_triage_history_visit_idx
on public.er_triage_history (er_visit_id, recorded_at desc);

alter table public.er_triage_history enable row level security;
revoke all on public.er_triage_history from public, anon, authenticated;
grant select on public.er_triage_history to authenticated;
create policy er_triage_history_read on public.er_triage_history
for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier')
);

create function public.capture_er_triage_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  visit_event text;
  prior_level integer;
begin
  if tg_op = 'INSERT' then
    visit_event := 'initial';
  else
    prior_level := old.triage;
    if new.reevaluated_at is distinct from old.reevaluated_at then
      visit_event := 'reevaluation';
    elsif new.triage is distinct from old.triage then
      visit_event := 'triage';
    else
      return new;
    end if;
  end if;

  insert into public.er_triage_history (
    clinic_id, er_visit_id, event, previous_triage, triage, suggested_triage, vitals, recorded_by
  ) values (
    new.clinic_id, new.id, visit_event, prior_level, new.triage, new.suggested_triage, new.vitals,
    (select id from public.profiles where id = coalesce(auth.uid(), case when tg_op = 'INSERT' then new.triaged_by end))
  );
  return new;
end $$;
revoke all on function public.capture_er_triage_history() from public, anon, authenticated;
create trigger er_visit_triage_history
after insert or update of triage, reevaluated_at on public.er_visits
for each row execute function public.capture_er_triage_history();
