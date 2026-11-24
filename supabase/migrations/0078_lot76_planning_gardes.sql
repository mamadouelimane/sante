-- Lot 76 : planning des équipes et des gardes.
-- Types de poste (matin, après-midi, nuit, garde de 24 h, astreinte), affectations par jour, effectif minimal
-- par service et par poste, contrôles : congé approuvé, chevauchement, repos d'au moins 11 h entre deux postes
-- (dérogation motivée possible), alerte au-delà de 48 h travaillées sur 7 jours.

create table if not exists shift_types (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (code ~ '^[A-Z0-9]{1,3}$'),
  label text not null,
  start_time time not null,
  hours numeric not null check (hours > 0 and hours <= 24),
  on_call boolean not null default false,          -- astreinte : joignable, ne compte pas dans le temps de travail
  color text not null default '#e7f1fb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  active boolean not null default true,
  unique (clinic_id, code)
);

create table if not exists roster_assignments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  employee_id uuid not null references employees(id) on delete cascade,
  department_id uuid references departments(id) on delete set null,
  shift_type_id uuid not null references shift_types(id) on delete restrict,
  shift_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text,
  forced_reason text,                               -- dérogation au repos de 11 h
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (employee_id, shift_date, shift_type_id),
  check (ends_at > starts_at)
);
create index if not exists roster_assignments_dept_day on roster_assignments(clinic_id, department_id, shift_date);
create index if not exists roster_assignments_emp on roster_assignments(employee_id, starts_at);

create table if not exists staffing_needs (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  department_id uuid not null references departments(id) on delete cascade,
  shift_type_id uuid not null references shift_types(id) on delete cascade,
  min_count int not null check (min_count between 0 and 50),
  primary key (department_id, shift_type_id)
);

