-- Lot 169 : rééducation — prescriptions de séances (kinésithérapie, ergothérapie, orthophonie, psychomotricité),
-- série de séances planifiée par thérapeute et plateau, agenda du jour, assiduité. Rejouable.
create table if not exists rehab_prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  plan_id uuid not null references rehab_plans(id) on delete cascade,
  kind text not null check (kind in ('kinesitherapie', 'ergotherapie', 'orthophonie', 'psychomotricite', 'autre')),
  sessions integer not null check (sessions between 1 and 200),
  note text,
  prescribed_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists rehab_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  prescription_id uuid not null references rehab_prescriptions(id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_min integer not null default 30 check (duration_min between 10 and 240),
  therapist_id uuid references profiles(id) on delete set null,
  area text,
  status text not null default 'prevue' check (status in ('prevue', 'faite', 'absent', 'annulee')),
  note text,
  done_by uuid references profiles(id) on delete set null,
  done_at timestamptz
);
create index if not exists rehab_sessions_day on rehab_sessions (clinic_id, scheduled_at);
create index if not exists rehab_sessions_presc on rehab_sessions (prescription_id);
do $$ declare t text; begin
  foreach t in array array['rehab_prescriptions', 'rehab_sessions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Planifie les séances restantes d'une prescription : jours de la semaine choisis (1 = lundi), à heure fixe, à partir d'une date ;
-- refus si le thérapeute est déjà pris sur un créneau
create or replace function rehab_schedule_series(p_presc uuid, p_start date, p_time time, p_weekdays integer[], p_therapist uuid, p_area text, p_duration integer)
returns integer language plpgsql security definer set search_path = public as $$
declare pr rehab_prescriptions; left_n integer; d date; n integer := 0; at timestamptz; who text;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into pr from rehab_prescriptions where id = p_presc and clinic_id = (select current_clinic_id());
  if pr.id is null then raise exception 'Prescription introuvable'; end if;
  if coalesce(array_length(p_weekdays, 1), 0) = 0 then raise exception 'Choisissez au moins un jour'; end if;
  if p_start is null or p_start < current_date or p_time is null then raise exception 'Date ou heure invalide'; end if;
  left_n := pr.sessions - (select count(*) from rehab_sessions where prescription_id = pr.id and status <> 'annulee');
  if left_n <= 0 then raise exception 'Toutes les séances prescrites sont déjà planifiées'; end if;
  d := p_start;
  while n < left_n and d < p_start + 365 loop
    if extract(isodow from d)::int = any (p_weekdays) then
      at := (d + p_time) at time zone 'UTC';
      if p_therapist is not null then
        select p.full_name into who from rehab_sessions s join profiles p on p.id = s.therapist_id where s.therapist_id = p_therapist and s.status = 'prevue'
          and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min)) && tstzrange(at, at + make_interval(mins => coalesce(p_duration, 30))) limit 1;
        if who is not null then raise exception '% est déjà pris le % à %', who, to_char(d, 'DD/MM'), to_char(p_time, 'HH24:MI'); end if;
      end if;
      insert into rehab_sessions (clinic_id, prescription_id, scheduled_at, duration_min, therapist_id, area)
      values (pr.clinic_id, pr.id, at, coalesce(p_duration, 30), p_therapist, nullif(trim(p_area), ''));
      n := n + 1;
    end if;
    d := d + 1;
  end loop;
  return n;
end $$;
revoke all on function rehab_schedule_series(uuid, date, time, integer[], uuid, text, integer) from public, anon;
grant execute on function rehab_schedule_series(uuid, date, time, integer[], uuid, text, integer) to authenticated;
