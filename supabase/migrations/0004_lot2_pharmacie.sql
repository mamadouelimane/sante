-- Gravity Santé — préproduction, lot 2 : catalogue des médicaments, stock par lot,
-- prescriptions structurées, dispensation (premier périmé, premier sorti).
-- Idempotent.

-- ---------------------------------------------------------------- catalogue
create table if not exists drugs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  dci text not null,                       -- dénomination commune internationale
  name text,                               -- nom commercial éventuel
  form text not null default 'comprimé',
  strength text,                           -- dosage : 500 mg, 1 g/10 ml…
  unit text not null default 'unité',      -- unité de dispensation
  atc text,                                -- code ATC
  price integer not null default 0 check (price >= 0),
  reorder_level integer not null default 0 check (reorder_level >= 0),
  essential boolean not null default true, -- liste nationale des médicaments essentiels
  high_risk boolean not null default false,
  allergens text[] not null default '{}',  -- classes : pénicilline, sulfamide, AINS…
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, dci, form, strength)
);
create index if not exists drugs_clinic_idx on drugs(clinic_id, active);

-- ---------------------------------------------------------------- stock par lot
create table if not exists stock_lots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  drug_id uuid not null references drugs(id) on delete cascade,
  lot_number text not null,
  expiry date not null,
  quantity integer not null default 0 check (quantity >= 0),
  unit_cost integer not null default 0 check (unit_cost >= 0),
  supplier text,
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (drug_id, lot_number)
);
create index if not exists stock_lots_drug_idx on stock_lots(drug_id, expiry);

create table if not exists stock_moves (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  drug_id uuid not null references drugs(id) on delete cascade,
  lot_id uuid references stock_lots(id) on delete set null,
  kind text not null check (kind in ('entree','dispensation','ajustement','perime','retour')),
  quantity integer not null,               -- positif = entrée, négatif = sortie
  reason text,
  prescription_item_id uuid,
  user_id uuid,
  at timestamptz not null default now()
);
create index if not exists stock_moves_idx on stock_moves(clinic_id, at desc);

-- ---------------------------------------------------------------- prescriptions
create table if not exists prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  prescriber_id uuid references profiles(id) on delete set null,
  visit_id uuid references opd_visits(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  status text not null default 'a_dispenser' check (status in ('a_dispenser','partielle','dispensee','annulee')),
  notes text,
  alerts_overridden text,                  -- justification si des alertes ont été passées outre
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, number)
);
create index if not exists prescriptions_idx on prescriptions(clinic_id, status, created_at desc);
create index if not exists prescriptions_patient_idx on prescriptions(patient_id);

create table if not exists prescription_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  prescription_id uuid not null references prescriptions(id) on delete cascade,
  drug_id uuid not null references drugs(id) on delete restrict,
  dose text not null,                      -- 1 comprimé, 500 mg…
  route text not null default 'orale',
  frequency text not null,                 -- 3 fois par jour…
  duration_days integer not null default 1 check (duration_days > 0),
  quantity integer not null check (quantity > 0),
  instructions text,
  dispensed integer not null default 0 check (dispensed >= 0),
  created_at timestamptz not null default now()
);
create index if not exists prescription_items_idx on prescription_items(prescription_id);

create or replace function prescriptions_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number = 0 then new.number := next_counter(new.clinic_id, 'prescription'); end if;
  return new;
end $$;
drop trigger if exists prescriptions_number_trg on prescriptions;
create trigger prescriptions_number_trg before insert on prescriptions
  for each row execute function prescriptions_number();

