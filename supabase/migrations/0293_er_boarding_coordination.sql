create table public.er_boarding_plans (
  visit_id uuid primary key references public.er_visits(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  assigned_to uuid references public.profiles(id) on delete set null,
  block_reason text not null check (block_reason in ('lit','nettoyage','transport','accueil_unite','autre')),
  surveillance text not null check (length(trim(surveillance)) between 3 and 500),
  review_at timestamptz not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.er_boarding_plans enable row level security;
revoke all on public.er_boarding_plans from public,anon,authenticated;
grant select on public.er_boarding_plans to authenticated;
create policy er_boarding_plan_read on public.er_boarding_plans for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from er_visits e where e.id = visit_id and e.clinic_id = er_boarding_plans.clinic_id
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id = auth.uid() or assigned_to = auth.uid()))
);
create trigger er_boarding_plans_audit after insert or update on public.er_boarding_plans
for each row execute function public.trg_audit();

create function public.save_er_boarding_plan(p_visit uuid,p_assigned uuid,p_block text,
  p_surveillance text,p_minutes integer,p_version timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  if p_minutes is null or p_minutes not between 1 and 1440 then raise exception 'Délai de réévaluation invalide'; end if;
  perform 1 from er_visits e where e.id = p_visit and e.clinic_id = c and e.decision_at is not null
    and (e.status <> 'sorti' or (e.ward_handoff_started_at is not null and e.ward_handoff_received_at is null
      and exists (select 1 from admissions a where a.id=e.admission_id and a.clinic_id=c and a.status='en_cours')))
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id = auth.uid()
      or exists (select 1 from er_boarding_plans b where b.visit_id=e.id and b.clinic_id=c and b.assigned_to=auth.uid()))
    for update of e;
  if not found then raise exception 'Attente de transfert terminée ou hors périmètre'; end if;
  if not exists(select 1 from profiles where id=p_assigned and clinic_id=c and active
    and role in ('admin','medecin','infirmier')) then raise exception 'Responsable indisponible'; end if;
  if (select updated_at from er_boarding_plans where visit_id=p_visit) is distinct from p_version then
    raise exception 'Plan modifié. Actualisez la fiche.';
  end if;
  insert into er_boarding_plans(visit_id,clinic_id,assigned_to,block_reason,surveillance,review_at,updated_by)
  values(p_visit,c,p_assigned,p_block,trim(p_surveillance),now()+make_interval(mins=>p_minutes),auth.uid())
  on conflict(visit_id) do update set assigned_to=excluded.assigned_to,block_reason=excluded.block_reason,
    surveillance=excluded.surveillance,review_at=excluded.review_at,updated_at=now(),updated_by=excluded.updated_by;
end $$;
revoke all on function public.save_er_boarding_plan(uuid,uuid,text,text,integer,timestamptz) from public,anon;
grant execute on function public.save_er_boarding_plan(uuid,uuid,text,text,integer,timestamptz) to authenticated;
