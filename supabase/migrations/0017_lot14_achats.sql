-- Gravity Santé — lot 14 : achats et approvisionnement.
-- Demandes d'achat des services, bons de commande avec seuil d'approbation, réceptions qui
-- alimentent le stock de pharmacie et les pièces détachées, rapprochement commande / réception /
-- facture fournisseur (la facture devient une dépense comptable, lot 12).
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'achats';

create table if not exists purchase_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  approval_threshold bigint not null default 1000000,   -- au-delà : visa de la direction
  invoice_tolerance numeric not null default 1,         -- écart toléré facture / réception, en %
  updated_at timestamptz not null default now()
);
insert into purchase_settings(clinic_id) select id from clinics on conflict do nothing;

create or replace function purchase_account(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'medicament' then '601' when 'consommable' then '604' when 'piece' then '6243'
                     when 'equipement' then '2411' else '638' end
$$;

-- ================================================================ demandes d'achat
create table if not exists purchase_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  department_id uuid references departments(id) on delete set null,
  requested_by uuid references profiles(id) on delete set null,
  needed_by date,
  justification text not null,
  urgent boolean not null default false,
  status text not null default 'soumise' check (status in ('soumise','approuvee','rejetee','commandee','annulee')),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
create table if not exists purchase_request_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  request_id uuid not null references purchase_requests(id) on delete cascade,
  kind text not null default 'consommable' check (kind in ('medicament','consommable','piece','equipement','autre')),
  drug_id uuid references drugs(id) on delete set null,
  spare_part_id uuid references spare_parts(id) on delete set null,
  label text not null,
  quantity integer not null check (quantity > 0),
  estimated_price bigint not null default 0 check (estimated_price >= 0)
);

-- ================================================================ bons de commande
create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  supplier_id uuid not null references suppliers(id) on delete restrict,
  request_id uuid references purchase_requests(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  status text not null default 'brouillon' check (status in ('brouillon','a_approuver','approuve','envoye','partiel','recu','annule')),
  order_date date not null default current_date,
  expected_date date,
  notes text,
  total bigint not null default 0,
  created_by uuid references profiles(id) on delete set null,
  approved_by uuid references profiles(id) on delete set null,
  approved_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  order_id uuid not null references purchase_orders(id) on delete cascade,
  kind text not null default 'consommable' check (kind in ('medicament','consommable','piece','equipement','autre')),
  drug_id uuid references drugs(id) on delete set null,
  spare_part_id uuid references spare_parts(id) on delete set null,
  label text not null,
  quantity integer not null check (quantity > 0),
  unit_price bigint not null default 0 check (unit_price >= 0),
  received_qty integer not null default 0 check (received_qty >= 0),
  account text,
  check (received_qty <= quantity)
);
create index if not exists poi_order_idx on purchase_order_items(order_id);

-- ================================================================ réceptions
create table if not exists goods_receipts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  order_id uuid not null references purchase_orders(id) on delete restrict,
  delivery_note text,
  notes text,
  received_by uuid references profiles(id) on delete set null,
  received_at timestamptz not null default now()
);
create table if not exists goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  receipt_id uuid not null references goods_receipts(id) on delete cascade,
  order_item_id uuid not null references purchase_order_items(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  lot_number text,
  expiry date
);

alter table expenses add column if not exists purchase_order_id uuid references purchase_orders(id) on delete set null;

-- numérotation et garde-fous
create or replace function purchasing_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'purchase_requests' and new.number is null then
    new.number := 'DA' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'demande_achat')::text, 5, '0');
  elsif tg_table_name = 'purchase_orders' and new.number is null then
    new.number := 'BC' || to_char(new.order_date, 'YY') || '-' || lpad(next_counter(new.clinic_id, 'bon_commande')::text, 5, '0');
  elsif tg_table_name = 'goods_receipts' and new.number is null then
    new.number := 'BR' || to_char(new.received_at, 'YY') || '-' || lpad(next_counter(new.clinic_id, 'bon_reception')::text, 5, '0');
  end if;
  return new;
