-- Lot 35 : laboratoire — contrôle qualité interne (Levey-Jennings, règles de Westgard)
-- et codage LOINC des paramètres (stocké dans lab_tests.parameters, champ « loinc »).

-- ---------------------------------------------------------------- matériaux de contrôle
create table if not exists lab_qc_materials (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  test_id uuid not null references lab_tests(id) on delete cascade,
  parameter text not null check (length(trim(parameter)) between 1 and 120),
  level text not null check (level in ('bas', 'normal', 'haut')),
  name text not null check (length(trim(name)) between 2 and 160),
  lot text not null check (length(trim(lot)) between 1 and 60),
  expires_on date,
  target_mean numeric not null,
  target_sd numeric not null check (target_sd > 0),
  unit text,
  analyzer text,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, test_id, parameter, level, lot)
);
create index if not exists lab_qc_materials_test on lab_qc_materials(clinic_id, test_id) where active;

create table if not exists lab_qc_runs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  material_id uuid not null references lab_qc_materials(id) on delete cascade,
  value numeric not null,
  z numeric,
  rules text[] not null default '{}',
  status text not null default 'accepte' check (status in ('accepte', 'alerte', 'rejete')),
  run_at timestamptz not null default now(),
  analyzer text,
  corrective_action text,
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists lab_qc_runs_material on lab_qc_runs(material_id, run_at desc);
create index if not exists lab_qc_runs_clinic on lab_qc_runs(clinic_id, run_at desc);

alter table lab_qc_materials enable row level security;
alter table lab_qc_runs enable row level security;
drop policy if exists lab_qc_materials_select on lab_qc_materials;
drop policy if exists lab_qc_materials_insert on lab_qc_materials;
drop policy if exists lab_qc_materials_update on lab_qc_materials;
create policy lab_qc_materials_select on lab_qc_materials for select using (clinic_id = current_clinic_id() and has_role('admin','labo','direction','qualite','medecin'));
create policy lab_qc_materials_insert on lab_qc_materials for insert with check (clinic_id = current_clinic_id() and has_role('admin','labo')
  and exists (select 1 from lab_tests t where t.id = test_id and t.clinic_id = current_clinic_id()));
create policy lab_qc_materials_update on lab_qc_materials for update using (clinic_id = current_clinic_id() and has_role('admin','labo')) with check (clinic_id = current_clinic_id());
drop policy if exists lab_qc_runs_select on lab_qc_runs;
drop policy if exists lab_qc_runs_insert on lab_qc_runs;
drop policy if exists lab_qc_runs_update on lab_qc_runs;
create policy lab_qc_runs_select on lab_qc_runs for select using (clinic_id = current_clinic_id() and has_role('admin','labo','direction','qualite','medecin'));
create policy lab_qc_runs_insert on lab_qc_runs for insert with check (clinic_id = current_clinic_id() and has_role('admin','labo')
  and exists (select 1 from lab_qc_materials m where m.id = material_id and m.clinic_id = current_clinic_id()));
create policy lab_qc_runs_update on lab_qc_runs for update using (clinic_id = current_clinic_id() and has_role('admin','labo')) with check (clinic_id = current_clinic_id());
grant select, insert, update on lab_qc_materials, lab_qc_runs to authenticated;
revoke all on lab_qc_materials, lab_qc_runs from anon;
grant all on lab_qc_materials, lab_qc_runs to service_role;
drop trigger if exists lab_qc_materials_audit on lab_qc_materials;
create trigger lab_qc_materials_audit after insert or update or delete on lab_qc_materials for each row execute function trg_audit();
drop trigger if exists lab_qc_runs_audit on lab_qc_runs;
create trigger lab_qc_runs_audit after insert or update or delete on lab_qc_runs for each row execute function trg_audit();

