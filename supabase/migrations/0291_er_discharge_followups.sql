create table public.er_discharge_followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  visit_id uuid not null references public.er_visits(id) on delete cascade,
  subject text not null check (length(trim(subject)) between 3 and 250),
  assigned_to uuid not null references public.profiles(id),
  due_on date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index er_discharge_followups_visit on public.er_discharge_followups(visit_id,due_on);
create table public.er_discharge_contacts (
  id uuid primary key default gen_random_uuid(),
  followup_id uuid not null references public.er_discharge_followups(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  noted_at timestamptz not null default now(),
  outcome text not null check (outcome in ('resultat_attendu','injoignable','joint','suivi_termine')),
  note text not null check (length(trim(note)) between 3 and 500)
);
create index er_discharge_contacts_followup on public.er_discharge_contacts(followup_id,noted_at desc);
alter table public.er_discharge_followups enable row level security;
alter table public.er_discharge_contacts enable row level security;
revoke all on public.er_discharge_followups,public.er_discharge_contacts from public,anon,authenticated;
grant select on public.er_discharge_followups,public.er_discharge_contacts to authenticated;
create policy er_discharge_followups_read on public.er_discharge_followups for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and (assigned_to = auth.uid() or created_by = auth.uid() or has_role('admin'))
);
create policy er_discharge_contacts_read on public.er_discharge_contacts for select to authenticated using (
  exists (select 1 from er_discharge_followups f where f.id = followup_id)
);

create function public.create_er_discharge_followup(p_visit uuid,p_subject text,p_assigned uuid,p_due date)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  if not exists(select 1 from er_visits e where e.id = p_visit and e.clinic_id = c
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id = auth.uid())) then
    raise exception 'Passage hors de votre périmètre';
  end if;
  if not exists(select 1 from profiles where id = p_assigned and clinic_id = c and active
    and role in ('admin','medecin','infirmier')) then raise exception 'Responsable indisponible'; end if;
  if p_due is null or p_due < current_date then raise exception 'Choisissez une échéance actuelle ou future'; end if;
  insert into er_discharge_followups(clinic_id,visit_id,subject,assigned_to,due_on,created_by)
  values(c,p_visit,trim(p_subject),p_assigned,p_due,auth.uid());
end $$;

create function public.record_er_discharge_contact(p_visit uuid,p_task uuid,p_outcome text,p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare task er_discharge_followups;
begin
  if not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  select * into task from er_discharge_followups f where f.id = p_task and f.visit_id = p_visit
    and f.clinic_id = current_clinic_id() and (f.assigned_to = auth.uid() or has_role('admin'))
    and f.closed_at is null for update;
  if not found then raise exception 'Action inaccessible ou terminée'; end if;
  insert into er_discharge_contacts(followup_id,author_id,outcome,note) values(task.id,auth.uid(),p_outcome,trim(p_note));
  if p_outcome = 'suivi_termine' then update er_discharge_followups set closed_at = now() where id = task.id; end if;
end $$;
revoke all on function public.create_er_discharge_followup(uuid,text,uuid,date), public.record_er_discharge_contact(uuid,uuid,text,text) from public,anon;
grant execute on function public.create_er_discharge_followup(uuid,text,uuid,date), public.record_er_discharge_contact(uuid,uuid,text,text) to authenticated;
