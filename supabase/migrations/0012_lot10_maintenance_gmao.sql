-- Gravity Santé — lot 10 : maintenance et GMAO (équipements biomédicaux, bâtiment, froid, énergie…).
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'technique';

-- ================================================================ contrats
create table if not exists maintenance_contracts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  provider text not null,
  kind text not null default 'preventive' check (kind in ('garantie','preventive','tous_risques','controle_qualite','autre')),
  reference text,
  starts_on date not null,
  ends_on date not null,
  annual_cost integer not null default 0 check (annual_cost >= 0),
  response_hours integer,           -- délai d'intervention garanti
  contact text,
  notes text,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- ================================================================ équipements
create table if not exists equipment (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  inventory_number text,
  name text not null,
  category text not null default 'biomedical'
    check (category in ('biomedical','laboratoire','imagerie','froid','energie','batiment','informatique','vehicule','autre')),
  criticality integer not null default 2 check (criticality between 1 and 3),   -- 1 vital · 2 important · 3 courant
  brand text, model text, serial_number text,
  location text,
  ward_id uuid references wards(id) on delete set null,
  supplier text,
  acquired_on date,
  purchase_price integer check (purchase_price >= 0),
  warranty_until date,
  lifetime_years integer check (lifetime_years between 1 and 50),
  contract_id uuid references maintenance_contracts(id) on delete set null,
  status text not null default 'en_service' check (status in ('en_service','en_panne','en_maintenance','hors_service','reforme')),
  status_since timestamptz not null default now(),
  retired_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists equipment_inventory_idx on equipment(clinic_id, inventory_number);
create index if not exists equipment_status_idx on equipment(clinic_id, status);

create or replace function equipment_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and coalesce(trim(new.inventory_number), '') = '' then
    new.inventory_number := 'EQ-' || lpad(next_counter(new.clinic_id, 'equipement')::text, 5, '0');
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.status_since := now();
    if new.status = 'reforme' and coalesce(trim(new.retired_reason), '') = '' then
      raise exception 'Motif de réforme obligatoire';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists equipment_before on equipment;
create trigger equipment_before before insert or update on equipment for each row execute function equipment_before();

-- historique des états : base du calcul de disponibilité
create table if not exists equipment_status_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  equipment_id uuid not null references equipment(id) on delete cascade,
  status text not null,
  at timestamptz not null default now()
);
create index if not exists equipment_status_log_idx on equipment_status_log(equipment_id, at);
create or replace function equipment_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into equipment_status_log(clinic_id, equipment_id, status) values (new.clinic_id, new.id, new.status);
  end if;
  return null;
end $$;
drop trigger if exists equipment_after on equipment;
create trigger equipment_after after insert or update on equipment for each row execute function equipment_after();

-- ================================================================ plans de maintenance préventive
create table if not exists maintenance_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  equipment_id uuid not null references equipment(id) on delete cascade,
  label text not null,
  kind text not null default 'preventive' check (kind in ('preventive','controle_qualite','etalonnage','reglementaire')),
  frequency_days integer not null check (frequency_days between 1 and 1825),
  checklist text[] not null default '{}',
  last_done_on date,
  next_due_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists maintenance_plans_due_idx on maintenance_plans(clinic_id, next_due_on) where active;

-- ================================================================ pièces détachées
create table if not exists spare_parts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  reference text,
  quantity integer not null default 0 check (quantity >= 0),
  min_quantity integer not null default 0 check (min_quantity >= 0),
  unit_cost integer not null default 0 check (unit_cost >= 0),
  location text,
  created_at timestamptz not null default now()
);

-- ================================================================ ordres de travail
create table if not exists work_orders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  equipment_id uuid references equipment(id) on delete set null,
  plan_id uuid references maintenance_plans(id) on delete set null,
  kind text not null default 'corrective' check (kind in ('corrective','preventive','controle')),
  priority text not null default 'normale' check (priority in ('urgente','haute','normale','basse')),
  title text not null,
  description text,
  location text,
  equipment_down boolean not null default false,
  status text not null default 'ouvert' check (status in ('ouvert','pris_en_charge','attente_piece','termine','cloture','annule')),
  reported_by uuid references profiles(id) on delete set null,
  reported_at timestamptz not null default now(),
  assigned_to uuid references profiles(id) on delete set null,
  due_on date,
  started_at timestamptz,
  finished_at timestamptz,
  diagnosis text,
  action_taken text,
  labor_hours numeric(6,2) check (labor_hours >= 0),
  external_cost integer not null default 0 check (external_cost >= 0),
  parts_cost integer not null default 0,
  external_provider text,
  equipment_outcome text check (equipment_outcome in ('en_service','hors_service')),
  closed_by uuid references profiles(id) on delete set null,
  closed_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_orders_status_idx on work_orders(clinic_id, status, priority);
