-- Gravity Santé — préproduction, lot 3 : facturation automatique, part organisme / part patient,
-- sessions de caisse, bordereaux de tiers payant (CSU, IPM, assurances, gratuités).
-- Idempotent.

-- ---------------------------------------------------------------- lignes : nouveaux types
alter table invoice_items drop constraint if exists invoice_items_kind_check;
alter table invoice_items add constraint invoice_items_kind_check
  check (kind in ('consultation','service','forfait','examen','autre','medicament','sejour','acte'));

-- ---------------------------------------------------------------- factures : tiers payant
alter table invoices add column if not exists payer_id uuid references payers(id) on delete set null;
alter table invoices add column if not exists coverage_rate integer not null default 0;
alter table invoices add column if not exists payer_amount integer not null default 0;
alter table invoices add column if not exists patient_amount integer not null default 0;
alter table invoices add column if not exists payer_status text not null default 'na';
alter table invoices add column if not exists rejection_reason text;
alter table invoices add column if not exists no_coverage boolean not null default false;
alter table invoices add column if not exists admission_id uuid references admissions(id) on delete set null;
alter table invoices add column if not exists prescription_id uuid references prescriptions(id) on delete set null;
do $$ begin
  alter table invoices add constraint invoices_payer_status check (payer_status in ('na','a_envoyer','envoyee','payee','rejetee'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table invoices add constraint invoices_coverage_rate check (coverage_rate between 0 and 100);
exception when duplicate_object then null; end $$;
create index if not exists invoices_payer_idx on invoices(clinic_id, payer_id, payer_status);

-- à la création : appliquer la prise en charge du patient si ses droits sont ouverts
create or replace function invoices_apply_coverage() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if new.no_coverage or new.payer_id is not null then
    if new.payer_id is not null and new.payer_status = 'na' then new.payer_status := 'a_envoyer'; end if;
    return new;
  end if;
  select pa.payer_id, pa.coverage_rate, pa.rights_until, py.active
    into p from patients pa left join payers py on py.id = pa.payer_id where pa.id = new.patient_id;
  if p.payer_id is not null and coalesce(p.active, false) and p.coverage_rate > 0
     and (p.rights_until is null or p.rights_until >= current_date) then
    new.payer_id := p.payer_id;
    new.coverage_rate := p.coverage_rate;
    new.payer_status := 'a_envoyer';
  end if;
  return new;
end $$;
drop trigger if exists invoices_coverage_trg on invoices;
create trigger invoices_coverage_trg before insert on invoices
  for each row execute function invoices_apply_coverage();

-- recalcul : total, part organisme, part patient, statut côté patient
create or replace function recompute_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sub integer; v_paid integer; v_inv invoices%rowtype; v_total integer; v_payer integer; v_patient integer;
begin
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then return; end if;
  select coalesce(sum(quantity * unit_price),0) into v_sub from invoice_items where invoice_id = p_invoice;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = p_invoice;
  v_total := greatest(v_sub - v_inv.discount, 0);
  v_payer := case when v_inv.payer_id is null then 0 else round(v_total * v_inv.coverage_rate / 100.0)::integer end;
  v_patient := v_total - v_payer;
  update invoices set
    subtotal = v_sub, total = v_total, payer_amount = v_payer, patient_amount = v_patient, paid = v_paid,
    status = case
      when v_inv.status = 'annulee' then 'annulee'
      when v_total > 0 and v_paid >= v_patient then 'payee'
      when v_paid > 0 then 'partielle'
      else 'impayee' end,
    updated_at = now()
  where id = p_invoice;
end $$;

create or replace function trg_invoice_discount() returns trigger language plpgsql as $$
begin
  if new.discount is distinct from old.discount or new.coverage_rate is distinct from old.coverage_rate
     or new.payer_id is distinct from old.payer_id then
    perform recompute_invoice(new.id);
  end if;
  return null;
end $$;
drop trigger if exists invoices_discount on invoices;
create trigger invoices_discount after update of discount, coverage_rate, payer_id on invoices
  for each row execute function trg_invoice_discount();

-- ---------------------------------------------------------------- sessions de caisse
create table if not exists cash_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  cashier_id uuid not null references profiles(id) on delete restrict,
  opened_at timestamptz not null default now(),
  opening_float integer not null default 0 check (opening_float >= 0),
  closed_at timestamptz,
  expected_cash integer,
  counted_cash integer,
  difference integer,
  totals jsonb,
  notes text,
  auto_opened boolean not null default false
);
create unique index if not exists cash_sessions_one_open on cash_sessions(cashier_id) where closed_at is null;
create index if not exists cash_sessions_idx on cash_sessions(clinic_id, opened_at desc);

alter table payments add column if not exists session_id uuid references cash_sessions(id) on delete set null;

-- pas de trop-perçu sur la part patient ; rattachement à la session de caisse de l'agent
create or replace function trg_payment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_inv invoices%rowtype; v_paid integer; v_sess uuid;
begin
  select * into v_inv from invoices where id = new.invoice_id;
  if v_inv.status = 'annulee' then raise exception 'Facture annulée : paiement impossible'; end if;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = new.invoice_id and id <> new.id;
  if v_paid + new.amount > v_inv.total - v_inv.payer_amount then
    raise exception 'Le paiement dépasse le reste à charge du patient (% FCFA)', v_inv.total - v_inv.payer_amount - v_paid;
  end if;
  if tg_op = 'INSERT' and new.session_id is null and new.received_by is not null then
    select id into v_sess from cash_sessions where cashier_id = new.received_by and closed_at is null;
    if v_sess is null then
      insert into cash_sessions(clinic_id, cashier_id, auto_opened) values (new.clinic_id, new.received_by, true) returning id into v_sess;
    end if;
    new.session_id := v_sess;
  end if;
  return new;
end $$;

create or replace function open_cash_session(p_float integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin','accueil','caisse') then raise exception 'Réservé à la caisse'; end if;
  if exists (select 1 from cash_sessions where cashier_id = auth.uid() and closed_at is null) then
    raise exception 'Votre caisse est déjà ouverte';
  end if;
  insert into cash_sessions(clinic_id, cashier_id, opening_float) values (current_clinic_id(), auth.uid(), greatest(coalesce(p_float, 0), 0))
    returning id into v;
  return v;
end $$;

create or replace function close_cash_session(p_counted integer, p_notes text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s cash_sessions; v_cash integer; v_totals jsonb;
begin
  select * into s from cash_sessions where cashier_id = auth.uid() and closed_at is null for update;
  if s.id is null then raise exception 'Aucune caisse ouverte'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Indiquez le montant compté'; end if;
  select coalesce(sum(amount) filter (where method = 'especes'), 0),
         coalesce(jsonb_object_agg(method, total), '{}'::jsonb)
    into v_cash, v_totals
    from (select method, sum(amount) total, sum(amount) amount from payments where session_id = s.id group by method) t;
  if abs(s.opening_float + v_cash - p_counted) > 0 and coalesce(trim(p_notes), '') = '' then
    raise exception 'Écart de % FCFA : une explication est obligatoire', p_counted - (s.opening_float + v_cash);
  end if;
  update cash_sessions set closed_at = now(), expected_cash = s.opening_float + v_cash, counted_cash = p_counted,
    difference = p_counted - (s.opening_float + v_cash), totals = v_totals, notes = p_notes
  where id = s.id;
  return s.id;
end $$;

-- ---------------------------------------------------------------- bordereaux de tiers payant
create table if not exists claim_batches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  payer_id uuid not null references payers(id) on delete restrict,
  number integer not null default 0,
  status text not null default 'preparee' check (status in ('preparee','envoyee','payee','partielle')),
  total integer not null default 0,
  paid_amount integer not null default 0,
  sent_at timestamptz,
  settled_at timestamptz,
  payment_reference text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (clinic_id, number)
);
alter table invoices add column if not exists batch_id uuid references claim_batches(id) on delete set null;

create or replace function create_claim_batch(p_payer uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_total integer;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la facturation'; end if;
  select coalesce(sum(payer_amount), 0) into v_total from invoices
    where clinic_id = current_clinic_id() and payer_id = p_payer and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0;
  if v_total = 0 then raise exception 'Aucune facture à transmettre pour cet organisme'; end if;
  insert into claim_batches(clinic_id, payer_id, number, total, created_by)
    values (current_clinic_id(), p_payer, next_counter(current_clinic_id(), 'batch'), v_total, auth.uid()) returning id into v;
  update invoices set batch_id = v, payer_status = 'envoyee'
    where clinic_id = current_clinic_id() and payer_id = p_payer and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0;
  return v;
end $$;

create or replace function settle_claim_batch(p_batch uuid, p_amount integer, p_reference text, p_rejected uuid[], p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare b claim_batches; v_ok integer;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la facturation'; end if;
  select * into b from claim_batches where id = p_batch and clinic_id = current_clinic_id() for update;
  if b.id is null then raise exception 'Bordereau introuvable'; end if;
  if coalesce(array_length(p_rejected, 1), 0) > 0 and coalesce(trim(p_reason), '') = '' then
    raise exception 'Indiquez le motif du rejet';
  end if;
  update invoices set payer_status = 'rejetee', rejection_reason = p_reason, batch_id = null
    where batch_id = p_batch and id = any(coalesce(p_rejected, '{}'));
  update invoices set payer_status = 'payee' where batch_id = p_batch;
  select coalesce(sum(payer_amount), 0) into v_ok from invoices where batch_id = p_batch;
  update claim_batches set paid_amount = coalesce(p_amount, v_ok), payment_reference = p_reference, settled_at = now(),
    status = case when coalesce(p_amount, v_ok) >= b.total then 'payee' else 'partielle' end
  where id = p_batch;
end $$;

-- une facture rejetée corrigée peut être renvoyée
create or replace function resubmit_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la facturation'; end if;
  update invoices set payer_status = 'a_envoyer', rejection_reason = null
    where id = p_invoice and clinic_id = current_clinic_id() and payer_status = 'rejetee';
end $$;

-- ---------------------------------------------------------------- droits
alter table cash_sessions enable row level security;
drop policy if exists cash_sessions_select on cash_sessions;
create policy cash_sessions_select on cash_sessions for select
  using (clinic_id = current_clinic_id() and (cashier_id = auth.uid() or has_role('admin','direction')));
select apply_tenant_policies('claim_batches', array['admin','caisse']::staff_role[]);
-- la direction lit la facturation
drop policy if exists invoices_select on invoices;
create policy invoices_select on invoices for select using (clinic_id = current_clinic_id());

do $$ declare t text; begin
  foreach t in array array['cash_sessions','claim_batches'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;

grant select on cash_sessions to authenticated;
grant select, insert, update, delete on claim_batches to authenticated;
grant execute on function open_cash_session(integer), close_cash_session(integer, text), create_claim_batch(uuid),
  settle_claim_batch(uuid, integer, text, uuid[], text), resubmit_invoice(uuid) to authenticated;

-- factures existantes : recalcul des nouvelles colonnes
do $$ declare i uuid; begin
  for i in select id from invoices loop perform recompute_invoice(i); end loop;
end $$;