-- la cible d'un lot ne change plus une fois des passages saisis (sinon l'historique devient faux)
create or replace function lab_qc_materials_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.target_mean, new.target_sd, new.test_id, new.parameter, new.level, new.lot) is distinct from (old.target_mean, old.target_sd, old.test_id, old.parameter, old.level, old.lot)
     and exists (select 1 from lab_qc_runs where material_id = old.id) then
    raise exception 'Des contrôles ont déjà été passés sur ce lot : créez un nouveau lot plutôt que de modifier la cible';
  end if;
  return new;
end $$;
drop trigger if exists lab_qc_materials_guard_trg on lab_qc_materials;
create trigger lab_qc_materials_guard_trg before update on lab_qc_materials for each row execute function lab_qc_materials_guard();

-- ---------------------------------------------------------------- règles de Westgard
-- 1-2s alerte ; 1-3s, 2-2s, R-4s, 4-1s, 10x rejet ; lot périmé : rejet.
-- 2-2s et R-4s sont aussi évalués entre niveaux du même paramètre passés le même jour (même série).
create or replace function lab_qc_evaluate() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m lab_qc_materials; prev numeric[]; other record; r text[] := '{}'; v_z numeric; n int; same int;
begin
  select * into m from lab_qc_materials where id = new.material_id;
  if not m.active then raise exception 'Matériau de contrôle désactivé'; end if;
  v_z := round((new.value - m.target_mean) / m.target_sd, 3);
  new.z := v_z;
  new.analyzer := coalesce(new.analyzer, m.analyzer);
  new.created_by := auth.uid();
  new.rules := '{}'; new.status := 'accepte'; new.corrective_action := null; new.reviewed_by := null; new.reviewed_at := null;
  -- écarts réduits des passages précédents de ce matériau, du plus récent au plus ancien
  select coalesce(array_agg(x.z order by x.run_at desc), '{}') into prev
    from (select q0.z, q0.run_at from lab_qc_runs q0 where q0.material_id = m.id and q0.run_at < new.run_at order by q0.run_at desc limit 9) x;
  if m.expires_on is not null and m.expires_on < new.run_at::date then r := array_append(r, 'perime'); end if;
  if abs(v_z) > 3 then r := array_append(r, '1-3s'); end if;
  if abs(v_z) > 2 and coalesce(array_length(prev, 1), 0) >= 1 and abs(prev[1]) > 2 and sign(prev[1]) = sign(v_z) then r := array_append(r, '2-2s'); end if;
  -- autres niveaux du même paramètre, même jour
  for other in
    select q.z from lab_qc_runs q join lab_qc_materials o on o.id = q.material_id
    where o.clinic_id = m.clinic_id and o.test_id = m.test_id and o.parameter = m.parameter and o.id <> m.id
      and q.run_at::date = new.run_at::date and q.run_at <= new.run_at
  loop
    if abs(v_z) > 2 and abs(other.z) > 2 and sign(other.z) = sign(v_z) and not ('2-2s' = any(r)) then r := array_append(r, '2-2s'); end if;
    if abs(v_z - other.z) > 4 and sign(other.z) <> sign(v_z) and not ('R-4s' = any(r)) then r := array_append(r, 'R-4s'); end if;
  end loop;
  n := coalesce(array_length(prev, 1), 0);
  if abs(v_z) > 1 and n >= 3 then
    select count(*) into same from unnest(prev[1:3]) p where abs(p) > 1 and sign(p) = sign(v_z);
    if same = 3 then r := array_append(r, '4-1s'); end if;
  end if;
  if v_z <> 0 and n >= 9 then
    select count(*) into same from unnest(prev[1:9]) p where sign(p) = sign(v_z);
    if same = 9 then r := array_append(r, '10x'); end if;
  end if;
  if r && array['perime', '1-3s', '2-2s', 'R-4s', '4-1s', '10x'] then new.status := 'rejete';
  elsif abs(v_z) > 2 then r := array_append(r, '1-2s'); new.status := 'alerte';
  end if;
  new.rules := r;
  return new;
end $$;
drop trigger if exists lab_qc_evaluate_trg on lab_qc_runs;
create trigger lab_qc_evaluate_trg before insert on lab_qc_runs for each row execute function lab_qc_evaluate();
revoke execute on function lab_qc_evaluate() from public, anon, authenticated;