create index if not exists work_orders_equipment_idx on work_orders(equipment_id, reported_at desc);
create unique index if not exists work_orders_one_open_plan on work_orders(plan_id) where plan_id is not null and status in ('ouvert','pris_en_charge','attente_piece');

create table if not exists work_order_parts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  work_order_id uuid not null references work_orders(id) on delete cascade,
  part_id uuid not null references spare_parts(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  unit_cost integer not null default 0,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function work_orders_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare e equipment;
begin
  if tg_op = 'INSERT' then
    new.number := 'OT' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'ot')::text, 5, '0');
    if new.status <> 'ouvert' then new.status := 'ouvert'; end if;
    return new;
  end if;
  if old.status in ('cloture','annule') then raise exception 'Ordre de travail clos : il ne peut plus être modifié'; end if;
  if new.status = 'annule' and coalesce(trim(new.cancel_reason), '') = '' then raise exception 'Motif d''annulation obligatoire'; end if;
  if new.status in ('pris_en_charge','attente_piece','termine') and old.status = 'ouvert' then
    new.started_at := coalesce(new.started_at, now());
    new.assigned_to := coalesce(new.assigned_to, auth.uid());
  end if;
  if new.status = 'termine' and old.status <> 'termine' then
    if coalesce(trim(new.action_taken), '') = '' then raise exception 'Décrivez l''intervention réalisée'; end if;
    if new.equipment_id is not null and new.equipment_outcome is null then
      raise exception 'Indiquez si l''équipement est remis en service ou hors service';
    end if;
    new.finished_at := now();
  end if;
  if new.status = 'cloture' and old.status <> 'cloture' then
    if old.status <> 'termine' then raise exception 'Seul un ordre de travail terminé peut être clôturé'; end if;
    new.closed_by := auth.uid();
    new.closed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists work_orders_before on work_orders;
create trigger work_orders_before before insert or update on work_orders for each row execute function work_orders_before();

create or replace function work_orders_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare e equipment; u uuid; lvl text; p maintenance_plans;
begin
  if new.equipment_id is not null then select * into e from equipment where id = new.equipment_id; end if;
  if tg_op = 'INSERT' then
    -- panne bloquante : l'équipement passe en panne
    if new.kind = 'corrective' and new.equipment_down and e.id is not null and e.status = 'en_service' then
      update equipment set status = 'en_panne' where id = e.id;
    end if;
    if new.kind = 'corrective' then
      lvl := case when new.priority = 'urgente' or (e.criticality = 1 and new.equipment_down) then 'critical' else 'warn' end;
      for u in select id from profiles where clinic_id = new.clinic_id and active and role in ('technique','admin') and id is distinct from new.reported_by loop
        insert into notifications(clinic_id, user_id, level, title, body, link)
        values (new.clinic_id, u, lvl, case when lvl = 'critical' then 'Panne urgente' else 'Nouvelle panne signalée' end,
                coalesce(e.name || ' — ', '') || new.title || coalesce(' (' || coalesce(e.location, new.location) || ')', ''),
                '/maintenance/ot/' || new.id);
      end loop;
    end if;
    return null;
  end if;
  if new.status in ('pris_en_charge','attente_piece') and old.status = 'ouvert' and e.id is not null and e.status = 'en_panne' then
    update equipment set status = 'en_maintenance' where id = e.id;
  end if;
  if new.status = 'termine' and old.status <> 'termine' then
    if e.id is not null and e.status in ('en_panne','en_maintenance','en_service') then
      update equipment set status = new.equipment_outcome where id = e.id and status <> new.equipment_outcome;
    end if;
    if new.plan_id is not null then
      select * into p from maintenance_plans where id = new.plan_id;
      update maintenance_plans set last_done_on = current_date, next_due_on = current_date + p.frequency_days where id = p.id;
    end if;
    -- le déclarant est prévenu que la panne est traitée
    if new.reported_by is not null and new.kind = 'corrective' then
      insert into notifications(clinic_id, user_id, level, title, body, link)
      values (new.clinic_id, new.reported_by, 'info', 'Panne traitée', new.number || ' — ' || new.title, '/maintenance/ot/' || new.id);
    end if;
  end if;
  return null;
end $$;
drop trigger if exists work_orders_after on work_orders;
create trigger work_orders_after after insert or update on work_orders for each row execute function work_orders_after();

-- pièces : sortie de stock et coût reporté sur l'ordre de travail
create or replace function work_order_parts_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare sp spare_parts; o work_orders;
begin
  select * into o from work_orders where id = new.work_order_id;
  if o.status in ('termine','cloture','annule') then raise exception 'Ordre de travail terminé : plus de pièces'; end if;
  select * into sp from spare_parts where id = new.part_id and clinic_id = new.clinic_id for update;
  if sp.id is null then raise exception 'Pièce inconnue'; end if;
  if sp.quantity < new.quantity then raise exception 'Stock insuffisant : % disponible(s)', sp.quantity; end if;
  update spare_parts set quantity = quantity - new.quantity where id = sp.id;
  new.unit_cost := sp.unit_cost;
  update work_orders set parts_cost = parts_cost + new.quantity * sp.unit_cost where id = o.id;
  return new;
