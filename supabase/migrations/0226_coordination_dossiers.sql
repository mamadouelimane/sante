-- Dossiers de coordination et journal append-only. Les modules métier restent propriétaires des décisions.
create table public.coordination_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  workflow_code text not null references public.coordination_templates(code),
  reference text not null check (reference ~ '^[A-Za-z0-9_-]{1,40}$'),
  opened_by uuid references public.profiles(id) on delete set null,
  assigned_to uuid references public.profiles(id) on delete set null,
  due_on date,
  step_index integer not null default 1 check (step_index > 0),
  steps text[] not null check (cardinality(steps) >= step_index),
  state text not null default 'ouvert' check (state in ('ouvert','bloque','termine','annule')),
  revision integer not null default 0,
  opened_at timestamptz not null default now()
);

create index coordination_cases_clinic_idx
  on public.coordination_cases(clinic_id, opened_at desc);

create table public.coordination_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.coordination_cases(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event text not null check (event in ('creation','valider','bloquer','reprendre','annuler','transfert')),
  step_index integer not null,
  reason text,
  occurred_at timestamptz not null default now()
);
create index coordination_events_case_idx on public.coordination_events(case_id, id desc);

alter table public.coordination_cases enable row level security;
alter table public.coordination_events enable row level security;
revoke all on public.coordination_cases, public.coordination_events from anon, authenticated;
grant select on public.coordination_cases, public.coordination_events to authenticated;

create policy coordination_cases_read on public.coordination_cases for select to authenticated using (
  clinic_id = public.current_clinic_id() and (
    opened_by = auth.uid() or assigned_to = auth.uid() or public.has_role('admin','direction')
  )
);
create policy coordination_events_read on public.coordination_events for select to authenticated using (
  exists (select 1 from public.coordination_cases c where c.id = coordination_events.case_id)
);

create function public.open_coordination_case(
  p_department uuid, p_workflow text, p_reference text, p_assignee uuid, p_due date
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  tenant uuid := public.current_clinic_id();
  employee uuid := auth.uid();
  department_code text;
  template_steps text[];
  case_id uuid;
begin
  if tenant is null or employee is null then raise exception 'Accès réservé au personnel'; end if;

  select d.code into department_code from public.departments d
  where d.id = p_department and d.clinic_id = tenant and d.active
    and (public.has_role('admin','direction') or exists (
      select 1 from public.profiles p
      where p.id = employee and p.clinic_id = tenant and p.active and p.department_id = d.id
    ));
  if not found then raise exception 'Service indisponible pour ce compte'; end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_assignee and p.clinic_id = tenant and p.active and p.department_id = p_department
  ) then raise exception 'Choisissez un agent actif du service'; end if;

  select t.steps into template_steps from public.coordination_templates t
  join public.coordination_service_templates m on m.workflow_code = t.code
  where t.code = p_workflow and m.service_code = department_code;
  if not found then raise exception 'Workflow indisponible pour ce service'; end if;

  insert into public.coordination_cases(clinic_id, department_id, workflow_code, reference, opened_by, assigned_to, due_on, steps)
  values (tenant, p_department, p_workflow, trim(p_reference), employee, p_assignee, p_due, template_steps)
  returning id into case_id;

  insert into public.coordination_events(case_id, actor_id, event, step_index)
  values (case_id, employee, 'creation', 1);
  return case_id;
end;
$$;

create function public.advance_coordination_case(
  p_case uuid, p_revision integer, p_event text, p_reason text
) returns void language plpgsql security definer set search_path = public as $$
declare
  work public.coordination_cases;
  employee uuid := auth.uid();
  reason text := nullif(trim(p_reason), '');
begin
  select * into work from public.coordination_cases
  where id = p_case and clinic_id = public.current_clinic_id()
    and (assigned_to = employee or public.has_role('admin','direction'))
  for update;
  if not found then raise exception 'Dossier indisponible pour ce compte'; end if;
  if p_revision is distinct from work.revision then raise exception 'Le dossier a changé. Rechargez avant de poursuivre'; end if;
  if p_event is null or p_event not in ('valider','bloquer','reprendre','annuler') then raise exception 'Transition inconnue'; end if;
  if work.state in ('termine','annule')
    or (p_event in ('valider','bloquer') and work.state <> 'ouvert')
    or (p_event = 'reprendre' and work.state <> 'bloque') then
    raise exception 'Transition indisponible pour ce statut';
  end if;
  if p_event in ('bloquer','annuler') and reason is null then raise exception 'Indiquez un motif'; end if;
  if length(reason) > 250 then raise exception 'Motif trop long'; end if;

  update public.coordination_cases set
    revision = revision + 1,
    state = case
      when p_event = 'annuler' then 'annule'
      when p_event = 'bloquer' then 'bloque'
      when p_event = 'valider' and work.step_index = cardinality(work.steps) then 'termine'
      else 'ouvert'
    end,
    step_index = case when p_event = 'valider' and work.step_index < cardinality(work.steps)
      then work.step_index + 1 else work.step_index end
  where id = work.id;
  insert into public.coordination_events(case_id, actor_id, event, step_index, reason)
  values (work.id, employee, p_event, work.step_index, reason);
end;
$$;

revoke all on function public.open_coordination_case(uuid,text,text,uuid,date),
  public.advance_coordination_case(uuid,integer,text,text) from public, anon;
grant execute on function public.open_coordination_case(uuid,text,text,uuid,date),
  public.advance_coordination_case(uuid,integer,text,text) to authenticated;
create function public.transfer_coordination_case(p_case uuid, p_revision integer, p_assignee uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  work public.coordination_cases;
  recipient public.profiles;
  employee uuid := auth.uid();
begin
  select * into work from public.coordination_cases
  where id = p_case and clinic_id = public.current_clinic_id()
    and (assigned_to = employee or public.has_role('admin','direction'))
  for update;
  if not found then raise exception 'Dossier indisponible pour ce compte'; end if;
  if p_revision is distinct from work.revision then raise exception 'Le dossier a changé. Rechargez avant de poursuivre'; end if;
  if work.state not in ('ouvert','bloque') then raise exception 'Dossier déjà clôturé'; end if;
  if p_assignee is not distinct from work.assigned_to then return; end if;

  select p.* into recipient from public.profiles p
  join public.departments d on d.id = p.department_id and d.clinic_id = p.clinic_id and d.active
  join public.coordination_service_templates m on m.service_code = d.code and m.workflow_code = work.workflow_code
  where p.id = p_assignee and p.clinic_id = work.clinic_id and p.active;
  if not found then raise exception 'Choisissez un agent actif d’un service associé au workflow'; end if;

  update public.coordination_cases set assigned_to = recipient.id, revision = revision + 1 where id = work.id;
  -- Le nom est conservé avec l'événement en cas de départ de l'agent.
  insert into public.coordination_events(case_id, actor_id, event, step_index, reason)
  values (work.id, employee, 'transfert', work.step_index, recipient.full_name);
end;
$$;

revoke all on function public.transfer_coordination_case(uuid,integer,uuid) from public, anon;
grant execute on function public.transfer_coordination_case(uuid,integer,uuid) to authenticated;
