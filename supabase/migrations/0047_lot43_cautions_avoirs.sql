-- Lot 43 : cautions et provisions (avances des patients) et avoirs sur facture.
-- Caution / provision : encaissée en caisse (comptée dans la caisse du jour), imputée ensuite sur
-- les factures du patient (paiement « caution »), le reliquat est remboursé.
-- Avoir : réduction accordée sur la part patient d'une facture ; il solde le reste à payer
-- (paiement « avoir ») et l'excédent devient un crédit du patient (avance remboursable ou imputable).
-- Comptabilité : avances reçues 419, remises accordées 7069.

-- moyens de règlement internes
do $$ begin
  alter table payments drop constraint if exists payments_method_check;
  alter table payments add constraint payments_method_check check (method in ('especes', 'wave', 'orange_money', 'carte', 'assurance', 'autre', 'caution', 'avoir'));
end $$;

create or replace function treasury_account(p_method text) returns text language sql immutable as $$
  select case p_method when 'especes' then '571' when 'wave' then '5215' when 'orange_money' then '5216'
                       when 'carte' then '521' when 'banque' then '521' when 'assurance' then '4112'
                       when 'caution' then '419' when 'avoir' then '7069' else '571' end
$$;
create or replace function treasury_journal(p_method text) returns text language sql immutable as $$
  select case p_method when 'especes' then 'CA' when 'wave' then 'MM' when 'orange_money' then 'MM' when 'assurance' then 'OD'
                       when 'caution' then 'OD' when 'avoir' then 'VT' when 'autre' then 'CA' else 'BQ' end
$$;

-- ---------------------------------------------------------------- avances (cautions, provisions, crédits d'avoir)
create table if not exists patient_deposits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  number integer not null default 0,
  kind text not null check (kind in ('caution', 'provision', 'avoir')),
  amount integer not null check (amount > 0),
  method text check (method in ('especes', 'wave', 'orange_money', 'carte', 'autre')),
  reference text,
  credit_note_id uuid,
  applied integer not null default 0,
  refunded integer not null default 0,
  status text not null default 'disponible' check (status in ('disponible', 'soldee')),
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  received_at timestamptz not null default now(),
  session_id uuid references cash_sessions(id) on delete set null,
  notes text,
  check (applied + refunded <= amount),
  check ((kind = 'avoir') = (method is null))
);
create index if not exists patient_deposits_patient on patient_deposits(patient_id, received_at desc);

create table if not exists deposit_refunds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  deposit_id uuid not null references patient_deposits(id) on delete cascade,
  amount integer not null check (amount > 0),
  method text not null check (method in ('especes', 'wave', 'orange_money', 'carte', 'autre')),
  reference text,
  refunded_by uuid references profiles(id) on delete set null default auth.uid(),
  refunded_at timestamptz not null default now(),
  session_id uuid references cash_sessions(id) on delete set null
);

create table if not exists credit_notes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  invoice_id uuid not null references invoices(id) on delete restrict,
  number integer not null default 0,
  amount integer not null check (amount > 0),
  reason text not null check (length(trim(reason)) >= 5),
  settled integer not null default 0,
  credited integer not null default 0,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists credit_notes_invoice on credit_notes(invoice_id);

alter table patient_deposits enable row level security;
alter table deposit_refunds enable row level security;
alter table credit_notes enable row level security;
drop policy if exists patient_deposits_select on patient_deposits;
drop policy if exists deposit_refunds_select on deposit_refunds;
drop policy if exists credit_notes_select on credit_notes;
create policy patient_deposits_select on patient_deposits for select using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','direction','comptable'));
create policy deposit_refunds_select on deposit_refunds for select using (clinic_id = current_clinic_id() and has_role('admin','caisse','direction','comptable'));
create policy credit_notes_select on credit_notes for select using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','direction','comptable'));
grant select on patient_deposits, deposit_refunds, credit_notes to authenticated;
revoke all on patient_deposits, deposit_refunds, credit_notes from anon;
grant all on patient_deposits, deposit_refunds, credit_notes to service_role;
drop trigger if exists patient_deposits_audit on patient_deposits;
create trigger patient_deposits_audit after insert or update or delete on patient_deposits for each row execute function trg_audit();
drop trigger if exists deposit_refunds_audit on deposit_refunds;
create trigger deposit_refunds_audit after insert or update or delete on deposit_refunds for each row execute function trg_audit();
drop trigger if exists credit_notes_audit on credit_notes;
create trigger credit_notes_audit after insert or update or delete on credit_notes for each row execute function trg_audit();

-- caisse ouverte du caissier (ouverte automatiquement si besoin, comme pour les paiements)
create or replace function my_open_session() returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from cash_sessions where cashier_id = auth.uid() and closed_at is null;
  if v is null then
    insert into cash_sessions(clinic_id, cashier_id, opening_float, auto_opened) values (current_clinic_id(), auth.uid(), 0, true) returning id into v;
  end if;
  return v;
