-- Lot PRO5 : pointage des présences, comparaison au planning, heures supplémentaires et gardes reportées sur la
-- paie du mois. Majoration et forfait de garde fixés par l'établissement (aucune valeur imposée). Rejouable.
create table if not exists time_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  employee_id uuid not null references employees(id) on delete cascade,
  work_date date not null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  source text not null default 'manuel' check (source in ('manuel','badge','borne')),
  note text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (clock_out is null or clock_out > clock_in),
  check (clock_out is null or clock_out - clock_in <= interval '36 hours')
);
create index if not exists time_entries_e on time_entries (employee_id, work_date);
create table if not exists time_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  overtime_majoration_pct numeric(5,1) check (overtime_majoration_pct between 0 and 300),
  monthly_hours numeric(6,2) check (monthly_hours > 0),
  on_call_flat_amount integer check (on_call_flat_amount >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists time_payroll_exports (
  employee_id uuid not null references employees(id) on delete cascade,
  month date not null,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  payslip_id uuid references payslips(id) on delete set null,
  overtime_hours numeric(6,2) not null,
  on_calls integer not null,
  exported_at timestamptz not null default now(),
  exported_by uuid references profiles(id) on delete set null default auth.uid(),
  primary key (employee_id, month)
);
do $$ declare t text; begin
  foreach t in array array['time_entries','time_settings','time_payroll_exports'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''rh''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- l'agent voit ses pointages et pointe lui-même (arrivée, départ)
drop policy if exists time_entries_self on time_entries;
create policy time_entries_self on time_entries for select using (exists (select 1 from employees e where e.id = employee_id and e.profile_id = auth.uid()));

create or replace function clock_me() returns text
language plpgsql security definer set search_path = public as $$
declare e employees; t time_entries;
begin
  select * into e from employees where profile_id = auth.uid() and status = 'actif';
  if e.id is null then raise exception 'Aucune fiche du personnel rattachée à votre compte'; end if;
  select * into t from time_entries where employee_id = e.id and clock_out is null and clock_in > now() - interval '36 hours' order by clock_in desc limit 1;
  if t.id is null then
    insert into time_entries (clinic_id, employee_id, work_date, clock_in, source, recorded_by) values (e.clinic_id, e.id, (now() at time zone 'Africa/Dakar')::date, now(), 'borne', auth.uid());
    return 'arrivee';
  end if;
  update time_entries set clock_out = now() where id = t.id;
  return 'depart';
end $$;
grant execute on function clock_me() to authenticated;

-- Heures du mois par agent : prévues au planning, pointées, gardes.
create or replace function monthly_time_report(p_month date)
returns table (employee_id uuid, planned_h numeric, worked_h numeric, on_calls integer, open_entries integer)
language sql stable security invoker set search_path = public as $$
  with p as (
    select r.employee_id, sum(s.hours) as h, count(*) filter (where s.on_call) as calls
    from roster_assignments r join shift_types s on s.id = r.shift_type_id
    where r.clinic_id = (select current_clinic_id()) and r.shift_date >= p_month and r.shift_date < (p_month + interval '1 month')::date group by 1
  ), w as (
    select employee_id, sum(extract(epoch from (clock_out - clock_in)) / 3600) filter (where clock_out is not null) as h, count(*) filter (where clock_out is null) as open
    from time_entries where clinic_id = (select current_clinic_id()) and work_date >= p_month and work_date < (p_month + interval '1 month')::date group by 1
  )
  select e.id, round(coalesce(p.h, 0), 2), round(coalesce(w.h, 0), 2), coalesce(p.calls, 0)::int, coalesce(w.open, 0)::int
  from employees e left join p on p.employee_id = e.id left join w on w.employee_id = e.id
  where e.clinic_id = (select current_clinic_id()) and e.status = 'actif' and (p.employee_id is not null or w.employee_id is not null)
$$;
grant execute on function monthly_time_report(date) to authenticated;

-- Démonstration : pointages du mois précédent et du mois en cours calqués sur le planning, quelques dépassements.
create or replace function seed_demo_time(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; extra interval;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from time_entries where clinic_id = p_clinic) then return 0; end if;
  insert into time_settings (clinic_id, overtime_majoration_pct, monthly_hours, on_call_flat_amount) values (p_clinic, 15, 173.33, 15000) on conflict do nothing;
  for r in select ra.employee_id, ra.shift_date, ra.starts_at, ra.ends_at from roster_assignments ra
           where ra.clinic_id = p_clinic and ra.shift_date >= (date_trunc('month', current_date) - interval '1 month')::date and ra.shift_date < current_date and ra.starts_at is not null and ra.ends_at is not null loop
    extra := case when abs(hashtext(r.employee_id::text || r.shift_date)) % 5 = 0 then interval '2 hours' else interval '0' end;
    insert into time_entries (clinic_id, employee_id, work_date, clock_in, clock_out, source)
    values (p_clinic, r.employee_id, r.shift_date, r.starts_at - interval '5 minutes', r.ends_at + extra, 'badge');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_time(uuid) from public, anon, authenticated;
grant execute on function seed_demo_time(uuid) to service_role;
select seed_demo_time(id) from clinics where is_demo;
