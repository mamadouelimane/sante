create table public.er_discharge_preparations (
  visit_id uuid primary key references public.er_visits(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  documents_ready boolean not null default false,
  instructions text not null check (length(trim(instructions)) between 3 and 1500),
  appointment text check (length(appointment) <= 300),
  transport text check (length(transport) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.er_discharge_preparations enable row level security;
revoke all on public.er_discharge_preparations from public,anon,authenticated;
grant select on public.er_discharge_preparations to authenticated;
create policy er_discharge_preparation_read on public.er_discharge_preparations for select to authenticated using (
  clinic_id=current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from er_visits e where e.id=visit_id and e.clinic_id=er_discharge_preparations.clinic_id
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id=auth.uid()
      or updated_by=auth.uid()))
);
create trigger er_discharge_preparation_audit after insert or update on public.er_discharge_preparations
for each row execute function public.trg_audit();

create function public.save_er_discharge_preparation(p_visit uuid,p_documents boolean,p_instructions text,
  p_appointment text,p_transport text,p_version timestamptz)
returns void language plpgsql security definer set search_path=public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  perform 1 from er_visits e where id=p_visit and clinic_id=c and status <> 'sorti'
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id=auth.uid()) for update;
  if not found then raise exception 'Passage terminé ou hors de votre périmètre'; end if;
  if (select updated_at from er_discharge_preparations where visit_id=p_visit) is distinct from p_version then
    raise exception 'La préparation a changé. Actualisez le dossier.';
  end if;
  insert into er_discharge_preparations(visit_id,clinic_id,documents_ready,instructions,appointment,transport,updated_by)
  values(p_visit,c,coalesce(p_documents,false),trim(p_instructions),nullif(trim(p_appointment),''),nullif(trim(p_transport),''),auth.uid())
  on conflict(visit_id) do update set documents_ready=excluded.documents_ready,instructions=excluded.instructions,
    appointment=excluded.appointment,transport=excluded.transport,updated_at=now(),updated_by=excluded.updated_by;
end $$;
revoke all on function public.save_er_discharge_preparation(uuid,boolean,text,text,text,timestamptz) from public,anon;
grant execute on function public.save_er_discharge_preparation(uuid,boolean,text,text,text,timestamptz) to authenticated;
