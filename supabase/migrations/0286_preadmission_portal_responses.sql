create table public.preadmission_portal_responses (
  pre_admission_id uuid primary key references public.pre_admissions(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  identity_document_ready boolean not null,
  coverage_document_ready boolean not null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null
);
alter table public.preadmission_portal_responses enable row level security;
revoke all on public.preadmission_portal_responses from public,anon,authenticated;
grant select on public.preadmission_portal_responses to authenticated,service_role;
create policy preadmission_portal_read on public.preadmission_portal_responses for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')
  and exists (select 1 from pre_admissions p
    where p.id = pre_admission_id and p.clinic_id = preadmission_portal_responses.clinic_id)
);

create function public.submit_preadmission_portal(p_id uuid,p_patient uuid,p_clinic uuid,p_identity boolean,p_coverage boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from pre_admissions where id = p_id and patient_id = p_patient and clinic_id = p_clinic
    and status in ('prevue','prete') for update;
  if not found then raise exception 'Venue indisponible'; end if;
  insert into preadmission_portal_responses(pre_admission_id,clinic_id,identity_document_ready,coverage_document_ready)
  values(p_id,p_clinic,p_identity,p_coverage)
  on conflict(pre_admission_id) do update set identity_document_ready = excluded.identity_document_ready,
    coverage_document_ready = excluded.coverage_document_ready, submitted_at = now()
  where preadmission_portal_responses.reviewed_at is null;
  if not found then raise exception 'Déclaration déjà examinée'; end if;
end $$;
revoke all on function public.submit_preadmission_portal(uuid,uuid,uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.submit_preadmission_portal(uuid,uuid,uuid,boolean,boolean) to service_role;

create function public.review_preadmission_portal(p_id uuid,p_revision timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier','accueil'),false) then
    raise exception 'Accès préadmission requis';
  end if;
  perform 1 from pre_admissions p join patients a on a.id = p.patient_id and a.clinic_id = c
  where p.id = p_id and p.clinic_id = c and p.status in ('prevue','prete')
    and (staff_scope_wards() is null or coalesce(p.ward_id = any(staff_scope_wards()),false)
      or patient_in_scope(a.id)) for update of p;
  if not found then raise exception 'Venue indisponible dans votre périmètre'; end if;
  update preadmission_portal_responses set reviewed_at = now(), reviewed_by = auth.uid()
  where pre_admission_id = p_id and clinic_id = c and submitted_at = p_revision and reviewed_at is null;
  if not found then raise exception 'Déclaration modifiée ou déjà examinée. Actualisez le dossier.'; end if;
end $$;
revoke all on function public.review_preadmission_portal(uuid,timestamptz) from public,anon;
grant execute on function public.review_preadmission_portal(uuid,timestamptz) to authenticated;
