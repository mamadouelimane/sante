-- Lot 53 : pharmacie — vente au comptoir (clients externes), préparations magistrales et
-- pharmacovigilance (déclaration des effets indésirables).

alter table drugs add column if not exists otc boolean not null default false;   -- vente libre (sans ordonnance)
alter table stock_moves drop constraint if exists stock_moves_kind_check;
alter table stock_moves add constraint stock_moves_kind_check
  check (kind in ('entree', 'dispensation', 'ajustement', 'perime', 'retour', 'vente', 'preparation'));

-- ================================================================ vente au comptoir
create table if not exists counter_sales (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  customer_name text check (customer_name is null or length(customer_name) <= 120),
  customer_phone text check (customer_phone is null or length(customer_phone) <= 30),
  external_prescriber text check (external_prescriber is null or length(external_prescriber) <= 120),
  external_rx_date date,
  total integer not null check (total >= 0),
  method text not null check (method in ('especes', 'wave', 'orange_money', 'carte', 'autre')),
  reference text,
  session_id uuid references cash_sessions(id) on delete set null,
  sold_by uuid references profiles(id) on delete set null default auth.uid(),
  sold_at timestamptz not null default now(),
  status text not null default 'payee' check (status in ('payee', 'annulee')),
  cancel_reason text,
  cancelled_at timestamptz,
  unique (clinic_id, number)
);
create table if not exists counter_sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references counter_sales(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  drug_id uuid not null references drugs(id) on delete restrict,
  label text not null,
  quantity integer not null check (quantity > 0),
  unit_price integer not null check (unit_price >= 0),
  lots jsonb not null default '[]'::jsonb      -- [{lot_id, qty}] pour remettre en stock en cas d'annulation
);
create index if not exists counter_sales_day on counter_sales(clinic_id, sold_at desc);

-- ================================================================ préparations magistrales
create table if not exists preparations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  patient_id uuid references patients(id) on delete set null,
  name text not null check (length(name) between 2 and 150),
  formula text not null check (length(formula) between 2 and 2000),
  components jsonb not null default '[]'::jsonb,   -- [{drug_id, label, qty}]
  quantity_made numeric not null check (quantity_made > 0),
  unit text not null default 'flacon',
  lot_number text not null,
  expiry date not null,
  prepared_by uuid references profiles(id) on delete set null default auth.uid(),
  prepared_at timestamptz not null default now(),
  verified_by uuid references profiles(id) on delete set null,
  verified_at timestamptz,
  status text not null default 'preparee' check (status in ('preparee', 'verifiee', 'delivree', 'detruite')),
  delivered_at timestamptz,
  unique (clinic_id, number)
);

-- ================================================================ pharmacovigilance
create table if not exists adverse_drug_reactions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  patient_id uuid not null references patients(id) on delete cascade,
  drug_id uuid references drugs(id) on delete set null,
  drug_name text not null,
  lot_number text,
  indication text,
  started_on date,
  reaction text not null check (length(reaction) between 5 and 2000),
  onset_date date not null,
  seriousness text not null check (seriousness in ('non_grave', 'hospitalisation', 'pronostic_vital', 'incapacite', 'anomalie_congenitale', 'deces')),
  outcome text not null default 'en_cours' check (outcome in ('guerison', 'guerison_sequelles', 'en_cours', 'deces', 'inconnu')),
  action_taken text not null default 'arret' check (action_taken in ('arret', 'reduction', 'aucune', 'inconnu')),
  rechallenge text not null default 'non_fait' check (rechallenge in ('non_fait', 'positive', 'negative')),
  other_drugs text,
  added_to_allergies boolean not null default false,
  reported_by uuid references profiles(id) on delete set null default auth.uid(),
  reported_at timestamptz not null default now(),
  status text not null default 'declaree' check (status in ('declaree', 'transmise')),
  transmitted_at timestamptz,
  national_ref text,
  unique (clinic_id, number)
);
create index if not exists adr_drug on adverse_drug_reactions(clinic_id, drug_id);