end $$;
revoke execute on function my_open_session() from public, anon, authenticated;

create or replace function receive_deposit(p_patient uuid, p_kind text, p_amount integer, p_method text, p_reference text, p_admission uuid, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la caisse'; end if;
  if p_kind not in ('caution', 'provision') then raise exception 'Type d''avance inconnu'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Montant invalide'; end if;
  if p_method not in ('especes', 'wave', 'orange_money', 'carte', 'autre') then raise exception 'Moyen de paiement inconnu'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if p_admission is not null and not exists (select 1 from admissions where id = p_admission and patient_id = p_patient) then raise exception 'Séjour introuvable'; end if;
  insert into patient_deposits(clinic_id, patient_id, admission_id, number, kind, amount, method, reference, session_id, notes)
    values (current_clinic_id(), p_patient, p_admission, next_counter(current_clinic_id(), 'avance'), p_kind, p_amount, p_method, nullif(trim(p_reference), ''),
            case when p_method = 'especes' then my_open_session() end, nullif(trim(p_notes), ''))
    returning id into v;
  return v;
end $$;

-- imputation d'une avance sur une facture du même patient (dans la limite du reste à payer)
create or replace function apply_deposit(p_deposit uuid, p_invoice uuid, p_amount integer)
returns integer language plpgsql security definer set search_path = public as $$
declare d patient_deposits; i invoices; v_due integer; v_amt integer;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la caisse'; end if;
  select * into d from patient_deposits where id = p_deposit and clinic_id = current_clinic_id() for update;
  if d.id is null then raise exception 'Avance introuvable'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = current_clinic_id() for update;
  if i.id is null then raise exception 'Facture introuvable'; end if;
  if i.patient_id <> d.patient_id then raise exception 'L''avance et la facture ne concernent pas le même patient'; end if;
  if i.status = 'annulee' then raise exception 'Facture annulée'; end if;
  v_due := i.patient_amount - i.paid;
  v_amt := least(coalesce(p_amount, d.amount - d.applied - d.refunded), d.amount - d.applied - d.refunded, v_due);
  if v_amt <= 0 then raise exception 'Rien à imputer (avance épuisée ou facture déjà réglée)'; end if;
  insert into payments(invoice_id, clinic_id, amount, method, reference, received_by)
    values (i.id, i.clinic_id, v_amt, 'caution', (case d.kind when 'avoir' then 'Crédit d''avoir n° ' else initcap(d.kind) || ' n° ' end) || d.number, auth.uid());
  update patient_deposits set applied = applied + v_amt,
    status = case when applied + v_amt + refunded >= amount then 'soldee' else 'disponible' end where id = d.id;
  return v_amt;
end $$;

create or replace function refund_deposit(p_deposit uuid, p_amount integer, p_method text, p_reference text)
returns uuid language plpgsql security definer set search_path = public as $$
declare d patient_deposits; v uuid;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la caisse'; end if;
  select * into d from patient_deposits where id = p_deposit and clinic_id = current_clinic_id() for update;
  if d.id is null then raise exception 'Avance introuvable'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > d.amount - d.applied - d.refunded then
    raise exception 'Montant à rembourser invalide (disponible : % FCFA)', d.amount - d.applied - d.refunded;
  end if;
  if p_method not in ('especes', 'wave', 'orange_money', 'carte', 'autre') then raise exception 'Moyen de remboursement inconnu'; end if;
  insert into deposit_refunds(clinic_id, deposit_id, amount, method, reference, session_id)
    values (d.clinic_id, d.id, p_amount, p_method, nullif(trim(p_reference), ''), case when p_method = 'especes' then my_open_session() end)
    returning id into v;
  update patient_deposits set refunded = refunded + p_amount,
    status = case when applied + refunded + p_amount >= amount then 'soldee' else 'disponible' end where id = d.id;
  return v;
end $$;

-- avoir : solde d'abord le reste à payer, l'excédent devient un crédit du patient
create or replace function create_credit_note(p_invoice uuid, p_amount integer, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare i invoices; v uuid; v_num integer; v_settle integer; v_credit integer; v_already integer;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la caisse'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = current_clinic_id() for update;
  if i.id is null then raise exception 'Facture introuvable'; end if;
  if i.status = 'annulee' then raise exception 'Facture annulée : un avoir est inutile'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Motif de l''avoir obligatoire'; end if;
  select coalesce(sum(amount), 0) into v_already from credit_notes where invoice_id = i.id;
  if p_amount is null or p_amount <= 0 or p_amount > i.patient_amount - v_already then
    raise exception 'L''avoir ne peut dépasser la part patient restante (% FCFA)', i.patient_amount - v_already;
  end if;
  v_num := next_counter(i.clinic_id, 'avoir');
  v_settle := least(p_amount, greatest(i.patient_amount - i.paid, 0));
  v_credit := p_amount - v_settle;
  insert into credit_notes(clinic_id, invoice_id, number, amount, reason, settled, credited)
    values (i.clinic_id, i.id, v_num, p_amount, trim(p_reason), v_settle, v_credit) returning id into v;
  if v_settle > 0 then
    insert into payments(invoice_id, clinic_id, amount, method, reference, received_by)
      values (i.id, i.clinic_id, v_settle, 'avoir', 'Avoir n° ' || v_num, auth.uid());
  end if;
  if v_credit > 0 then
    insert into patient_deposits(clinic_id, patient_id, number, kind, amount, method, credit_note_id, notes)
      values (i.clinic_id, i.patient_id, next_counter(i.clinic_id, 'avance'), 'avoir', v_credit, null, v,
              'Excédent de l''avoir n° ' || v_num || ' sur la facture n° ' || lpad(i.number::text, 5, '0'));
  end if;
  return v;
end $$;

revoke execute on function receive_deposit(uuid, text, integer, text, text, uuid, text) from public, anon;
revoke execute on function apply_deposit(uuid, uuid, integer) from public, anon;
revoke execute on function refund_deposit(uuid, integer, text, text) from public, anon;
revoke execute on function create_credit_note(uuid, integer, text) from public, anon;
grant execute on function receive_deposit(uuid, text, integer, text, text, uuid, text) to authenticated;
grant execute on function apply_deposit(uuid, uuid, integer) to authenticated;
grant execute on function refund_deposit(uuid, integer, text, text) to authenticated;
grant execute on function create_credit_note(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------- caisse : avances encaissées et remboursées en espèces
create or replace function close_cash_session(p_counted integer, p_notes text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s cash_sessions; v_cash integer; v_totals jsonb; v_dep integer; v_ref integer;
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
  v_cash := v_cash + v_dep - v_ref;
  v_totals := v_totals || jsonb_build_object('avances_especes', v_dep, 'remboursements_especes', v_ref);
  if abs(s.opening_float + v_cash - p_counted) > 0 and coalesce(trim(p_notes), '') = '' then
    raise exception 'Écart de % FCFA : une explication est obligatoire', p_counted - (s.opening_float + v_cash);
  end if;
  update cash_sessions set closed_at = now(), expected_cash = s.opening_float + v_cash, counted_cash = p_counted,
    difference = p_counted - (s.opening_float + v_cash), totals = v_totals, notes = p_notes
  where id = s.id;
  return s.id;
end $$;

-- ---------------------------------------------------------------- comptabilisation des avances
do $$ begin
  alter table journal_entries drop constraint if exists journal_entries_source_type_check;
  alter table journal_entries add constraint journal_entries_source_type_check check (source_type in ('facture', 'annulation', 'paiement', 'reglement_organisme', 'depense', 'paiement_depense', 'manuel', 'paie', 'paiement_paie', 'avance', 'remboursement_avance'));
end $$;
-- (les imputations « caution » et les avoirs imputés passent par les encaissements : 419 / 7069 → 4111)
create or replace function post_deposits(p_until date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r record; e uuid; n_dep int := 0; n_ref int := 0; who text;
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  for r in select d.*, p.first_name || ' ' || p.last_name || ' (' || p.file_number || ')' as who from patient_deposits d join patients p on p.id = d.patient_id
           where d.clinic_id = c and d.received_at::date <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'avance' and j.source_id = d.id) loop
    if period_closed(c, r.received_at::date) then continue; end if;
    e := new_entry(c, case when r.kind = 'avoir' then 'VT' else treasury_journal(r.method) end, r.received_at::date,
                   initcap(r.kind) || ' n° ' || r.number || ' — ' || r.who, 'avance', r.id);
    perform add_line(e, c, case when r.kind = 'avoir' then '7069' else treasury_account(r.method) end, r.amount, 0, coalesce(r.reference, r.kind), null, null);
    perform add_line(e, c, '419', 0, r.amount, r.who, null, r.who);
    update journal_entries set status = 'validee' where id = e;
    n_dep := n_dep + 1;
  end loop;
  for r in select f.*, d.number dep_number from deposit_refunds f join patient_deposits d on d.id = f.deposit_id
           where f.clinic_id = c and f.refunded_at::date <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'remboursement_avance' and j.source_id = f.id) loop
    if period_closed(c, r.refunded_at::date) then continue; end if;
    e := new_entry(c, treasury_journal(r.method), r.refunded_at::date, 'Remboursement de l''avance n° ' || r.dep_number, 'remboursement_avance', r.id);
    perform add_line(e, c, '419', r.amount, 0, 'Remboursement', null, null);
    perform add_line(e, c, treasury_account(r.method), 0, r.amount, coalesce(r.reference, r.method), null, null);
    update journal_entries set status = 'validee' where id = e;
    n_ref := n_ref + 1;
  end loop;
  return jsonb_build_object('avances', n_dep, 'remboursements', n_ref);
end $$;
revoke execute on function post_deposits(date) from public, anon;
grant execute on function post_deposits(date) to authenticated;
