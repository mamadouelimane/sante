-- Lot 177 : RH — remplacements et échanges de gardes, heures planifiées au-delà de la durée hebdomadaire de référence
-- fixée par l'établissement (vide par défaut : aucune heure supplémentaire calculée). Rejouable.
create table if not exists roster_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  weekly_hours numeric check (weekly_hours between 1 and 80),
  updated_at timestamptz not null default now()
);
create table if not exists roster_swaps (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  assignment_id uuid not null references roster_assignments(id) on delete cascade,
  from_employee_id uuid not null references employees(id) on delete cascade,
  to_employee_id uuid not null references employees(id) on delete cascade,
  kind text not null check (kind in ('remplacement', 'echange')),
  reason text,
  status text not null default 'demande' check (status in ('demande', 'valide', 'refuse')),
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  decided_by uuid references profiles(id) on delete set null, decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_employee_id <> to_employee_id)
);
create unique index if not exists roster_swaps_one_open on roster_swaps (assignment_id) where status = 'demande';
do $$ declare t text; begin
  foreach t in array array['roster_settings', 'roster_swaps'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'',''direction'',''medecin'',''infirmier'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'',''direction'',''medecin'',''infirmier''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Validation par les RH : le poste passe au remplaçant (contrôles : pas déjà de poste ce jour-là, pas en congé)
create or replace function roster_swap_decide(p_swap uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare s roster_swaps; a roster_assignments;
begin
  if not has_role('admin', 'rh', 'direction') then raise exception 'Validation réservée aux ressources humaines'; end if;
  select * into s from roster_swaps where id = p_swap and clinic_id = (select current_clinic_id()) for update;
  if s.id is null or s.status <> 'demande' then raise exception 'Demande introuvable ou déjà traitée'; end if;
  if p_accept then
    select * into a from roster_assignments where id = s.assignment_id for update;
    if exists (select 1 from roster_assignments where employee_id = s.to_employee_id and shift_date = a.shift_date and id <> a.id) then
      raise exception 'Le remplaçant a déjà un poste ce jour-là'; end if;
    if exists (select 1 from leaves where employee_id = s.to_employee_id and status = 'approuve' and a.shift_date between start_date and end_date) then
      raise exception 'Le remplaçant est en congé ce jour-là'; end if;
    update roster_assignments set employee_id = s.to_employee_id, note = trim(coalesce(note, '') || ' ' || case s.kind when 'echange' then 'Échange' else 'Remplacement' end) where id = a.id;
  end if;
  update roster_swaps set status = case when p_accept then 'valide' else 'refuse' end, decided_by = auth.uid(), decided_at = now() where id = s.id;
end $$;
revoke all on function roster_swap_decide(uuid, boolean) from public, anon;
grant execute on function roster_swap_decide(uuid, boolean) to authenticated;
