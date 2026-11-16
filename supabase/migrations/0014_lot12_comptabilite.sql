-- Gravity Santé — lot 12 : comptabilité générale et analytique (SYSCOHADA révisé).
-- Écritures générées depuis les factures, encaissements, règlements des organismes et dépenses ;
-- grand livre, balance, compte de résultat par service, clôture mensuelle.
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'comptable';

-- ================================================================ plan comptable
create table if not exists accounts (
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text not null check (number ~ '^[1-9][0-9]{1,7}$'),
  label text not null,
  active boolean not null default true,
  primary key (clinic_id, number)
);

create or replace function seed_chart_of_accounts(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into accounts(clinic_id, number, label) select p_clinic, n, l from (values
    ('101','Capital social'), ('1061','Réserves'), ('121','Report à nouveau créditeur'), ('129','Report à nouveau débiteur'),
    ('131','Résultat net : bénéfice'), ('139','Résultat net : perte'), ('141','Subventions d''équipement'), ('162','Emprunts auprès des établissements de crédit'),
    ('213','Logiciels'), ('231','Bâtiments'), ('2411','Matériel médical et biomédical'), ('2441','Matériel et mobilier de bureau'),
    ('2442','Matériel informatique'), ('245','Matériel de transport (ambulances)'), ('2841','Amortissements du matériel'),
    ('311','Stocks de médicaments'), ('321','Stocks de consommables médicaux'), ('335','Stocks de fournitures'),
    ('401','Fournisseurs'), ('408','Fournisseurs, factures non parvenues'), ('4111','Patients'),
    ('4112','Organismes de prise en charge (CSU, IPM, assurances)'), ('4113','État (gratuités, Plan Sésame)'), ('419','Avances reçues des patients'),
    ('421','Personnel, rémunérations dues'), ('431','Sécurité sociale (CSS, IPRES)'), ('447','État, impôts retenus à la source'), ('471','Débiteurs et créditeurs divers'),
    ('521','Banque'), ('5215','Monnaie électronique — Wave'), ('5216','Monnaie électronique — Orange Money'), ('571','Caisse centrale'), ('585','Virements de fonds'),
    ('601','Achats de médicaments'), ('6031','Variation des stocks de médicaments'), ('604','Achats de consommables médicaux'),
    ('6051','Eau'), ('6052','Électricité'), ('6053','Carburant et autres énergies'), ('6055','Fournitures de bureau'), ('6056','Petit matériel et outillage'),
    ('6132','Locations immobilières'), ('6243','Maintenance et réparations'), ('625','Primes d''assurance'), ('627','Publicité et communication'),
    ('628','Télécommunications et Internet'), ('631','Frais bancaires'), ('6324','Honoraires'), ('638','Autres charges externes'),
    ('641','Impôts et taxes'), ('661','Salaires du personnel'), ('663','Indemnités et primes'), ('664','Charges sociales'),
    ('671','Intérêts des emprunts'), ('681','Dotations aux amortissements'),
    ('701','Ventes de médicaments'), ('7061','Consultations'), ('7062','Hospitalisation'), ('7063','Actes, chirurgie et soins'),
    ('7064','Examens de laboratoire et d''imagerie'), ('7069','Rabais et remises accordés'), ('707','Produits accessoires'),
    ('718','Subventions d''exploitation'), ('758','Produits divers'), ('771','Revenus financiers')
  ) as t(n, l) on conflict do nothing;
end $$;
revoke execute on function seed_chart_of_accounts(uuid) from public, anon, authenticated;

-- ================================================================ périodes et écritures
create table if not exists fiscal_periods (
  clinic_id uuid not null references clinics(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  closed_at timestamptz,
  closed_by uuid references profiles(id) on delete set null,
  primary key (clinic_id, month)
);

create table if not exists journal_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  journal text not null check (journal in ('VT','CA','BQ','MM','AC','OD')),
  number text,
  entry_date date not null,
  label text not null,
  source_type text not null default 'manuel'
    check (source_type in ('facture','annulation','paiement','reglement_organisme','depense','paiement_depense','manuel')),
  source_id uuid,
  status text not null default 'brouillon' check (status in ('brouillon','validee')),
  reverses uuid references journal_entries(id) on delete set null,
  created_by uuid references profiles(id) on delete set null,
  validated_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists journal_entries_source_idx on journal_entries(clinic_id, source_type, source_id) where source_id is not null;
create index if not exists journal_entries_date_idx on journal_entries(clinic_id, entry_date, journal);

create table if not exists entry_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  entry_id uuid not null references journal_entries(id) on delete cascade,
  account text not null,
  label text,
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  department_id uuid references departments(id) on delete set null,   -- analytique
  partner text,                                                        -- patient, organisme, fournisseur
  check ((debit > 0) <> (credit > 0)),
  foreign key (clinic_id, account) references accounts(clinic_id, number)
);
create index if not exists entry_lines_account_idx on entry_lines(clinic_id, account);
create index if not exists entry_lines_entry_idx on entry_lines(entry_id);

create or replace function period_closed(p_clinic uuid, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from fiscal_periods where clinic_id = p_clinic and month = date_trunc('month', p_date)::date and closed_at is not null)
$$;

-- règles d'intégrité : période ouverte, écriture équilibrée, écriture validée intangible
create or replace function journal_entries_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare d bigint; c bigint;
begin
  if tg_op = 'DELETE' then
    if old.status = 'validee' then raise exception 'Écriture validée : elle ne peut pas être supprimée (passez une écriture d''annulation)'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if period_closed(new.clinic_id, new.entry_date) then raise exception 'Période close : impossible d''enregistrer une écriture au %', to_char(new.entry_date, 'DD/MM/YYYY'); end if;
    return new;
  end if;
  if old.status = 'validee' then raise exception 'Écriture validée : elle ne peut plus être modifiée (passez une écriture d''annulation)'; end if;
  if period_closed(new.clinic_id, new.entry_date) then raise exception 'Période close'; end if;
  if new.status = 'validee' then
    select coalesce(sum(debit), 0), coalesce(sum(credit), 0) into d, c from entry_lines where entry_id = new.id;
    if d = 0 or d <> c then raise exception 'Écriture déséquilibrée : débit % ≠ crédit %', d, c; end if;
    new.validated_at := now();
    if new.number is null then
      new.number := new.journal || to_char(new.entry_date, 'YY') || '-' ||
        lpad(next_counter(new.clinic_id, 'ecr_' || new.journal || to_char(new.entry_date, 'YYYY'))::text, 5, '0');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists journal_entries_guard on journal_entries;
create trigger journal_entries_guard before insert or update or delete on journal_entries for each row execute function journal_entries_guard();

create or replace function entry_lines_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select status into s from journal_entries where id = coalesce(new.entry_id, old.entry_id);
  if s = 'validee' then raise exception 'Écriture validée : ses lignes ne peuvent plus être modifiées'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists entry_lines_guard on entry_lines;
create trigger entry_lines_guard before insert or update or delete on entry_lines for each row execute function entry_lines_guard();

-- ================================================================ fournisseurs et dépenses
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  ninea text, phone text, email text, address text,
  default_account text,
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  supplier_id uuid not null references suppliers(id) on delete restrict,
  reference text,                         -- n° de la facture du fournisseur
  expense_date date not null default current_date,
  due_date date,
  account text not null,
  department_id uuid references departments(id) on delete set null,
  label text not null,
  amount bigint not null check (amount > 0),
  paid bigint not null default 0,
  status text not null default 'a_payer' check (status in ('a_payer','partielle','payee','annulee')),
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (clinic_id, account) references accounts(clinic_id, number)
);