do $$ declare t text; begin
  foreach t in array array['shift_types', 'roster_assignments', 'staffing_needs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id())', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
  end loop;
end $$;
create trigger shift_types_audit after insert or update or delete on shift_types for each row execute function trg_audit();
create trigger roster_assignments_audit after insert or update or delete on roster_assignments for each row execute function trg_audit();

create or replace function planner_guard() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin', 'rh', 'direction') then raise exception 'Réservé aux ressources humaines et à la direction'; end if;
end $$;

-- Postes par défaut (à adapter) : créés à la première ouverture du planning.
create or replace function seed_shift_types() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform planner_guard();
  insert into shift_types(clinic_id, code, label, start_time, hours, on_call, color) values
    (current_clinic_id(), 'M', 'Matin', '07:00', 7, false, '#f9eeda'),
    (current_clinic_id(), 'S', 'Après-midi', '14:00', 7, false, '#e5f4e4'),
    (current_clinic_id(), 'N', 'Nuit', '21:00', 10, false, '#efedff'),
    (current_clinic_id(), 'J', 'Journée', '08:00', 8, false, '#e7f1fb'),
    (current_clinic_id(), 'G', 'Garde 24 h', '08:00', 24, false, '#fbebeb'),
    (current_clinic_id(), 'A', 'Astreinte', '18:00', 14, true, '#f0efec')
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function save_shift_type(p_code text, p_label text, p_start time, p_hours numeric, p_on_call boolean, p_color text, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform planner_guard();
  insert into shift_types(clinic_id, code, label, start_time, hours, on_call, color, active)
  values (current_clinic_id(), upper(trim(p_code)), trim(p_label), p_start, p_hours, coalesce(p_on_call, false), coalesce(p_color, '#e7f1fb'), coalesce(p_active, true))
  on conflict (clinic_id, code) do update set label = excluded.label, start_time = excluded.start_time, hours = excluded.hours, on_call = excluded.on_call,
    color = excluded.color, active = excluded.active;
end $$;

create or replace function set_staffing_need(p_department uuid, p_shift uuid, p_min int) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform planner_guard();
  if not exists (select 1 from departments where id = p_department and clinic_id = current_clinic_id()) then raise exception 'Service introuvable'; end if;
  if coalesce(p_min, 0) = 0 then delete from staffing_needs where department_id = p_department and shift_type_id = p_shift;
  else insert into staffing_needs(clinic_id, department_id, shift_type_id, min_count) values (current_clinic_id(), p_department, p_shift, p_min)
       on conflict (department_id, shift_type_id) do update set min_count = excluded.min_count; end if;
end $$;

-- Affectation avec contrôles. Renvoie l'identifiant et les avertissements non bloquants.
create or replace function assign_shift(p_employee uuid, p_date date, p_shift uuid, p_department uuid, p_note text, p_force_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e employees; s shift_types; v_start timestamptz; v_end timestamptz; v_id uuid; v_prev roster_assignments; v_next roster_assignments;
        v_hours numeric; v_warn text[] := '{}'; v_rest numeric;
begin
  perform planner_guard();
  select * into e from employees where id = p_employee and clinic_id = current_clinic_id();
  if e.id is null then raise exception 'Agent introuvable'; end if;
  if e.status <> 'actif' then raise exception 'Agent inactif'; end if;
  select * into s from shift_types where id = p_shift and clinic_id = current_clinic_id() and active;
  if s.id is null then raise exception 'Type de poste introuvable'; end if;
  v_start := (p_date + s.start_time) at time zone 'Africa/Dakar';
  v_end := v_start + make_interval(mins => (s.hours * 60)::int);
  if exists (select 1 from leaves where employee_id = e.id and status = 'approuve' and p_date between start_date and end_date) then
    raise exception '% % est en congé approuvé le %', e.first_name, e.last_name, to_char(p_date, 'DD/MM/YYYY');
  end if;
  if not s.on_call and exists (select 1 from roster_assignments r join shift_types t on t.id = r.shift_type_id
       where r.employee_id = e.id and not t.on_call and tstzrange(r.starts_at, r.ends_at) && tstzrange(v_start, v_end)) then
    raise exception 'Chevauchement avec un autre poste de % %', e.first_name, e.last_name;
  end if;
  if not s.on_call then
    select r.* into v_prev from roster_assignments r join shift_types t on t.id = r.shift_type_id
     where r.employee_id = e.id and not t.on_call and r.ends_at <= v_start order by r.ends_at desc limit 1;
    select r.* into v_next from roster_assignments r join shift_types t on t.id = r.shift_type_id
     where r.employee_id = e.id and not t.on_call and r.starts_at >= v_end order by r.starts_at limit 1;
    v_rest := least(coalesce(extract(epoch from v_start - v_prev.ends_at) / 3600, 99), coalesce(extract(epoch from v_next.starts_at - v_end) / 3600, 99));
    if v_rest < 11 and coalesce(trim(p_force_reason), '') = '' then
      raise exception 'Repos insuffisant : % h entre deux postes (11 h au moins). Indiquez un motif de dérogation pour confirmer.', round(v_rest, 1);
    end if;
  end if;
  insert into roster_assignments(clinic_id, employee_id, department_id, shift_type_id, shift_date, starts_at, ends_at, note, forced_reason)
  values (e.clinic_id, e.id, coalesce(p_department, e.department_id), s.id, p_date, v_start, v_end, nullif(trim(p_note), ''),
          case when v_rest < 11 then nullif(trim(p_force_reason), '') end)
  returning id into v_id;
  -- heures de la semaine civile (lundi au dimanche) du poste ; un poste de nuit compte entièrement dans la semaine où il commence
  select coalesce(sum(r_h), 0) into v_hours from (
    select extract(epoch from (r.ends_at - r.starts_at)) / 3600 as r_h
      from roster_assignments r join shift_types t on t.id = r.shift_type_id
     where r.employee_id = e.id and not t.on_call and r.shift_date between p_date - (extract(isodow from p_date)::int - 1) and p_date + (7 - extract(isodow from p_date)::int)) x;
  if v_hours > 48 then v_warn := v_warn || format('%s h de travail dans la semaine (48 h au plus)', round(v_hours)); end if;
  if v_rest < 11 then v_warn := v_warn || format('Dérogation au repos de 11 h (%s h) : %s', round(v_rest, 1), trim(p_force_reason)); end if;
  return jsonb_build_object('id', v_id, 'warnings', to_jsonb(v_warn));
exception when unique_violation then raise exception 'Ce poste est déjà attribué à cet agent ce jour-là';
end $$;

create or replace function remove_shift(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform planner_guard();
  delete from roster_assignments where id = p_id and clinic_id = current_clinic_id();
  if not found then raise exception 'Affectation introuvable'; end if;
end $$;

-- Recopie une semaine (lundi → lundi) d'un service ; les affectations en conflit sont ignorées et comptées.
create or replace function copy_roster_week(p_department uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; ok int := 0; ko int := 0;
begin
  perform planner_guard();
  if extract(isodow from p_from) <> 1 or extract(isodow from p_to) <> 1 then raise exception 'Les semaines commencent un lundi'; end if;
  for r in select * from roster_assignments where clinic_id = current_clinic_id() and department_id = p_department and shift_date between p_from and p_from + 6 loop
    begin
      perform assign_shift(r.employee_id, r.shift_date + (p_to - p_from), r.shift_type_id, r.department_id, r.note, null);
      ok := ok + 1;
    exception when others then ko := ko + 1;
    end;
  end loop;
  return jsonb_build_object('copiees', ok, 'ignorees', ko);
end $$;

revoke all on function planner_guard(), seed_shift_types(), save_shift_type(text, text, time, numeric, boolean, text, boolean), set_staffing_need(uuid, uuid, int),
  assign_shift(uuid, date, uuid, uuid, text, text), remove_shift(uuid), copy_roster_week(uuid, date, date) from public, anon;
grant execute on function planner_guard(), seed_shift_types(), save_shift_type(text, text, time, numeric, boolean, text, boolean), set_staffing_need(uuid, uuid, int),
  assign_shift(uuid, date, uuid, uuid, text, text), remove_shift(uuid), copy_roster_week(uuid, date, date) to authenticated, service_role;

-- « Qui est de garde ? » : ouvert à tout le personnel ; n'expose que le nom, la fonction et le téléphone des agents planifiés
-- (la fiche du personnel reste réservée aux ressources humaines).
create or replace function on_duty(p_from timestamptz, p_to timestamptz)
returns table(id uuid, starts_at timestamptz, ends_at timestamptz, department text, code text, label text, on_call boolean, color text,
              first_name text, last_name text, job_title text, phone text)
language sql stable security definer set search_path = public as $$
  select r.id, r.starts_at, r.ends_at, d.name, t.code, t.label, t.on_call, t.color, e.first_name, e.last_name, e.job_title, e.phone
    from roster_assignments r
    join shift_types t on t.id = r.shift_type_id
    join employees e on e.id = r.employee_id
    left join departments d on d.id = r.department_id
   where r.clinic_id = current_clinic_id() and auth.uid() is not null
     and r.starts_at < p_to and r.ends_at > p_from
     and p_to - p_from <= interval '2 days'
   order by d.name, r.starts_at
$$;
revoke all on function on_duty(timestamptz, timestamptz) from public, anon;
grant execute on function on_duty(timestamptz, timestamptz) to authenticated, service_role;