alter table counter_sales enable row level security;
alter table counter_sale_items enable row level security;
alter table preparations enable row level security;
alter table adverse_drug_reactions enable row level security;
drop policy if exists counter_sales_select on counter_sales;
drop policy if exists counter_sale_items_select on counter_sale_items;
drop policy if exists preparations_select on preparations;
drop policy if exists adr_select on adverse_drug_reactions;
create policy counter_sales_select on counter_sales for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'caisse', 'comptable', 'direction'));
create policy counter_sale_items_select on counter_sale_items for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'caisse', 'comptable', 'direction'));
create policy preparations_select on preparations for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'medecin', 'infirmier'));
create policy adr_select on adverse_drug_reactions for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'medecin', 'infirmier', 'qualite', 'direction'));
grant select on counter_sales, counter_sale_items, preparations, adverse_drug_reactions to authenticated;
revoke all on counter_sales, counter_sale_items, preparations, adverse_drug_reactions from anon;
grant all on counter_sales, counter_sale_items, preparations, adverse_drug_reactions to service_role;
drop trigger if exists counter_sales_audit on counter_sales;
drop trigger if exists preparations_audit on preparations;
drop trigger if exists adr_audit on adverse_drug_reactions;
create trigger counter_sales_audit after insert or update or delete on counter_sales for each row execute function trg_audit();
create trigger preparations_audit after insert or update or delete on preparations for each row execute function trg_audit();
create trigger adr_audit after insert or update or delete on adverse_drug_reactions for each row execute function trg_audit();

-- sortie de stock « premier périmé, premier sorti » ; renvoie [{lot_id, qty}]
create or replace function take_stock(p_drug uuid, p_qty integer, p_kind text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_left integer; v_take integer; l record; out jsonb := '[]'::jsonb; d drugs;
begin
  select * into d from drugs where id = p_drug and clinic_id = current_clinic_id();
  if d.id is null then raise exception 'Médicament introuvable'; end if;
  select coalesce(sum(quantity), 0) into v_left from stock_lots where drug_id = p_drug and quantity > 0 and expiry > current_date;
  if v_left < p_qty then raise exception 'Stock insuffisant pour % : % disponible(s) hors lots périmés', d.dci, v_left; end if;
  v_left := p_qty;
  for l in select id, quantity from stock_lots where drug_id = p_drug and quantity > 0 and expiry > current_date order by expiry, received_at for update loop
    exit when v_left = 0;
    v_take := least(v_left, l.quantity);
    update stock_lots set quantity = quantity - v_take where id = l.id;
    insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id) values (d.clinic_id, p_drug, l.id, p_kind, -v_take, p_reason, auth.uid());
    out := out || jsonb_build_object('lot_id', l.id, 'qty', v_take);
    v_left := v_left - v_take;
  end loop;
  return out;
end $$;
revoke all on function take_stock(uuid, integer, text, text) from public, anon, authenticated;