end $$;
drop trigger if exists purchase_requests_before on purchase_requests;
create trigger purchase_requests_before before insert on purchase_requests for each row execute function purchasing_before();
drop trigger if exists purchase_orders_before on purchase_orders;
create trigger purchase_orders_before before insert on purchase_orders for each row execute function purchasing_before();
drop trigger if exists goods_receipts_before on goods_receipts;
create trigger goods_receipts_before before insert on goods_receipts for each row execute function purchasing_before();

-- lignes de commande : compte par défaut, modifiables seulement en brouillon, total tenu à jour
create or replace function purchase_order_items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text; o uuid := coalesce(new.order_id, old.order_id);
begin
  select status into s from purchase_orders where id = o;
  if tg_op <> 'UPDATE' or (new.quantity, new.unit_price, new.label, new.kind) is distinct from (old.quantity, old.unit_price, old.label, old.kind) then
    if s is not null and s not in ('brouillon','a_approuver') then raise exception 'Commande déjà approuvée : ses lignes ne peuvent plus être modifiées'; end if;
  end if;
  if tg_op <> 'DELETE' then new.account := coalesce(new.account, purchase_account(new.kind)); end if;
  return coalesce(new, old);
end $$;
drop trigger if exists purchase_order_items_guard on purchase_order_items;
create trigger purchase_order_items_guard before insert or update or delete on purchase_order_items for each row execute function purchase_order_items_guard();

create or replace function purchase_order_items_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid := coalesce(new.order_id, old.order_id);
begin
  update purchase_orders set total = (select coalesce(sum(quantity::bigint * unit_price), 0) from purchase_order_items where order_id = o) where id = o;
  return null;
end $$;
drop trigger if exists purchase_order_items_total on purchase_order_items;
create trigger purchase_order_items_total after insert or update or delete on purchase_order_items for each row execute function purchase_order_items_total();