create table if not exists expense_payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  expense_id uuid not null references expenses(id) on delete cascade,
  amount bigint not null check (amount > 0),
  method text not null check (method in ('especes','banque','wave','orange_money')),
  reference text,
  paid_on date not null default current_date,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function expenses_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'DEP' || to_char(new.expense_date, 'YY') || '-' || lpad(next_counter(new.clinic_id, 'depense')::text, 5, '0');
    if left(new.account, 1) not in ('2','3','6') then raise exception 'Une dépense s''impute sur un compte de charge (6), de stock (3) ou d''immobilisation (2)'; end if;
  end if;
  return new;
end $$;
drop trigger if exists expenses_before on expenses;
create trigger expenses_before before insert on expenses for each row execute function expenses_before();

create or replace function expense_payments_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare e expenses;
begin
  select * into e from expenses where id = new.expense_id for update;
  if e.status = 'annulee' then raise exception 'Dépense annulée'; end if;
  if e.paid + new.amount > e.amount then raise exception 'Le paiement dépasse le reste dû (% FCFA)', e.amount - e.paid; end if;
  update expenses set paid = paid + new.amount, status = case when paid + new.amount >= amount then 'payee' else 'partielle' end where id = e.id;
  return new;
end $$;
drop trigger if exists expense_payments_before on expense_payments;
create trigger expense_payments_before before insert on expense_payments for each row execute function expense_payments_before();

