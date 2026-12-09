create table public.admission_commitments (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references public.admissions(id) on delete cascade,
  category text not null check (category in ('sortie','resultat','transport','suivi')),
  title text not null check (length(trim(title)) between 3 and 160),
  due_on date not null,
  owner_id uuid not null references public.profiles(id),
  created_by uuid not null default auth.uid() references public.profiles(id),
  completed_at timestamptz,
  completed_by uuid references public.profiles(id),
  evidence text check (length(trim(evidence)) between 3 and 500)
);
create index admission_commitments_admission on public.admission_commitments(admission_id, due_on);
alter table public.admission_commitments enable row level security;
revoke all on public.admission_commitments from anon, authenticated;
grant select, insert on public.admission_commitments to authenticated;
create policy admission_commitments_read on public.admission_commitments for select to authenticated using (
  has_role('admin','medecin','infirmier','direction') and exists (
    select 1 from public.admissions a where a.id = admission_id and a.clinic_id = current_clinic_id()
  )
);
create policy admission_commitments_create on public.admission_commitments for insert to authenticated with check (
  has_role('admin','medecin','infirmier') and created_by = auth.uid()
  and completed_at is null and completed_by is null and evidence is null
  and exists (select 1 from public.admissions a where a.id = admission_id and a.clinic_id = current_clinic_id())
  and exists (select 1 from public.profiles p where p.id = owner_id and p.active and p.clinic_id = current_clinic_id()
    and (p.role in ('admin','medecin','infirmier') or p.extra_roles && array['admin','medecin','infirmier']::staff_role[]))
);
grant update (completed_at, completed_by, evidence) on public.admission_commitments to authenticated;
create policy admission_commitments_finish on public.admission_commitments for update to authenticated using (
  completed_at is null and (owner_id = auth.uid() or has_role('admin'))
  and exists (select 1 from public.admissions a where a.id = admission_id and a.clinic_id = current_clinic_id())
) with check (
  completed_at is not null and completed_by = auth.uid() and evidence is not null
  and exists (select 1 from public.admissions a where a.id = admission_id and a.clinic_id = current_clinic_id())
);
