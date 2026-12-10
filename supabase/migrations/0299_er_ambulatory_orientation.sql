create table public.er_ambulatory_orientations (
  visit_id uuid primary key references public.er_visits(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  destination text not null check (length(trim(destination)) between 2 and 150),
  protocol_reference text not null check (length(trim(protocol_reference)) between 3 and 150),
  eligibility_note text not null check (length(trim(eligibility_note)) between 3 and 500),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz not null default now()
);
alter table public.er_ambulatory_orientations enable row level security;
revoke all on public.er_ambulatory_orientations from public,anon,authenticated;
grant select on public.er_ambulatory_orientations to authenticated;
create policy er_ambulatory_orientations_read on public.er_ambulatory_orientations for select to authenticated using (
  clinic_id=current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from er_visits e where e.id=visit_id and e.clinic_id=er_ambulatory_orientations.clinic_id
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id=auth.uid() or reviewed_by=auth.uid()))
);
create trigger er_ambulatory_orientation_audit after insert or update on public.er_ambulatory_orientations
for each row execute function public.trg_audit();

create function public.record_er_ambulatory_orientation(p_visit uuid,p_destination text,p_protocol text,
  p_eligibility text,p_version timestamptz)
returns void language plpgsql security definer set search_path=public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('medecin'),false) then raise exception 'Décision réservée au médecin'; end if;
  perform 1 from er_visits e where id=p_visit and clinic_id=c and status in ('en_soins','observation')
    and seen_at is not null and decision_at is null and admission_id is null
    and (staff_scope_wards() is null or patient_in_scope(e.patient_id) or e.doctor_id=auth.uid()) for update;
  if not found then raise exception 'Passage non disponible pour une orientation ambulatoire'; end if;
  if (select reviewed_at from er_ambulatory_orientations where visit_id=p_visit) is distinct from p_version then
    raise exception 'La décision a changé. Actualisez le dossier.';
  end if;
  insert into er_ambulatory_orientations(visit_id,clinic_id,destination,protocol_reference,eligibility_note,reviewed_by)
  values(p_visit,c,trim(p_destination),trim(p_protocol),trim(p_eligibility),auth.uid())
  on conflict(visit_id) do update set destination=excluded.destination,protocol_reference=excluded.protocol_reference,
    eligibility_note=excluded.eligibility_note,reviewed_by=excluded.reviewed_by,reviewed_at=now();
end $$;
revoke all on function public.record_er_ambulatory_orientation(uuid,text,text,text,timestamptz) from public,anon;
grant execute on function public.record_er_ambulatory_orientation(uuid,text,text,text,timestamptz) to authenticated;