-- ---------------------------------------------------------------- réception d'un lot
create or replace function receive_lot(p_drug uuid, p_lot text, p_expiry date, p_qty integer, p_cost integer, p_supplier text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_lot uuid;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select clinic_id into v_clinic from drugs where id = p_drug and clinic_id = current_clinic_id();
  if v_clinic is null then raise exception 'Médicament introuvable'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Quantité invalide'; end if;
  if p_expiry <= current_date then raise exception 'Ce lot est déjà périmé'; end if;
  insert into stock_lots(clinic_id, drug_id, lot_number, expiry, quantity, unit_cost, supplier)
    values (v_clinic, p_drug, p_lot, p_expiry, p_qty, coalesce(p_cost, 0), p_supplier)
  on conflict (drug_id, lot_number) do update set quantity = stock_lots.quantity + excluded.quantity
  returning id into v_lot;
  insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
    values (v_clinic, p_drug, v_lot, 'entree', p_qty, coalesce('Réception ' || p_supplier, 'Réception'), auth.uid());
  return v_lot;
end $$;

-- ---------------------------------------------------------------- ajustement / retrait d'un lot
create or replace function adjust_lot(p_lot uuid, p_delta integer, p_kind text, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare l stock_lots;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if p_kind not in ('ajustement','perime','retour') then raise exception 'Type de mouvement invalide'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Le motif est obligatoire'; end if;
  select * into l from stock_lots where id = p_lot and clinic_id = current_clinic_id() for update;
  if l.id is null then raise exception 'Lot introuvable'; end if;
  if l.quantity + p_delta < 0 then raise exception 'Le stock ne peut pas devenir négatif (reste %)', l.quantity; end if;
  update stock_lots set quantity = quantity + p_delta where id = p_lot;
  insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
    values (l.clinic_id, l.drug_id, p_lot, p_kind, p_delta, p_reason, auth.uid());
end $$;

-- ---------------------------------------------------------------- dispensation (premier périmé, premier sorti)
create or replace function dispense_item(p_item uuid, p_qty integer)
returns integer language plpgsql security definer set search_path = public as $$
declare it prescription_items; v_status text; v_left integer; v_take integer; l record; v_total integer; v_done integer;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select * into it from prescription_items where id = p_item and clinic_id = current_clinic_id() for update;
  if it.id is null then raise exception 'Ligne introuvable'; end if;
  select status into v_status from prescriptions where id = it.prescription_id;
  if v_status = 'annulee' then raise exception 'Ordonnance annulée'; end if;
  if p_qty is null or p_qty <= 0 then return 0; end if;
  if it.dispensed + p_qty > it.quantity then
    raise exception 'Quantité supérieure au reste à délivrer (%)', it.quantity - it.dispensed;
  end if;
  select coalesce(sum(quantity), 0) into v_left from stock_lots
    where drug_id = it.drug_id and quantity > 0 and expiry > current_date;
  if v_left < p_qty then raise exception 'Stock insuffisant : % disponible(s) hors lots périmés', v_left; end if;
  v_left := p_qty;
  for l in select id, quantity from stock_lots
           where drug_id = it.drug_id and quantity > 0 and expiry > current_date
           order by expiry, received_at for update
  loop
    exit when v_left = 0;
    v_take := least(v_left, l.quantity);
    update stock_lots set quantity = quantity - v_take where id = l.id;
    insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, prescription_item_id, user_id)
      values (it.clinic_id, it.drug_id, l.id, 'dispensation', -v_take, 'Ordonnance', it.id, auth.uid());
    v_left := v_left - v_take;
  end loop;
  update prescription_items set dispensed = dispensed + p_qty where id = p_item;
  select sum(quantity), sum(dispensed) into v_total, v_done from prescription_items where prescription_id = it.prescription_id;
  update prescriptions set status = case when v_done >= v_total then 'dispensee' when v_done > 0 then 'partielle' else 'a_dispenser' end
    where id = it.prescription_id;
  return p_qty;
end $$;

-- ---------------------------------------------------------------- catalogue de départ (liste essentielle, prix indicatifs FCFA)
create or replace function seed_drug_catalog(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into drugs(clinic_id, dci, form, strength, unit, atc, price, reorder_level, high_risk, allergens) values
    (p_clinic, 'Paracétamol', 'comprimé', '500 mg', 'comprimé', 'N02BE01', 25, 500, false, '{}'),
    (p_clinic, 'Paracétamol', 'injectable', '1 g/100 ml', 'flacon', 'N02BE01', 1500, 50, false, '{}'),
    (p_clinic, 'Ibuprofène', 'comprimé', '400 mg', 'comprimé', 'M01AE01', 40, 300, false, '{AINS}'),
    (p_clinic, 'Diclofénac', 'injectable', '75 mg/3 ml', 'ampoule', 'M01AB05', 300, 100, false, '{AINS}'),
    (p_clinic, 'Amoxicilline', 'gélule', '500 mg', 'gélule', 'J01CA04', 50, 500, false, '{pénicilline,bêtalactamine}'),
    (p_clinic, 'Amoxicilline + acide clavulanique', 'comprimé', '1 g', 'comprimé', 'J01CR02', 250, 200, false, '{pénicilline,bêtalactamine}'),
    (p_clinic, 'Ceftriaxone', 'injectable', '1 g', 'flacon', 'J01DD04', 1200, 100, false, '{céphalosporine,bêtalactamine}'),
    (p_clinic, 'Ciprofloxacine', 'comprimé', '500 mg', 'comprimé', 'J01MA02', 100, 200, false, '{quinolone}'),
    (p_clinic, 'Métronidazole', 'comprimé', '250 mg', 'comprimé', 'J01XD01', 30, 300, false, '{}'),
    (p_clinic, 'Cotrimoxazole', 'comprimé', '960 mg', 'comprimé', 'J01EE01', 40, 300, false, '{sulfamide}'),
    (p_clinic, 'Gentamicine', 'injectable', '80 mg/2 ml', 'ampoule', 'J01GB03', 250, 100, true, '{aminoside}'),
    (p_clinic, 'Artéméther + luméfantrine', 'comprimé', '20/120 mg', 'plaquette', 'P01BF01', 1500, 100, false, '{}'),
    (p_clinic, 'Artésunate', 'injectable', '60 mg', 'flacon', 'P01BE03', 2500, 50, false, '{}'),
    (p_clinic, 'Quinine', 'injectable', '400 mg/4 ml', 'ampoule', 'P01BC01', 600, 50, true, '{}'),
    (p_clinic, 'Sels de réhydratation orale', 'sachet', '20,5 g', 'sachet', 'A07CA', 100, 300, false, '{}'),
    (p_clinic, 'Zinc', 'comprimé', '20 mg', 'comprimé', 'A12CB01', 30, 300, false, '{}'),
    (p_clinic, 'Oméprazole', 'gélule', '20 mg', 'gélule', 'A02BC01', 60, 300, false, '{}'),
    (p_clinic, 'Métoclopramide', 'injectable', '10 mg/2 ml', 'ampoule', 'A03FA01', 200, 100, false, '{}'),
    (p_clinic, 'Amlodipine', 'comprimé', '5 mg', 'comprimé', 'C08CA01', 50, 300, false, '{}'),
    (p_clinic, 'Captopril', 'comprimé', '25 mg', 'comprimé', 'C09AA01', 40, 300, false, '{}'),
    (p_clinic, 'Furosémide', 'injectable', '20 mg/2 ml', 'ampoule', 'C03CA01', 250, 100, false, '{sulfamide}'),
    (p_clinic, 'Metformine', 'comprimé', '500 mg', 'comprimé', 'A10BA02', 30, 500, false, '{}'),
    (p_clinic, 'Glibenclamide', 'comprimé', '5 mg', 'comprimé', 'A10BB01', 25, 300, false, '{sulfamide}'),
    (p_clinic, 'Insuline rapide', 'injectable', '100 UI/ml 10 ml', 'flacon', 'A10AB01', 5000, 20, true, '{}'),
    (p_clinic, 'Héparine', 'injectable', '5 000 UI/ml', 'flacon', 'B01AB01', 3500, 20, true, '{}'),
    (p_clinic, 'Fer + acide folique', 'comprimé', '200/0,4 mg', 'comprimé', 'B03AD', 20, 500, false, '{}'),
    (p_clinic, 'Ocytocine', 'injectable', '10 UI/ml', 'ampoule', 'H01BB02', 500, 50, true, '{}'),
    (p_clinic, 'Sulfate de magnésium', 'injectable', '50 % 10 ml', 'ampoule', 'A12CC02', 700, 30, true, '{}'),
    (p_clinic, 'Misoprostol', 'comprimé', '200 µg', 'comprimé', 'G02AD06', 300, 50, true, '{}'),
    (p_clinic, 'Salbutamol', 'aérosol', '100 µg/dose', 'flacon', 'R03AC02', 2500, 20, false, '{}'),
    (p_clinic, 'Prednisolone', 'comprimé', '5 mg', 'comprimé', 'H02AB06', 30, 300, false, '{}'),
    (p_clinic, 'Hydrocortisone', 'injectable', '100 mg', 'flacon', 'H02AB09', 1500, 30, false, '{}'),
    (p_clinic, 'Adrénaline', 'injectable', '1 mg/ml', 'ampoule', 'C01CA24', 600, 30, true, '{}'),
    (p_clinic, 'Diazépam', 'injectable', '10 mg/2 ml', 'ampoule', 'N05BA01', 300, 30, true, '{benzodiazépine}'),
    (p_clinic, 'Morphine', 'injectable', '10 mg/ml', 'ampoule', 'N02AA01', 1200, 20, true, '{opiacé}'),
    (p_clinic, 'Tramadol', 'gélule', '50 mg', 'gélule', 'N02AX02', 75, 200, false, '{opiacé}'),
    (p_clinic, 'Chlorure de potassium', 'injectable', '10 % 10 ml', 'ampoule', 'B05XA01', 300, 30, true, '{}'),
    (p_clinic, 'Sérum salé isotonique', 'perfusion', '0,9 % 500 ml', 'poche', 'B05BB01', 800, 200, false, '{}'),
    (p_clinic, 'Ringer lactate', 'perfusion', '500 ml', 'poche', 'B05BB01', 900, 200, false, '{}'),
    (p_clinic, 'Sérum glucosé', 'perfusion', '5 % 500 ml', 'poche', 'B05BA03', 800, 200, false, '{}'),
    (p_clinic, 'Albendazole', 'comprimé', '400 mg', 'comprimé', 'P02CA03', 100, 200, false, '{}'),
    (p_clinic, 'Fluconazole', 'gélule', '150 mg', 'gélule', 'J02AC01', 200, 100, false, '{}'),
    (p_clinic, 'Vitamine A', 'capsule', '200 000 UI', 'capsule', 'A11CA01', 50, 200, false, '{}'),
    (p_clinic, 'Lidocaïne', 'injectable', '2 % 20 ml', 'flacon', 'N01BB02', 1000, 30, false, '{anesthésique local}')
  on conflict (clinic_id, dci, form, strength) do nothing;
end $$;

-- nouvelle clinique : référentiels + catalogue
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  return v_clinic;
end $$;

do $$ declare c uuid; begin
  for c in select id from clinics where not exists (select 1 from drugs d where d.clinic_id = clinics.id) loop
    perform seed_drug_catalog(c);
  end loop;
end $$;

-- ---------------------------------------------------------------- droits
select apply_tenant_policies('drugs',              array['admin','pharmacie']::staff_role[]);
select apply_tenant_policies('stock_lots',         array['admin','pharmacie']::staff_role[]);
select apply_tenant_policies('prescriptions',      array['admin','medecin','pharmacie']::staff_role[]);
select apply_tenant_policies('prescription_items', array['admin','medecin']::staff_role[]);
alter table stock_moves enable row level security;
drop policy if exists stock_moves_select on stock_moves;
create policy stock_moves_select on stock_moves for select using (clinic_id = current_clinic_id());
-- les mouvements ne s'écrivent que par les fonctions receive_lot, adjust_lot, dispense_item

do $$ declare t text; begin
  foreach t in array array['prescriptions','prescription_items','stock_lots','drugs'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  foreach t in array array['drugs','stock_lots','prescriptions'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

grant select, insert, update, delete on drugs, stock_lots, prescriptions, prescription_items to authenticated;
grant select on stock_moves to authenticated;
grant execute on function receive_lot(uuid, text, date, integer, integer, text), adjust_lot(uuid, integer, text, text), dispense_item(uuid, integer) to authenticated;