-- ================================================================ génération des écritures
create or replace function treasury_account(p_method text) returns text language sql immutable as $$
  select case p_method when 'especes' then '571' when 'wave' then '5215' when 'orange_money' then '5216'
                       when 'carte' then '521' when 'banque' then '521' when 'assurance' then '4112' else '571' end
$$;
create or replace function treasury_journal(p_method text) returns text language sql immutable as $$
  select case p_method when 'especes' then 'CA' when 'wave' then 'MM' when 'orange_money' then 'MM' when 'assurance' then 'OD' when 'autre' then 'CA' else 'BQ' end
$$;
create or replace function revenue_account(p_kind text) returns text language sql immutable as $$
  select case p_kind when 'medicament' then '701' when 'consultation' then '7061' when 'sejour' then '7062' when 'examen' then '7064' else '7063' end
$$;

create or replace function new_entry(p_clinic uuid, p_journal text, p_date date, p_label text, p_type text, p_source uuid)
returns uuid language sql security definer set search_path = public as $$
  insert into journal_entries(clinic_id, journal, entry_date, label, source_type, source_id, created_by)
  values (p_clinic, p_journal, p_date, p_label, p_type, p_source, auth.uid()) returning id
$$;
drop function if exists add_line(uuid, uuid, text, bigint, bigint, text, uuid, text);
create or replace function add_line(p_entry uuid, p_clinic uuid, p_account text, p_debit numeric, p_credit numeric, p_label text, p_dep uuid default null, p_partner text default null)
returns void language sql security definer set search_path = public as $$
  insert into entry_lines(entry_id, clinic_id, account, debit, credit, label, department_id, partner)
  select p_entry, p_clinic, p_account, p_debit, p_credit, p_label, p_dep, p_partner where p_debit > 0 or p_credit > 0
$$;