-- seule l'action corrective se renseigne après coup ; la mesure et son évaluation sont figées
create or replace function lab_qc_runs_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.material_id, new.value, new.z, new.rules, new.status, new.run_at, new.created_by) is distinct from (old.material_id, old.value, old.z, old.rules, old.status, old.run_at, old.created_by) then
    raise exception 'Un passage de contrôle ne se modifie pas : saisissez un nouveau passage';
  end if;
  if new.corrective_action is distinct from old.corrective_action then
    if length(trim(coalesce(new.corrective_action, ''))) < 5 then raise exception 'Décrivez l''action corrective'; end if;
    new.reviewed_by := auth.uid(); new.reviewed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists lab_qc_runs_guard_trg on lab_qc_runs;
create trigger lab_qc_runs_guard_trg before update on lab_qc_runs for each row execute function lab_qc_runs_guard();
revoke execute on function lab_qc_runs_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------- état du contrôle du jour par examen
-- aucun : pas de contrôle aujourd'hui alors que l'examen a des matériaux actifs ;
-- rejete : le dernier passage d'au moins un matériau est rejeté ; alerte ; ok ; sans_cq : aucun matériau.
create or replace function lab_qc_today(p_tests uuid[])
returns table (test_id uuid, status text, detail text)
language sql stable security definer set search_path = public as $$
  with mats as (
    select m.* from lab_qc_materials m
    where m.clinic_id = current_clinic_id() and m.active and m.test_id = any(p_tests)
  ), last as (
    select distinct on (m.id) m.test_id, m.parameter, m.level, q.status, q.rules, q.run_at
    from mats m left join lab_qc_runs q on q.material_id = m.id and q.run_at::date = current_date
    order by m.id, q.run_at desc nulls last
  )
  select t.id,
    case when not exists (select 1 from mats where mats.test_id = t.id) then 'sans_cq'
         when exists (select 1 from last where last.test_id = t.id and last.status = 'rejete') then 'rejete'
         when exists (select 1 from last where last.test_id = t.id and last.run_at is null) then 'aucun'
         when exists (select 1 from last where last.test_id = t.id and last.status = 'alerte') then 'alerte'
         else 'ok' end,
    (select string_agg(l.parameter || ' niveau ' || l.level || coalesce(' : ' || array_to_string(l.rules, ', '), ''), ' ; ')
       from last l where l.test_id = t.id and (l.status in ('rejete', 'alerte') or l.run_at is null))
  from unnest(p_tests) t(id)
  where has_role('admin','labo','direction','qualite','medecin','infirmier');
$$;
revoke execute on function lab_qc_today(uuid[]) from public, anon;
grant execute on function lab_qc_today(uuid[]) to authenticated;

-- statistiques observées d'un matériau (moyenne, écart type, CV) sur ses passages acceptés
create or replace function lab_qc_stats(p_material uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'n', count(*), 'moyenne', round(avg(q.value), 3), 'ecart_type', round(stddev_samp(q.value), 3),
    'cv', case when avg(q.value) <> 0 then round(100 * stddev_samp(q.value) / abs(avg(q.value)), 2) end,
    'rejets', (select count(*) from lab_qc_runs r where r.material_id = p_material and r.status = 'rejete'),
    'alertes', (select count(*) from lab_qc_runs r where r.material_id = p_material and r.status = 'alerte'),
    'sans_action', (select count(*) from lab_qc_runs r where r.material_id = p_material and r.status = 'rejete' and r.corrective_action is null))
  from lab_qc_runs q join lab_qc_materials m on m.id = q.material_id
  where q.material_id = p_material and m.clinic_id = current_clinic_id() and q.status <> 'rejete'
    and has_role('admin','labo','direction','qualite','medecin');
$$;
revoke execute on function lab_qc_stats(uuid) from public, anon;
grant execute on function lab_qc_stats(uuid) to authenticated;