create or replace function counter_sale(p_items jsonb, p_customer text, p_phone text, p_prescriber text, p_rx_date date, p_method text, p_reference text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; it jsonb; d drugs; q integer; v_total integer := 0; v_rx boolean := false; v_lots jsonb;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if p_method not in ('especes', 'wave', 'orange_money', 'carte', 'autre') then raise exception 'Moyen de paiement inconnu'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Ajoutez au moins un médicament'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into d from drugs where id = (it->>'drug_id')::uuid and clinic_id = current_clinic_id() and active;
    if d.id is null then raise exception 'Médicament introuvable'; end if;
    q := (it->>'qty')::integer;
    if q is null or q <= 0 then raise exception 'Quantité invalide pour %', d.dci; end if;
    if not d.otc then v_rx := true; end if;
    v_total := v_total + q * coalesce(d.price, 0);
  end loop;
  if v_rx and (coalesce(trim(p_prescriber), '') = '' or p_rx_date is null) then
    raise exception 'Médicament sur ordonnance : indiquez le prescripteur et la date de l''ordonnance';
  end if;
  if v_rx and (p_rx_date > current_date or p_rx_date < current_date - 90) then raise exception 'Ordonnance de plus de 3 mois ou datée dans le futur'; end if;
  insert into counter_sales(clinic_id, number, customer_name, customer_phone, external_prescriber, external_rx_date, total, method, reference, session_id)
  values (current_clinic_id(), next_counter(current_clinic_id(), 'vente_comptoir'), nullif(trim(p_customer), ''), nullif(trim(p_phone), ''),
          nullif(trim(p_prescriber), ''), p_rx_date, v_total, p_method, nullif(trim(p_reference), ''), my_open_session())
  returning id into v;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into d from drugs where id = (it->>'drug_id')::uuid;
    q := (it->>'qty')::integer;
    v_lots := take_stock(d.id, q, 'vente', 'Vente au comptoir');
    insert into counter_sale_items(sale_id, clinic_id, drug_id, label, quantity, unit_price, lots)
    values (v, current_clinic_id(), d.id, trim(d.dci || ' ' || coalesce(d.strength, '') || ' ' || coalesce(d.form, '')), q, coalesce(d.price, 0), v_lots);
  end loop;
  return v;
end $$;

create or replace function cancel_counter_sale(p_sale uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare s counter_sales; it counter_sale_items; l jsonb;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select * into s from counter_sales where id = p_sale and clinic_id = current_clinic_id() for update;
  if s.id is null then raise exception 'Vente introuvable'; end if;
  if s.status <> 'payee' then raise exception 'Vente déjà annulée'; end if;
  if s.sold_at::date <> current_date then raise exception 'Seules les ventes du jour peuvent être annulées'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif obligatoire'; end if;
  if exists (select 1 from cash_sessions where id = s.session_id and closed_at is not null) then raise exception 'La caisse de cette vente est déjà clôturée'; end if;
  for it in select * from counter_sale_items where sale_id = s.id loop
    for l in select * from jsonb_array_elements(it.lots) loop
      update stock_lots set quantity = quantity + (l->>'qty')::integer where id = (l->>'lot_id')::uuid;
      insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
      values (s.clinic_id, it.drug_id, (l->>'lot_id')::uuid, 'retour', (l->>'qty')::integer, 'Annulation vente n° ' || s.number, auth.uid());
    end loop;
  end loop;
  update counter_sales set status = 'annulee', cancel_reason = trim(p_reason), cancelled_at = now() where id = s.id;
end $$;

-- caisse : les ventes au comptoir en espèces entrent dans le montant attendu
create or replace function close_cash_session(p_counted integer, p_notes text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s cash_sessions; v_cash integer; v_totals jsonb; v_dep integer; v_ref integer; v_sales integer;
begin
  select * into s from cash_sessions where cashier_id = auth.uid() and closed_at is null for update;
  if s.id is null then raise exception 'Aucune caisse ouverte'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Indiquez le montant compté'; end if;
  select coalesce(sum(amount) filter (where method = 'especes'), 0),
         coalesce(jsonb_object_agg(method, total), '{}'::jsonb)
    into v_cash, v_totals
    from (select method, sum(amount) total, sum(amount) amount from payments where session_id = s.id group by method) t;
  select coalesce(sum(amount), 0) into v_dep from patient_deposits where session_id = s.id;
  select coalesce(sum(amount), 0) into v_ref from deposit_refunds where session_id = s.id;
  select coalesce(sum(total), 0) into v_sales from counter_sales where session_id = s.id and status = 'payee' and method = 'especes';
  v_cash := v_cash + v_dep - v_ref + v_sales;
  v_totals := v_totals || jsonb_build_object('avances_especes', v_dep, 'remboursements_especes', v_ref, 'ventes_comptoir_especes', v_sales);
  if abs(s.opening_float + v_cash - p_counted) > 0 and coalesce(trim(p_notes), '') = '' then
    raise exception 'Écart de % FCFA : une explication est obligatoire', p_counted - (s.opening_float + v_cash);
  end if;
  update cash_sessions set closed_at = now(), expected_cash = s.opening_float + v_cash, counted_cash = p_counted,
    difference = p_counted - (s.opening_float + v_cash), totals = v_totals, notes = p_notes
  where id = s.id;
  return s.id;
end $$;

-- comptabilisation des ventes au comptoir : trésorerie au débit, 701 Ventes de médicaments au crédit
do $$ begin
  alter table journal_entries drop constraint if exists journal_entries_source_type_check;
  alter table journal_entries add constraint journal_entries_source_type_check check (source_type in ('facture', 'annulation', 'paiement', 'reglement_organisme', 'depense', 'paiement_depense', 'manuel', 'paie', 'paiement_paie', 'avance', 'remboursement_avance', 'vente_comptoir'));
end $$;
create or replace function post_counter_sales(p_until date) returns integer
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r record; e uuid; n int := 0;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  for r in select * from counter_sales s where s.clinic_id = c and s.status = 'payee' and s.sold_at::date <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'vente_comptoir' and j.source_id = s.id) loop
    if period_closed(c, r.sold_at::date) then continue; end if;
    e := new_entry(c, treasury_journal(r.method), r.sold_at::date, 'Vente au comptoir n° ' || r.number, 'vente_comptoir', r.id);
    perform add_line(e, c, treasury_account(r.method), r.total, 0, coalesce(r.reference, r.method), null, null);
    perform add_line(e, c, '701', 0, r.total, 'Vente au comptoir n° ' || r.number, null, null);
    update journal_entries set status = 'validee' where id = e;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ================================================================ préparations
create or replace function make_preparation(p_patient uuid, p_name text, p_formula text, p_components jsonb, p_quantity numeric, p_unit text, p_days integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; it jsonb; d drugs; q integer; comps jsonb := '[]'::jsonb; n integer;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if p_patient is not null and not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'Durée de conservation entre 1 et 365 jours'; end if;
  for it in select * from jsonb_array_elements(coalesce(p_components, '[]'::jsonb)) loop
    select * into d from drugs where id = (it->>'drug_id')::uuid and clinic_id = current_clinic_id();
    if d.id is null then raise exception 'Composant introuvable'; end if;
    q := (it->>'qty')::integer;
    if q is null or q <= 0 then raise exception 'Quantité invalide pour %', d.dci; end if;
    perform take_stock(d.id, q, 'preparation', 'Préparation : ' || left(p_name, 60));
    comps := comps || jsonb_build_object('drug_id', d.id, 'label', d.dci || ' ' || coalesce(d.strength, ''), 'qty', q);
  end loop;
  n := next_counter(current_clinic_id(), 'preparation');
  insert into preparations(clinic_id, number, patient_id, name, formula, components, quantity_made, unit, lot_number, expiry)
  values (current_clinic_id(), n, p_patient, trim(p_name), trim(p_formula), comps, p_quantity, coalesce(nullif(trim(p_unit), ''), 'flacon'),
          'PM' || to_char(now(), 'YYMMDD') || '-' || lpad(n::text, 4, '0'), current_date + p_days)
  returning id into v;
  return v;
end $$;

create or replace function preparation_action(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare p preparations;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select * into p from preparations where id = p_id and clinic_id = current_clinic_id() for update;
  if p.id is null then raise exception 'Préparation introuvable'; end if;
  if p_action = 'verifier' then
    if p.status <> 'preparee' then raise exception 'Préparation déjà vérifiée'; end if;
    if p.prepared_by = auth.uid() then raise exception 'La vérification doit être faite par un autre pharmacien'; end if;
    update preparations set status = 'verifiee', verified_by = auth.uid(), verified_at = now() where id = p_id;
  elsif p_action = 'delivrer' then
    if p.status <> 'verifiee' then raise exception 'Préparation non vérifiée : délivrance impossible'; end if;
    if p.expiry < current_date then raise exception 'Préparation périmée'; end if;
    update preparations set status = 'delivree', delivered_at = now() where id = p_id;
  elsif p_action = 'detruire' then
    if p.status = 'delivree' then raise exception 'Préparation déjà délivrée'; end if;
    update preparations set status = 'detruite' where id = p_id;
  else raise exception 'Action inconnue'; end if;
end $$;

-- ================================================================ pharmacovigilance
create or replace function report_adr(p_patient uuid, p_drug uuid, p_drug_name text, p_lot text, p_indication text, p_started date, p_reaction text,
  p_onset date, p_seriousness text, p_outcome text, p_action text, p_rechallenge text, p_other text, p_allergy boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; p patients; d drugs; v_name text; u uuid; n integer;
begin
  if not has_role('admin', 'pharmacie', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  if p_drug is not null then select * into d from drugs where id = p_drug and clinic_id = current_clinic_id(); end if;
  v_name := coalesce(nullif(trim(p_drug_name), ''), case when d.id is not null then d.dci || ' ' || coalesce(d.strength, '') end);
  if v_name is null then raise exception 'Indiquez le médicament suspecté'; end if;
  if p_onset is null or p_onset > current_date then raise exception 'Date d''apparition invalide'; end if;
  n := next_counter(current_clinic_id(), 'pharmacovigilance');
  insert into adverse_drug_reactions(clinic_id, number, patient_id, drug_id, drug_name, lot_number, indication, started_on, reaction, onset_date,
                                     seriousness, outcome, action_taken, rechallenge, other_drugs, added_to_allergies)
  values (current_clinic_id(), n, p_patient, d.id, trim(v_name), nullif(trim(p_lot), ''), nullif(trim(p_indication), ''), p_started, trim(p_reaction), p_onset,
          p_seriousness, coalesce(p_outcome, 'en_cours'), coalesce(p_action, 'arret'), coalesce(p_rechallenge, 'non_fait'), nullif(trim(p_other), ''), coalesce(p_allergy, false))
  returning id into v;
  -- le médicament devient une allergie connue : il sera signalé à chaque prescription
  if coalesce(p_allergy, false) then
    update patients set allergies = array(select distinct unnest(coalesce(allergies, '{}') || array[coalesce(d.dci, trim(v_name))])) where id = p_patient;
  end if;
  if p_seriousness <> 'non_grave' then
    for u in select id from profiles where clinic_id = current_clinic_id() and active and role in ('admin', 'pharmacie') loop
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (current_clinic_id(), u, 'critical', 'Effet indésirable grave déclaré', trim(v_name) || ' — ' || left(trim(p_reaction), 120), '/pharmacie/vigilance/' || v, p_patient);
    end loop;
  end if;
  return v;
end $$;

create or replace function transmit_adr(p_id uuid, p_ref text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  update adverse_drug_reactions set status = 'transmise', transmitted_at = now(), national_ref = nullif(trim(p_ref), '')
   where id = p_id and clinic_id = current_clinic_id() and status = 'declaree';
  if not found then raise exception 'Déclaration introuvable ou déjà transmise'; end if;
end $$;

revoke all on function counter_sale(jsonb, text, text, text, date, text, text), cancel_counter_sale(uuid, text), post_counter_sales(date),
  make_preparation(uuid, text, text, jsonb, numeric, text, integer), preparation_action(uuid, text),
  report_adr(uuid, uuid, text, text, text, date, text, date, text, text, text, text, text, boolean), transmit_adr(uuid, text) from public, anon;
grant execute on function counter_sale(jsonb, text, text, text, date, text, text), cancel_counter_sale(uuid, text), post_counter_sales(date),
  make_preparation(uuid, text, text, jsonb, numeric, text, integer), preparation_action(uuid, text),
  report_adr(uuid, uuid, text, text, text, date, text, date, text, text, text, text, text, boolean), transmit_adr(uuid, text) to authenticated;

-- éléments en attente d'écriture non couverts par pending_postings() : avances, remboursements, ventes au comptoir
create or replace function pending_postings_extra() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'avances', (select count(*) from patient_deposits d where d.clinic_id = current_clinic_id()
                 and not exists (select 1 from journal_entries j where j.clinic_id = d.clinic_id and j.source_type = 'avance' and j.source_id = d.id))
             + (select count(*) from deposit_refunds f where f.clinic_id = current_clinic_id()
                 and not exists (select 1 from journal_entries j where j.clinic_id = f.clinic_id and j.source_type = 'remboursement_avance' and j.source_id = f.id)),
    'ventes_comptoir', (select count(*) from counter_sales s where s.clinic_id = current_clinic_id() and s.status = 'payee'
                 and not exists (select 1 from journal_entries j where j.clinic_id = s.clinic_id and j.source_type = 'vente_comptoir' and j.source_id = s.id)))
  where has_role('admin', 'comptable', 'direction')
$$;
revoke all on function pending_postings_extra() from public, anon;
grant execute on function pending_postings_extra() to authenticated;