-- comptabilise tout ce qui ne l'est pas encore jusqu'à une date (idempotent)
create or replace function post_pending(p_until date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r record; it record; e uuid; n_inv int := 0; n_can int := 0; n_pay int := 0; n_set int := 0; n_exp int := 0; n_exp_pay int := 0; n_skip int := 0;
  pname text; payer_acc text; orig uuid; d numeric;
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  perform seed_chart_of_accounts(c);

  -- ventes : une écriture par facture
  for r in select i.*, p.first_name || ' ' || p.last_name || ' (' || p.file_number || ')' as who, py.kind as payer_kind, py.name as payer_name
           from invoices i join patients p on p.id = i.patient_id left join payers py on py.id = i.payer_id
           where i.clinic_id = c and i.issued_at::date <= p_until and i.total > 0 and i.status <> 'annulee'
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'facture' and j.source_id = i.id)
           order by i.issued_at loop
    if period_closed(c, r.issued_at::date) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, 'VT', r.issued_at::date, 'Facture n° ' || lpad(r.number::text, 5, '0') || ' — ' || r.who, 'facture', r.id);
    for it in select ii.kind, ii.department_id, sum(ii.quantity::bigint * ii.unit_price) amt from invoice_items ii where ii.invoice_id = r.id group by 1, 2 loop
      perform add_line(e, c, revenue_account(it.kind), 0, it.amt, r.who, it.department_id, null);
    end loop;
    perform add_line(e, c, '7069', r.discount, 0, 'Remise', null, null);
    payer_acc := case when r.payer_kind = 'etat' then '4113' else '4112' end;
    perform add_line(e, c, payer_acc, r.payer_amount, 0, coalesce(r.payer_name, 'Organisme'), null, r.payer_name);
    perform add_line(e, c, '4111', r.total - r.payer_amount, 0, r.who, null, r.who);
    -- écart d'arrondi éventuel entre lignes et total : soldé sur remises ou produits divers
    select coalesce(sum(debit), 0) - coalesce(sum(credit), 0) into d from entry_lines where entry_id = e;
    if d > 0 then perform add_line(e, c, '758', 0, d, 'Écart de facturation', null, null);
    elsif d < 0 then perform add_line(e, c, '7069', -d, 0, 'Écart de facturation', null, null); end if;
    update journal_entries set status = 'validee' where id = e;
    n_inv := n_inv + 1;
  end loop;

  -- factures annulées après comptabilisation : contre-passation
  for r in select i.*, j.id as posted from invoices i join journal_entries j on j.clinic_id = c and j.source_type = 'facture' and j.source_id = i.id
           where i.clinic_id = c and i.status = 'annulee'
             and not exists (select 1 from journal_entries x where x.clinic_id = c and x.source_type = 'annulation' and x.source_id = i.id) loop
    if period_closed(c, current_date) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, 'VT', least(current_date, p_until), 'Annulation de la facture n° ' || lpad(r.number::text, 5, '0'), 'annulation', r.id);
    update journal_entries set reverses = r.posted where id = e;
    for it in select * from entry_lines where entry_id = r.posted loop
      perform add_line(e, c, it.account, it.credit, it.debit, 'Annulation — ' || coalesce(it.label, ''), it.department_id, it.partner);
    end loop;
    update journal_entries set status = 'validee' where id = e;
    n_can := n_can + 1;
  end loop;

  -- encaissements des patients
  for r in select pm.*, i.number as inv_number, p.first_name || ' ' || p.last_name || ' (' || p.file_number || ')' as who
           from payments pm join invoices i on i.id = pm.invoice_id join patients p on p.id = i.patient_id
           where pm.clinic_id = c and pm.paid_at::date <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'paiement' and j.source_id = pm.id)
           order by pm.paid_at loop
    if period_closed(c, r.paid_at::date) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, treasury_journal(r.method), r.paid_at::date, 'Encaissement facture n° ' || lpad(r.inv_number::text, 5, '0') || ' — ' || r.who, 'paiement', r.id);
    perform add_line(e, c, treasury_account(r.method), r.amount, 0, coalesce(r.reference, r.method), null, null);
    perform add_line(e, c, '4111', 0, r.amount, r.who, null, r.who);
    update journal_entries set status = 'validee' where id = e;
    n_pay := n_pay + 1;
  end loop;

  -- règlements des organismes (bordereaux)
  for r in select b.*, py.name as payer_name, py.kind as payer_kind from claim_batches b join payers py on py.id = b.payer_id
           where b.clinic_id = c and b.settled_at is not null and b.paid_amount > 0 and b.settled_at::date <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'reglement_organisme' and j.source_id = b.id) loop
    if period_closed(c, r.settled_at::date) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, 'BQ', r.settled_at::date, 'Règlement du bordereau n° ' || r.number || ' — ' || r.payer_name, 'reglement_organisme', r.id);
    perform add_line(e, c, '521', r.paid_amount, 0, coalesce(r.payment_reference, 'Virement'), null, null);
    perform add_line(e, c, case when r.payer_kind = 'etat' then '4113' else '4112' end, 0, r.paid_amount, r.payer_name, null, r.payer_name);
    update journal_entries set status = 'validee' where id = e;
    n_set := n_set + 1;
  end loop;

  -- dépenses (factures fournisseurs)
  for r in select x.*, s.name as supplier from expenses x join suppliers s on s.id = x.supplier_id
           where x.clinic_id = c and x.expense_date <= p_until and x.status <> 'annulee'
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'depense' and j.source_id = x.id) loop
    if period_closed(c, r.expense_date) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, 'AC', r.expense_date, r.number || ' — ' || r.supplier || coalesce(' — ' || r.reference, ''), 'depense', r.id);
    perform add_line(e, c, r.account, r.amount, 0, r.label, r.department_id, null);
    perform add_line(e, c, '401', 0, r.amount, r.supplier, null, r.supplier);
    update journal_entries set status = 'validee' where id = e;
    n_exp := n_exp + 1;
  end loop;

  for r in select p.*, x.number as exp_number, s.name as supplier from expense_payments p join expenses x on x.id = p.expense_id join suppliers s on s.id = x.supplier_id
           where p.clinic_id = c and p.paid_on <= p_until
             and not exists (select 1 from journal_entries j where j.clinic_id = c and j.source_type = 'paiement_depense' and j.source_id = p.id) loop
    if period_closed(c, r.paid_on) then n_skip := n_skip + 1; continue; end if;
    e := new_entry(c, treasury_journal(r.method), r.paid_on, 'Paiement ' || r.exp_number || ' — ' || r.supplier, 'paiement_depense', r.id);
    perform add_line(e, c, '401', r.amount, 0, r.supplier, null, r.supplier);
    perform add_line(e, c, treasury_account(r.method), 0, r.amount, coalesce(r.reference, r.method), null, null);
    update journal_entries set status = 'validee' where id = e;
    n_exp_pay := n_exp_pay + 1;
  end loop;

  return jsonb_build_object('factures', n_inv, 'annulations', n_can, 'encaissements', n_pay, 'reglements', n_set,
                            'depenses', n_exp, 'paiements_fournisseurs', n_exp_pay, 'periode_close', n_skip);