end $$;
drop trigger if exists work_order_parts_before on work_order_parts;
create trigger work_order_parts_before before insert on work_order_parts for each row execute function work_order_parts_before();

-- ordres de travail préventifs : créés automatiquement 7 jours avant l'échéance
create or replace function generate_preventive_orders() returns integer
language plpgsql security definer set search_path = public as $$
declare p record; n integer := 0;
begin
  if current_clinic_id() is null then return 0; end if;
  for p in
    select mp.*, e.name as eq_name from maintenance_plans mp join equipment e on e.id = mp.equipment_id
    where mp.clinic_id = current_clinic_id() and mp.active and mp.next_due_on <= current_date + 7
      and e.status not in ('reforme','hors_service')
      and not exists (select 1 from work_orders w where w.plan_id = mp.id and w.status in ('ouvert','pris_en_charge','attente_piece'))
  loop
    insert into work_orders(clinic_id, equipment_id, plan_id, kind, priority, title, description, due_on)
    values (p.clinic_id, p.equipment_id, p.id, case when p.kind = 'preventive' then 'preventive' else 'controle' end,
            case when p.next_due_on < current_date then 'haute' else 'normale' end,
            p.label || ' — ' || p.eq_name,
            case when cardinality(p.checklist) > 0 then 'Points à vérifier : ' || array_to_string(p.checklist, ' ; ') end,
            p.next_due_on);
    n := n + 1;
  end loop;
  return n;
end $$;

-- disponibilité d'un équipement sur une période (part du temps hors panne et hors maintenance)
create or replace function equipment_availability(p_equipment uuid, p_from timestamptz, p_to timestamptz)
returns numeric language sql stable security definer set search_path = public as $$
  with seg as (
    select status, greatest(at, p_from) as s,
           least(coalesce(lead(at) over (order by at), now()), p_to) as e
    from equipment_status_log where equipment_id = p_equipment and at < p_to
  ), clipped as (
    select status, s, e from seg where e > s and e > p_from
  )
  select case when extract(epoch from (least(p_to, now()) - p_from)) <= 0 then 100
    else round(100 - 100 * coalesce(sum(extract(epoch from (e - s))) filter (where status in ('en_panne','en_maintenance')), 0)
         / extract(epoch from (least(p_to, now()) - p_from)), 1) end
  from clipped
$$;

-- la sauvegarde couvre aussi la maintenance
create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs',
  'maintenance_contracts','equipment','equipment_status_log','maintenance_plans','spare_parts','work_orders','work_order_parts','access_log','audit_log'];
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if not p_table = any(allowed) then raise exception 'Table non sauvegardable : %', p_table; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
      into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  end if;
  return r;
end $$;

-- ================================================================ droits
-- tout le personnel voit l'inventaire et peut signaler une panne ; la technique gère
select apply_tenant_policies('equipment', array['admin','technique']::staff_role[]);
drop policy if exists equipment_select on equipment;
create policy equipment_select on equipment for select using (clinic_id = current_clinic_id());
select apply_tenant_policies('maintenance_contracts', array['admin','technique']::staff_role[]);
drop policy if exists maintenance_contracts_select on maintenance_contracts;
create policy maintenance_contracts_select on maintenance_contracts for select using (clinic_id = current_clinic_id() and has_role('admin','technique','direction'));
select apply_tenant_policies('maintenance_plans', array['admin','technique']::staff_role[]);
select apply_tenant_policies('spare_parts', array['admin','technique']::staff_role[]);
select apply_tenant_policies('work_order_parts', array['admin','technique']::staff_role[]);
select apply_tenant_policies('equipment_status_log', array['admin']::staff_role[]);
select apply_tenant_policies('work_orders', array['admin','technique']::staff_role[]);
drop policy if exists work_orders_insert on work_orders;
create policy work_orders_insert on work_orders for insert with check (clinic_id = current_clinic_id() and reported_by = auth.uid());
drop policy if exists work_orders_select on work_orders;
create policy work_orders_select on work_orders for select
  using (clinic_id = current_clinic_id() and (has_role('admin','technique','direction') or reported_by = auth.uid()));

do $$ declare t text; begin
  foreach t in array array['equipment','maintenance_contracts','maintenance_plans','spare_parts','work_orders','work_order_parts'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  foreach t in array array['equipment','work_orders'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

grant select, insert, update, delete on maintenance_contracts, equipment, maintenance_plans, spare_parts, work_orders, work_order_parts, equipment_status_log to authenticated;
grant usage on all sequences in schema public to authenticated;
grant execute on function generate_preventive_orders(), equipment_availability(uuid, timestamptz, timestamptz) to authenticated;
