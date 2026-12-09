create table public.specialty_followup_contacts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  exam_id uuid not null references public.specialty_exams(id) on delete cascade,
  outcome text not null check (outcome in ('joint','injoignable','rendez_vous_pris','refus')),
  next_attempt date,
  recorded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now(),
  check (next_attempt is null or next_attempt >= (recorded_at at time zone 'Africa/Dakar')::date)
);
create index specialty_followup_contacts_exam_idx on public.specialty_followup_contacts(exam_id, recorded_at desc);
alter table public.specialty_followup_contacts enable row level security;
revoke all on public.specialty_followup_contacts from public,anon,authenticated;
grant select on public.specialty_followup_contacts to authenticated;
grant insert (exam_id,outcome,next_attempt) on public.specialty_followup_contacts to authenticated;

create policy specialty_followup_contact_read on public.specialty_followup_contacts for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from specialty_exams e join patients p on p.id = e.patient_id
    where e.id = exam_id and e.clinic_id = specialty_followup_contacts.clinic_id and p.clinic_id = e.clinic_id)
);
create policy specialty_followup_contact_add on public.specialty_followup_contacts for insert to authenticated with check (
  clinic_id = current_clinic_id() and recorded_by = auth.uid() and has_role('admin','medecin','infirmier')
  and exists (select 1 from specialty_exams e join patients p on p.id = e.patient_id
    where e.id = exam_id and e.clinic_id = specialty_followup_contacts.clinic_id and p.clinic_id = e.clinic_id
    and exists (select 1 from specialty_due(30, p.id) d where d.exam_id = e.id))
);