end $$;

-- éléments en attente de comptabilisation
create or replace function pending_postings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'factures', (select count(*) from invoices i where i.clinic_id = current_clinic_id() and i.total > 0 and i.status <> 'annulee' and not exists (select 1 from journal_entries j where j.source_type = 'facture' and j.source_id = i.id)),
    'annulations', (select count(*) from invoices i where i.clinic_id = current_clinic_id() and i.status = 'annulee'
      and exists (select 1 from journal_entries j where j.source_type = 'facture' and j.source_id = i.id)
      and not exists (select 1 from journal_entries j where j.source_type = 'annulation' and j.source_id = i.id)),
    'encaissements', (select count(*) from payments p where p.clinic_id = current_clinic_id() and not exists (select 1 from journal_entries j where j.source_type = 'paiement' and j.source_id = p.id)),
    'reglements', (select count(*) from claim_batches b where b.clinic_id = current_clinic_id() and b.settled_at is not null and b.paid_amount > 0 and not exists (select 1 from journal_entries j where j.source_type = 'reglement_organisme' and j.source_id = b.id)),
    'depenses', (select count(*) from expenses x where x.clinic_id = current_clinic_id() and x.status <> 'annulee' and not exists (select 1 from journal_entries j where j.source_type = 'depense' and j.source_id = x.id)),
    'paiements_fournisseurs', (select count(*) from expense_payments p where p.clinic_id = current_clinic_id() and not exists (select 1 from journal_entries j where j.source_type = 'paiement_depense' and j.source_id = p.id)))
  where has_role('admin','comptable','direction')
$$;

