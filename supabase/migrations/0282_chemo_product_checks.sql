create table public.chemo_product_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  cycle_id uuid not null references public.chemo_cycles(id) on delete cascade,
  status text not null check (status in ('disponible', 'a_confirmer', 'indisponible')),
  note text check (length(note) <= 500),
  checked_by uuid default auth.uid() references public.profiles(id) on delete set null,
  checked_at timestamptz not null default now(),
  check (status = 'disponible' or length(trim(coalesce(note, ''))) >= 3)
);
create index chemo_product_checks_cycle_idx on public.chemo_product_checks(cycle_id, checked_at desc);
alter table public.chemo_product_checks enable row level security;
revoke all on public.chemo_product_checks from public,anon,authenticated;
grant select on public.chemo_product_checks to authenticated;
grant insert (cycle_id, status, note) on public.chemo_product_checks to authenticated;

create policy chemo_product_checks_read on public.chemo_product_checks for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','pharmacie')
  and exists (select 1 from chemo_cycles cy where cy.id = cycle_id and cy.clinic_id = chemo_product_checks.clinic_id)
);
create policy chemo_product_checks_write on public.chemo_product_checks for insert to authenticated with check (
  clinic_id = current_clinic_id() and checked_by = auth.uid() and has_role('admin','pharmacie')
  and exists (select 1 from chemo_cycles cy where cy.id = cycle_id and cy.clinic_id = chemo_product_checks.clinic_id
    and cy.status in ('prescrit','valide_pharmacie'))
  and not exists (select 1 from chemo_day_cases d where d.cycle_id = chemo_product_checks.cycle_id
    and d.clinic_id = chemo_product_checks.clinic_id and (d.prepared_at is not null or d.go_status = 'report'))
);
