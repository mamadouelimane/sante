create table public.mh_followup_contacts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  followup_id uuid not null references public.mh_followups(id) on delete cascade,
  channel text not null check (channel in ('appel','message','entretien')),
  recipient text not null check (recipient in ('patient','personne_autorisee')),
  outcome text not null check (outcome in ('joint','injoignable','rendez_vous_pris','refus')),
  next_attempt date,
  recorded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  recorded_at timestamptz not null default now(),
  check (next_attempt is null or next_attempt >= (recorded_at at time zone 'Africa/Dakar')::date)
);
create index mh_followup_contacts_latest on public.mh_followup_contacts(followup_id, recorded_at desc);
alter table public.mh_followup_contacts enable row level security;
revoke all on public.mh_followup_contacts from public,anon,authenticated;
grant select on public.mh_followup_contacts to authenticated;
grant insert (followup_id, channel, recipient, outcome, next_attempt) on public.mh_followup_contacts to authenticated;

create policy mh_followup_contacts_read on public.mh_followup_contacts for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (
    select 1 from public.mh_followups f join public.patients p on p.id = f.patient_id
    where f.id = followup_id and f.clinic_id = mh_followup_contacts.clinic_id and p.clinic_id = f.clinic_id
      and (f.clinician_id = auth.uid() or has_role('admin'))
  )
);
create policy mh_followup_contacts_insert on public.mh_followup_contacts for insert to authenticated with check (
  clinic_id = current_clinic_id() and recorded_by = auth.uid() and has_role('admin','medecin','infirmier')
  and exists (
    select 1 from public.mh_followups f join public.patients p on p.id = f.patient_id
    where f.id = followup_id and f.clinic_id = mh_followup_contacts.clinic_id and p.clinic_id = f.clinic_id
      and f.status in ('actif','perdu_de_vue') and (f.clinician_id = auth.uid() or has_role('admin'))
  )
);