-- balance : mouvements et soldes par compte sur une période (écritures validées)
create or replace function account_balance(p_from date, p_to date)
returns table(account text, label text, debit bigint, credit bigint, solde bigint)
language sql stable security definer set search_path = public as $$
  select l.account, a.label, sum(l.debit)::bigint, sum(l.credit)::bigint, (sum(l.debit) - sum(l.credit))::bigint
  from entry_lines l join journal_entries j on j.id = l.entry_id join accounts a on a.clinic_id = l.clinic_id and a.number = l.account
  where l.clinic_id = current_clinic_id() and j.status = 'validee' and j.entry_date between p_from and p_to
    and has_role('admin','comptable','direction')
  group by l.account, a.label order by l.account
$$;

-- résultat analytique : produits (7) et charges (6) par service
create or replace function department_result(p_from date, p_to date)
returns table(department_id uuid, produits bigint, charges bigint)
language sql stable security definer set search_path = public as $$
  select l.department_id,
    coalesce(sum(l.credit - l.debit) filter (where left(l.account, 1) = '7'), 0)::bigint,
    coalesce(sum(l.debit - l.credit) filter (where left(l.account, 1) = '6'), 0)::bigint
  from entry_lines l join journal_entries j on j.id = l.entry_id
  where l.clinic_id = current_clinic_id() and j.status = 'validee' and j.entry_date between p_from and p_to
    and left(l.account, 1) in ('6','7') and has_role('admin','comptable','direction')
  group by l.department_id
$$;

create or replace function close_period(p_month date, p_close boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_close and not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  if not p_close and not has_role('admin') then raise exception 'Seul l''administrateur peut rouvrir une période'; end if;
  if p_close and exists (select 1 from journal_entries where clinic_id = current_clinic_id() and status = 'brouillon'
                         and date_trunc('month', entry_date) = date_trunc('month', p_month)) then
    raise exception 'Des écritures en brouillon restent à valider sur ce mois';
  end if;
  insert into fiscal_periods(clinic_id, month, closed_at, closed_by)
  values (current_clinic_id(), date_trunc('month', p_month)::date, case when p_close then now() end, case when p_close then auth.uid() end)
  on conflict (clinic_id, month) do update set closed_at = excluded.closed_at, closed_by = excluded.closed_by;
end $$;

-- ================================================================ création d'établissement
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
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  perform seed_hospital_departments(v_clinic);
  perform seed_chart_of_accounts(v_clinic);
  return v_clinic;
end $$;
do $$ declare c uuid; begin for c in select id from clinics loop perform seed_chart_of_accounts(c); end loop; end $$;

-- la sauvegarde couvre aussi la comptabilité
create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs',
  'maintenance_contracts','equipment','equipment_status_log','maintenance_plans','spare_parts','work_orders','work_order_parts',
  'accounts','fiscal_periods','journal_entries','entry_lines','suppliers','expenses','expense_payments','access_log','audit_log'];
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
select apply_tenant_policies('accounts', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('fiscal_periods', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('journal_entries', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('entry_lines', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('suppliers', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('expenses', array['admin','comptable']::staff_role[]);
select apply_tenant_policies('expense_payments', array['admin','comptable']::staff_role[]);
do $$ declare t text; begin
  -- lecture réservée à la comptabilité et à la direction
  foreach t in array array['accounts','fiscal_periods','journal_entries','entry_lines','suppliers','expenses','expense_payments'] loop
    execute format('drop policy if exists %I_select on %I', t, t);
    execute format('create policy %I_select on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'',''comptable'',''direction''))', t, t);
  end loop;
  foreach t in array array['journal_entries','suppliers','expenses','expense_payments'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;
grant select, insert, update, delete on accounts, fiscal_periods, journal_entries, entry_lines, suppliers, expenses, expense_payments to authenticated;
revoke execute on function new_entry(uuid, text, date, text, text, uuid), add_line(uuid, uuid, text, numeric, numeric, text, uuid, text) from public, anon, authenticated;
grant execute on function post_pending(date), pending_postings(), account_balance(date, date), department_result(date, date),
  close_period(date, boolean), period_closed(uuid, date) to authenticated;