-- ================================================================ circuit
-- demande d'achat par n'importe quel agent : p_items = [{kind, label, quantity, estimated_price, drug_id?, spare_part_id?}]
create or replace function submit_purchase_request(p_department uuid, p_justification text, p_needed date, p_urgent boolean, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r uuid; it jsonb;
begin
  if c is null then raise exception 'Non connecté'; end if;
  if coalesce(trim(p_justification), '') = '' then raise exception 'Justifiez la demande'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Ajoutez au moins un article'; end if;
  insert into purchase_requests(clinic_id, department_id, requested_by, needed_by, justification, urgent)
    values (c, p_department, auth.uid(), p_needed, p_justification, coalesce(p_urgent, false)) returning id into r;
  for it in select value from jsonb_array_elements(p_items) loop
    insert into purchase_request_items(clinic_id, request_id, kind, label, quantity, estimated_price, drug_id, spare_part_id)
    values (c, r, coalesce(it->>'kind', 'consommable'), it->>'label', (it->>'quantity')::integer, coalesce((it->>'estimated_price')::bigint, 0),
            nullif(it->>'drug_id', '')::uuid, nullif(it->>'spare_part_id', '')::uuid);
  end loop;
  return r;
end $$;

create or replace function decide_purchase_request(p_request uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction','achats') then raise exception 'Réservé à la direction et aux achats'; end if;
  update purchase_requests set status = case when p_approve then 'approuvee' else 'rejetee' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = p_note
  where id = p_request and clinic_id = current_clinic_id() and status = 'soumise';
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;

-- transforme une demande approuvée en bon de commande chez un fournisseur
create or replace function order_from_request(p_request uuid, p_supplier uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); q purchase_requests; o uuid;
begin
  if not has_role('admin','achats') then raise exception 'Réservé au service des achats'; end if;
  select * into q from purchase_requests where id = p_request and clinic_id = c for update;
  if q.status <> 'approuvee' then raise exception 'La demande doit être approuvée'; end if;
  insert into purchase_orders(clinic_id, supplier_id, request_id, department_id, created_by, notes)
    values (c, p_supplier, q.id, q.department_id, auth.uid(), 'Demande ' || q.number) returning id into o;
  insert into purchase_order_items(clinic_id, order_id, kind, drug_id, spare_part_id, label, quantity, unit_price)
    select c, o, kind, drug_id, spare_part_id, label, quantity, estimated_price from purchase_request_items where request_id = q.id;
  update purchase_requests set status = 'commandee' where id = q.id;
  return o;
end $$;

-- soumission : sous le seuil, approuvée d'office ; au-delà, visa de la direction
create or replace function submit_purchase_order(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o purchase_orders; th bigint;
begin
  if not has_role('admin','achats') then raise exception 'Réservé au service des achats'; end if;
  select * into o from purchase_orders where id = p_order and clinic_id = current_clinic_id() for update;
  if o.status <> 'brouillon' then raise exception 'Commande déjà soumise'; end if;
  if o.total <= 0 or exists (select 1 from purchase_order_items where order_id = o.id and unit_price = 0) then
    raise exception 'Indiquez un prix pour chaque ligne'; end if;
  insert into purchase_settings(clinic_id) values (o.clinic_id) on conflict do nothing;
  select approval_threshold into th from purchase_settings where clinic_id = o.clinic_id;
  if o.total > th then
    update purchase_orders set status = 'a_approuver' where id = o.id; return 'a_approuver';
  end if;
  update purchase_orders set status = 'approuve', approved_by = auth.uid(), approved_at = now() where id = o.id;
  return 'approuve';
end $$;

create or replace function approve_purchase_order(p_order uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction') then raise exception 'Visa réservé à la direction'; end if;
  update purchase_orders set status = case when p_approve then 'approuve' else 'brouillon' end,
    approved_by = case when p_approve then auth.uid() end, approved_at = case when p_approve then now() end
  where id = p_order and clinic_id = current_clinic_id() and status = 'a_approuver';
  if not found then raise exception 'Commande introuvable ou pas en attente de visa'; end if;
end $$;

create or replace function send_purchase_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','achats') then raise exception 'Réservé au service des achats'; end if;
  update purchase_orders set status = 'envoye', sent_at = now() where id = p_order and clinic_id = current_clinic_id() and status = 'approuve';
  if not found then raise exception 'La commande doit être approuvée avant envoi'; end if;
end $$;

create or replace function cancel_purchase_order(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','achats','direction') then raise exception 'Réservé au service des achats'; end if;
  if exists (select 1 from goods_receipts where order_id = p_order) then raise exception 'Des marchandises ont déjà été reçues sur cette commande'; end if;
  update purchase_orders set status = 'annule' where id = p_order and clinic_id = current_clinic_id() and status <> 'annule';
  if not found then raise exception 'Commande introuvable'; end if;
end $$;

-- réception : p_lines = [{item, quantity, lot_number?, expiry?}] ; alimente le stock
create or replace function receive_purchase_order(p_order uuid, p_delivery_note text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); o purchase_orders; rc uuid; ln jsonb; it purchase_order_items; q integer; v_lot uuid; sup text; n integer := 0;
begin
  if not has_role('admin','achats','pharmacie','technique') then raise exception 'Réception réservée aux achats, à la pharmacie et au service technique'; end if;
  select * into o from purchase_orders where id = p_order and clinic_id = c for update;
  if o.id is null then raise exception 'Commande introuvable'; end if;
  if o.status not in ('envoye','partiel') then raise exception 'Seule une commande envoyée peut être réceptionnée'; end if;
  select name into sup from suppliers where id = o.supplier_id;
  insert into goods_receipts(clinic_id, order_id, delivery_note, received_by) values (c, o.id, p_delivery_note, auth.uid()) returning id into rc;
  for ln in select value from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    q := coalesce((ln->>'quantity')::integer, 0);
    continue when q <= 0;
    select * into it from purchase_order_items where id = (ln->>'item')::uuid and order_id = o.id for update;
    if it.id is null then raise exception 'Ligne de commande inconnue'; end if;
    if it.received_qty + q > it.quantity then raise exception '« % » : % reçus pour % commandés', it.label, it.received_qty + q, it.quantity; end if;
    if it.kind = 'medicament' and it.drug_id is not null then
      if coalesce(ln->>'lot_number', '') = '' or (ln->>'expiry') is null then raise exception '« % » : numéro de lot et péremption obligatoires', it.label; end if;
      if (ln->>'expiry')::date <= current_date then raise exception '« % » : lot déjà périmé', it.label; end if;
      insert into stock_lots(clinic_id, drug_id, lot_number, expiry, quantity, unit_cost, supplier)
        values (c, it.drug_id, ln->>'lot_number', (ln->>'expiry')::date, q, it.unit_price, sup)
      on conflict (drug_id, lot_number) do update set quantity = stock_lots.quantity + excluded.quantity
      returning id into v_lot;
      insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
        values (c, it.drug_id, v_lot, 'entree', q, 'Réception ' || o.number || ' — ' || sup, auth.uid());
    elsif it.kind = 'piece' and it.spare_part_id is not null then
      update spare_parts set quantity = quantity + q, unit_cost = it.unit_price where id = it.spare_part_id;
    end if;
    insert into goods_receipt_items(clinic_id, receipt_id, order_item_id, quantity, lot_number, expiry)
      values (c, rc, it.id, q, nullif(ln->>'lot_number', ''), nullif(ln->>'expiry', '')::date);
    update purchase_order_items set received_qty = received_qty + q where id = it.id;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Aucune quantité reçue'; end if;
  update purchase_orders set status = case when exists (select 1 from purchase_order_items where order_id = o.id and received_qty < quantity) then 'partiel' else 'recu' end
  where id = o.id;
  return rc;
end $$;

-- rapprochement : la facture du fournisseur ne peut dépasser la valeur reçue (tolérance paramétrable)
create or replace function order_matching(p_order uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'commande', (select total from purchase_orders where id = p_order),
    'recu', (select coalesce(sum(received_qty::bigint * unit_price), 0) from purchase_order_items where order_id = p_order),
    'facture', (select coalesce(sum(amount), 0) from expenses where purchase_order_id = p_order and status <> 'annulee'))
  where exists (select 1 from purchase_orders where id = p_order and clinic_id = current_clinic_id())
$$;

create or replace function invoice_purchase_order(p_order uuid, p_reference text, p_amount bigint, p_date date, p_due date) returns integer
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); o purchase_orders; m jsonb; rest bigint; tol numeric; g record; n integer := 0; left_amt bigint; base bigint; part bigint; cnt integer; i integer := 0;
begin
  if not has_role('admin','comptable','achats') then raise exception 'Réservé à la comptabilité et aux achats'; end if;
  select * into o from purchase_orders where id = p_order and clinic_id = c;
  if o.id is null then raise exception 'Commande introuvable'; end if;
  if coalesce(trim(p_reference), '') = '' then raise exception 'Indiquez le numéro de la facture du fournisseur'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Montant invalide'; end if;
  if exists (select 1 from expenses where supplier_id = o.supplier_id and reference = p_reference and status <> 'annulee') then
    raise exception 'Cette facture du fournisseur est déjà enregistrée'; end if;
  m := order_matching(p_order);
  rest := (m->>'recu')::bigint - (m->>'facture')::bigint;
  select coalesce(invoice_tolerance, 1) into tol from purchase_settings where clinic_id = c;
  if rest <= 0 then raise exception 'Rien à facturer : aucune marchandise reçue non facturée'; end if;
  if p_amount > rest + round(rest * coalesce(tol, 1) / 100) then
    raise exception 'Écart de rapprochement : facture % FCFA pour % FCFA reçus et non facturés', p_amount, rest;
  end if;
  perform seed_chart_of_accounts(c);
  -- une dépense par compte, au prorata de la valeur reçue non encore facturée
  base := (m->>'recu')::bigint;
  select count(distinct account) into cnt from purchase_order_items where order_id = o.id and received_qty > 0;
  left_amt := p_amount;
  for g in select account, sum(received_qty::bigint * unit_price) v from purchase_order_items where order_id = o.id and received_qty > 0 group by account order by 2 loop
    i := i + 1;
    part := case when i = cnt then left_amt else round(p_amount * g.v / base::numeric) end;
    left_amt := left_amt - part;
    continue when part <= 0;
    insert into expenses(clinic_id, supplier_id, reference, expense_date, due_date, account, department_id, label, amount, created_by, purchase_order_id)
      values (c, o.supplier_id, p_reference, coalesce(p_date, current_date), p_due, g.account, o.department_id,
              o.number || ' — ' || coalesce((select label from accounts where clinic_id = c and number = g.account), g.account), part, auth.uid(), o.id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ================================================================ création d'établissement et sauvegarde
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if not registration_open() then raise exception 'Les inscriptions sont fermées pour le moment'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  perform seed_hospital_departments(v_clinic);
  perform seed_chart_of_accounts(v_clinic);
  insert into payroll_settings(clinic_id) values (v_clinic) on conflict do nothing;
  insert into purchase_settings(clinic_id) values (v_clinic) on conflict do nothing;
  return v_clinic;
end $$;

create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs',
  'maintenance_contracts','equipment','equipment_status_log','maintenance_plans','spare_parts','work_orders','work_order_parts',
  'accounts','fiscal_periods','journal_entries','entry_lines','suppliers','expenses','expense_payments',
  'payroll_settings','employees','leaves','pay_runs','payslips','payslip_items',
  'purchase_settings','purchase_requests','purchase_request_items','purchase_orders','purchase_order_items','goods_receipts','goods_receipt_items',
  'access_log','audit_log'];
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if not p_table = any(allowed) then raise exception 'Table non sauvegardable : %', p_table; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
  elsif p_table in ('payroll_settings','purchase_settings') then
    execute format('select coalesce(jsonb_agg(to_jsonb(s)), ''[]'') from %I s where s.clinic_id = $1', p_table) into r using current_clinic_id();
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
      into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  end if;
  return r;
end $$;

-- ================================================================ droits
select apply_tenant_policies('purchase_settings', array['admin']::staff_role[]);
select apply_tenant_policies('purchase_requests', array['admin','achats']::staff_role[]);
select apply_tenant_policies('purchase_request_items', array['admin','achats']::staff_role[]);
select apply_tenant_policies('purchase_orders', array['admin','achats']::staff_role[]);
select apply_tenant_policies('purchase_order_items', array['admin','achats']::staff_role[]);
select apply_tenant_policies('goods_receipts', array['admin','achats']::staff_role[]);
select apply_tenant_policies('goods_receipt_items', array['admin','achats']::staff_role[]);
-- le service des achats gère les fournisseurs et voit les factures liées
drop policy if exists suppliers_select on suppliers;
create policy suppliers_select on suppliers for select using (clinic_id = current_clinic_id() and has_role('admin','comptable','direction','achats','pharmacie','technique'));
drop policy if exists suppliers_write on suppliers;
create policy suppliers_write on suppliers for all using (clinic_id = current_clinic_id() and has_role('admin','comptable','achats'))
  with check (clinic_id = current_clinic_id() and has_role('admin','comptable','achats'));
drop policy if exists expenses_select on expenses;
create policy expenses_select on expenses for select using (clinic_id = current_clinic_id() and has_role('admin','comptable','direction','achats'));
do $$ declare t text; begin
  foreach t in array array['purchase_requests','purchase_orders','goods_receipts'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;
grant select, insert, update, delete on purchase_settings, purchase_requests, purchase_request_items, purchase_orders, purchase_order_items, goods_receipts, goods_receipt_items to authenticated;
grant execute on function submit_purchase_request(uuid, text, date, boolean, jsonb), decide_purchase_request(uuid, boolean, text), order_from_request(uuid, uuid),
  submit_purchase_order(uuid), approve_purchase_order(uuid, boolean), send_purchase_order(uuid), cancel_purchase_order(uuid),
  receive_purchase_order(uuid, text, jsonb), order_matching(uuid), invoice_purchase_order(uuid, text, bigint, date, date) to authenticated;
