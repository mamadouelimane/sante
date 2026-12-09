create index if not exists admission_commitments_owner_open
  on public.admission_commitments(owner_id, due_on, id) where completed_at is null;
create index if not exists admission_commitments_owner_closed
  on public.admission_commitments(owner_id, completed_at desc, id) where completed_at is not null;
