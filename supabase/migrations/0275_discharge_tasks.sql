create table public.discharge_tasks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  admission_id uuid not null references public.admissions(id) on delete cascade,
  kind text not null check (kind in ('medicaments','rendez_vous','materiel','social','transport','resultat')),
  summary text not null check (length(trim(summary)) between 3 and 300),
  assignee_id uuid not null references public.profiles(id),
  due_on date not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id),
  outcome text
);
create index discharge_tasks_admission_idx on public.discharge_tasks(admission_id, due_on);
create index discharge_tasks_assignee_idx on public.discharge_tasks(assignee_id, due_on) where closed_at is null;
alter table public.discharge_tasks enable row level security;
revoke all on public.discharge_tasks from public, anon, authenticated;
grant select on public.discharge_tasks to authenticated;
create policy discharge_tasks_read on public.discharge_tasks for select to authenticated using (
  clinic_id = current_clinic_id() and (
    assignee_id = auth.uid() or (
      has_role('admin','medecin','infirmier','accueil')
      and (kind <> 'resultat' or has_role('admin','medecin','infirmier'))
      and exists (
        select 1 from public.admissions a where a.id = admission_id and a.clinic_id = discharge_tasks.clinic_id
          and (staff_scope_wards() is null or a.ward_id = any(staff_scope_wards()))
      )
    )
  )
);

create function public.create_discharge_task(p_admission uuid, p_kind text, p_summary text, p_assignee uuid, p_due date)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  task_id uuid;
  unit_scope uuid[] := staff_scope_wards();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier','accueil'), false) then
    raise exception 'Accès coordination des sorties requis';
  end if;
  if not exists (select 1 from admissions where id = p_admission and clinic_id = c
    and (unit_scope is null or ward_id = any(unit_scope))) then
    raise exception 'Séjour hors de votre périmètre';
  end if;
  if not exists (select 1 from profiles where id = p_assignee and clinic_id = c and active
    and role in ('admin','medecin','infirmier','accueil','pharmacie','secretariat','technique')) then
    raise exception 'Responsable indisponible';
  end if;
  if p_kind = 'resultat' and (
    not has_role('admin','medecin','infirmier') or not exists (
      select 1 from profiles where id = p_assignee and role in ('admin','medecin','infirmier')
    )
  ) then raise exception 'Le suivi des résultats est réservé aux soins'; end if;
  if p_due is null or p_due < current_date then raise exception 'Choisissez une date actuelle ou future'; end if;

  insert into discharge_tasks(clinic_id, admission_id, kind, summary, assignee_id, due_on, created_by)
  values(c, p_admission, p_kind, trim(p_summary), p_assignee, p_due, auth.uid())
  returning id into task_id;
  return task_id;
end $$;

create function public.close_discharge_task(p_task uuid, p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(trim(coalesce(p_outcome, ''))) not between 3 and 300 then
    raise exception 'Documentez la suite donnée';
  end if;
  update discharge_tasks set outcome = trim(p_outcome), closed_at = now(), closed_by = auth.uid()
  where id = p_task and clinic_id = current_clinic_id() and assignee_id = auth.uid() and closed_at is null;
  if not found then raise exception 'Action introuvable, déjà réalisée ou attribuée à un autre agent'; end if;
end $$;

revoke all on function public.create_discharge_task(uuid,text,text,uuid,date),
  public.close_discharge_task(uuid,text) from public,anon;
grant execute on function public.create_discharge_task(uuid,text,text,uuid,date),
  public.close_discharge_task(uuid,text) to authenticated;
create trigger discharge_tasks_audit after insert or update on public.discharge_tasks
for each row execute function public.trg_audit();
