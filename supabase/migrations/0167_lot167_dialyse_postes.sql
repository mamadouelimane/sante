-- Lot 167 : dialyse — générateurs (postes), plan des postes par jour et par série, isolement des porteurs de l'AgHBs,
-- générateur reporté sur les séances, séances manquées et rattrapages. Rejouable.
create table if not exists dialysis_machines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (length(code) between 1 and 20),
  room text,
  isolation boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);
create table if not exists dialysis_machine_slots (
  machine_id uuid not null references dialysis_machines(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  weekday integer not null check (weekday between 1 and 7),
  shift text not null check (shift in ('matin', 'apres_midi', 'soir')),
  enrollment_id uuid not null references dialysis_patients(id) on delete cascade,
  primary key (machine_id, weekday, shift),
  unique (enrollment_id, weekday)
);
do $$ declare t text; begin
  foreach t in array array['dialysis_machines', 'dialysis_machine_slots'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Placement d'un patient sur un générateur pour tous ses jours de dialyse, à sa série ; porteur de l'AgHBs → générateur dédié
create or replace function dialysis_assign_machine(p_enrollment uuid, p_machine uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e dialysis_patients; m dialysis_machines; d integer; who text;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into e from dialysis_patients where id = p_enrollment and clinic_id = (select current_clinic_id()) and active;
  if e.id is null then raise exception 'Patient non inscrit'; end if;
  select * into m from dialysis_machines where id = p_machine and clinic_id = e.clinic_id and active;
  if m.id is null then raise exception 'Générateur introuvable ou hors service'; end if;
  if e.hbsag = 'positif' and not m.isolation then raise exception 'Patient porteur de l''AgHBs : générateur dédié (isolement) obligatoire'; end if;
  if m.isolation and coalesce(e.hbsag, '') <> 'positif' then raise exception 'Générateur réservé aux porteurs de l''AgHBs'; end if;
  delete from dialysis_machine_slots where enrollment_id = e.id;
  foreach d in array e.days loop
    select p.first_name || ' ' || p.last_name into who from dialysis_machine_slots s join dialysis_patients x on x.id = s.enrollment_id join patients p on p.id = x.patient_id
     where s.machine_id = m.id and s.weekday = d and s.shift = e.shift;
    if who is not null then raise exception 'Générateur % déjà occupé (jour %, %) par %', m.code, d, replace(e.shift, '_', '-'), who; end if;
    insert into dialysis_machine_slots (machine_id, clinic_id, weekday, shift, enrollment_id) values (m.id, e.clinic_id, d, e.shift, e.id);
  end loop;
end $$;
revoke all on function dialysis_assign_machine(uuid, uuid) from public, anon;
grant execute on function dialysis_assign_machine(uuid, uuid) to authenticated;

-- Le générateur du plan est reporté sur la séance créée sans générateur
create or replace function dialysis_sessions_machine() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.machine is null then
    select m.code into new.machine from dialysis_machine_slots s join dialysis_machines m on m.id = s.machine_id
     where s.enrollment_id = new.enrollment_id and s.weekday = extract(isodow from new.day)::int and s.shift = new.shift;
  end if;
  return new;
end $$;
drop trigger if exists dialysis_sessions_machine on dialysis_sessions;
create trigger dialysis_sessions_machine before insert on dialysis_sessions for each row execute function dialysis_sessions_machine();

-- Rattrapage d'une séance manquée : nouvelle séance prévue, un seul rattrapage par séance manquée (repéré par l'incident)
create or replace function dialysis_makeup(p_session uuid, p_day date, p_shift text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s dialysis_sessions; v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into s from dialysis_sessions where id = p_session and clinic_id = (select current_clinic_id());
  if s.id is null or s.status <> 'absent' then raise exception 'Séance manquée introuvable'; end if;
  if p_day is null or p_day < current_date then raise exception 'Date de rattrapage invalide'; end if;
  if exists (select 1 from dialysis_sessions where enrollment_id = s.enrollment_id and incidents = 'Rattrapage de la séance du ' || to_char(s.day, 'DD/MM/YYYY')) then
    raise exception 'Rattrapage déjà programmé'; end if;
  insert into dialysis_sessions (clinic_id, enrollment_id, patient_id, day, shift, incidents)
  values (s.clinic_id, s.enrollment_id, s.patient_id, p_day, coalesce(p_shift, s.shift), 'Rattrapage de la séance du ' || to_char(s.day, 'DD/MM/YYYY'))
  returning id into v;
  return v;
exception when unique_violation then raise exception 'Le patient a déjà une séance ce jour-là';
end $$;
revoke all on function dialysis_makeup(uuid, date, text) from public, anon;
grant execute on function dialysis_makeup(uuid, date, text) to authenticated;
