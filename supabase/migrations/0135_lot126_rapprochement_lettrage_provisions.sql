-- Lot 126 : rapprochement bancaire, lettrage des tiers, balances âgées et dépréciation des créances.
--   1. Rapprochement : import des relevés (banque 521, Wave 5215, Orange Money 5216), rapprochement automatique avec
--      les écritures (montant exact, date à ± 7 jours, référence prioritaire), rapprochement manuel, comptabilisation
--      des opérations absentes de la comptabilité (frais bancaires 631, autres), état de rapprochement.
--   2. Lettrage : automatique (patients 4111 par facture, organismes 4112/4113 par bordereau, fournisseurs 401 par
--      facture fournisseur) et manuel (lignes équilibrées d'un même compte), délettrage.
--   3. Balances âgées des patients, organismes, État et fournisseurs à partir des lignes non lettrées.
--   4. Dépréciation des créances douteuses selon des règles d'ancienneté paramétrables (à faire valider par le
--      commissaire aux comptes) : dotation 6594 / 491 ou reprise 491 / 7594 pour ajuster au besoin calculé.
-- Les écritures validées restent intangibles : seul le code de lettrage d'une ligne peut être posé ou retiré.

-- ---------------------------------------------------------------- comptes et types d'écritures
create or replace function seed_chart_extra(p_clinic uuid) returns void
language sql security definer set search_path = public as $$
  insert into accounts(clinic_id, number, label) select p_clinic, n, l from (values
    ('491', 'Dépréciations des comptes clients'), ('631', 'Frais bancaires'), ('6594', 'Dotations aux dépréciations des créances'),
    ('7594', 'Reprises de dépréciations des créances'), ('6511', 'Pertes sur créances irrécouvrables'), ('7718', 'Autres produits financiers')
  ) v(n, l) on conflict do nothing
$$;
select seed_chart_extra(id) from clinics;

alter table journal_entries drop constraint if exists journal_entries_source_type_check;
alter table journal_entries add constraint journal_entries_source_type_check check (source_type in (
  'facture', 'annulation', 'paiement', 'reglement_organisme', 'depense', 'paiement_depense', 'manuel', 'paie', 'paiement_paie',
  'avance', 'remboursement_avance', 'vente_comptoir', 'provision', 'rapprochement', 'amortissement', 'cession', 'stock',
  'cloture', 'ouverture', 'affectation', 'echeancier'));

-- ---------------------------------------------------------------- lettrage
alter table entry_lines add column if not exists lettrage text;
alter table entry_lines add column if not exists lettered_at timestamptz;
create index if not exists entry_lines_open on entry_lines(clinic_id, account) where lettrage is null;

-- seul le lettrage d'une ligne validée peut changer
create or replace function entry_lines_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select status into s from journal_entries where id = coalesce(new.entry_id, old.entry_id);
  if s = 'validee' then
    if tg_op = 'UPDATE' and (new.entry_id, new.account, new.debit, new.credit, new.label, new.department_id, new.partner)
                          is not distinct from (old.entry_id, old.account, old.debit, old.credit, old.label, old.department_id, old.partner) then
      return new;
    end if;
    raise exception 'Écriture validée : ses lignes ne peuvent plus être modifiées';
  end if;
  return coalesce(new, old);
end $$;

create or replace function auto_lettrage() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); n1 int; n2 int; n3 int;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  -- patients : par facture (facture, annulation, encaissements)
  with l as (
    select el.id, el.debit, el.credit,
      case j.source_type when 'facture' then j.source_id when 'annulation' then j.source_id
                         when 'paiement' then (select invoice_id from payments where id = j.source_id) end as inv
    from entry_lines el join journal_entries j on j.id = el.entry_id
    where el.clinic_id = c and el.account = '4111' and el.lettrage is null and j.status = 'validee'),
  g as (select inv from l where inv is not null group by inv having sum(debit) = sum(credit) and sum(debit) > 0)
  update entry_lines e set lettrage = 'F' || (select number from invoices where id = l.inv), lettered_at = now()
  from l join g on g.inv = l.inv where e.id = l.id;
  get diagnostics n1 = row_count;
  -- organismes et État : par bordereau (parts des factures du bordereau, règlement du bordereau)
  with l as (
    select el.id, el.debit, el.credit, el.account,
      case j.source_type when 'facture' then (select batch_id from invoices where id = j.source_id)
                         when 'reglement_organisme' then j.source_id end as batch
    from entry_lines el join journal_entries j on j.id = el.entry_id
    where el.clinic_id = c and el.account in ('4112', '4113') and el.lettrage is null and j.status = 'validee'),
  g as (select batch, account from l where batch is not null group by batch, account having sum(debit) = sum(credit) and sum(debit) > 0)
  update entry_lines e set lettrage = 'B' || (select number from claim_batches where id = l.batch), lettered_at = now()
  from l join g on g.batch = l.batch and g.account = l.account where e.id = l.id;
  get diagnostics n2 = row_count;
  -- fournisseurs : par facture fournisseur
  with l as (
    select el.id, el.debit, el.credit,
      case j.source_type when 'depense' then j.source_id when 'paiement_depense' then (select expense_id from expense_payments where id = j.source_id) end as exp
    from entry_lines el join journal_entries j on j.id = el.entry_id
    where el.clinic_id = c and el.account = '401' and el.lettrage is null and j.status = 'validee'),
  g as (select exp from l where exp is not null group by exp having sum(debit) = sum(credit) and sum(debit) > 0)
  update entry_lines e set lettrage = 'D' || (select number from expenses where id = l.exp), lettered_at = now()
  from l join g on g.exp = l.exp where e.id = l.id;
  get diagnostics n3 = row_count;
  return jsonb_build_object('patients', n1, 'organismes', n2, 'fournisseurs', n3);
end $$;

create or replace function lettrer(p_lines uuid[]) returns text
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); d bigint; k bigint; acc int; n int; code text;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select count(*), count(distinct el.account), coalesce(sum(el.debit), 0), coalesce(sum(el.credit), 0) into n, acc, d, k
  from entry_lines el join journal_entries j on j.id = el.entry_id
  where el.id = any(p_lines) and el.clinic_id = c and el.lettrage is null and j.status = 'validee';
  if n <> cardinality(p_lines) or n < 2 then raise exception 'Lignes introuvables, déjà lettrées ou non validées'; end if;
  if acc <> 1 then raise exception 'Les lignes doivent appartenir au même compte'; end if;
  if d <> k then raise exception 'Lettrage impossible : débit % ≠ crédit %', d, k; end if;
  code := 'M' || next_counter(c, 'lettrage');
  update entry_lines set lettrage = code, lettered_at = now() where id = any(p_lines);
  return code;
end $$;

create or replace function delettrer(p_account text, p_code text) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  update entry_lines set lettrage = null, lettered_at = null where clinic_id = current_clinic_id() and account = p_account and lettrage = p_code;
  get diagnostics n = row_count;
  return n;
end $$;

-- Balance âgée d'un compte de tiers à une date (lignes non lettrées ; solde dû par le tiers ou au tiers).
create or replace function aged_balance(p_account text, p_date date default current_date)
returns table(partner text, total bigint, j0_30 bigint, j31_90 bigint, j91_180 bigint, j181_365 bigint, plus_365 bigint, plus_ancienne date)
language sql stable security definer set search_path = public as $$
  with l as (
    select coalesce(nullif(el.partner, ''), '(sans tiers)') as partner, j.entry_date,
           case when p_account like '40%' then el.credit - el.debit else el.debit - el.credit end as amt
    from entry_lines el join journal_entries j on j.id = el.entry_id
    where el.clinic_id = current_clinic_id() and el.account = p_account and el.lettrage is null and j.status = 'validee' and j.entry_date <= p_date
      and has_role('admin', 'comptable', 'direction'))
  select partner, sum(amt)::bigint,
    coalesce(sum(amt) filter (where p_date - entry_date <= 30), 0)::bigint,
    coalesce(sum(amt) filter (where p_date - entry_date between 31 and 90), 0)::bigint,
    coalesce(sum(amt) filter (where p_date - entry_date between 91 and 180), 0)::bigint,
    coalesce(sum(amt) filter (where p_date - entry_date between 181 and 365), 0)::bigint,
    coalesce(sum(amt) filter (where p_date - entry_date > 365), 0)::bigint,
    min(entry_date) filter (where amt > 0)
  from l group by partner having sum(amt) <> 0 order by sum(amt) desc
$$;

-- ---------------------------------------------------------------- rapprochement bancaire
create table if not exists bank_statements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) default current_clinic_id(),
  account text not null check (account in ('521', '5215', '5216')),
  label text not null,
  period_from date not null,
  period_to date not null,
  opening_balance bigint not null default 0,
  closing_balance bigint not null,
  imported_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (period_to >= period_from)
);
create table if not exists bank_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) default current_clinic_id(),
  statement_id uuid not null references bank_statements(id) on delete cascade,
  op_date date not null,
  label text not null,
  reference text,
  amount bigint not null check (amount <> 0),
  matched_line_id uuid references entry_lines(id),
  matched_at timestamptz,
  matched_how text check (matched_how in ('auto', 'manuel', 'ecriture'))
);
create unique index if not exists bank_lines_matched_once on bank_lines(matched_line_id) where matched_line_id is not null;
create index if not exists bank_lines_statement on bank_lines(statement_id, op_date);
select apply_tenant_policies('bank_statements', array['admin', 'comptable']::staff_role[]);
select apply_tenant_policies('bank_lines', array['admin', 'comptable']::staff_role[]);
grant select, insert, update, delete on bank_statements, bank_lines to authenticated;
grant all on bank_statements, bank_lines to service_role;
drop trigger if exists bank_statements_audit on bank_statements;
create trigger bank_statements_audit after insert or update or delete on bank_statements for each row execute function trg_audit();

create or replace function bank_auto_match(p_statement uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare s bank_statements%rowtype; b record; m uuid; n int := 0;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select * into s from bank_statements where id = p_statement and clinic_id = current_clinic_id();
  if not found then raise exception 'Relevé introuvable'; end if;
  for b in select * from bank_lines where statement_id = p_statement and matched_line_id is null order by op_date, id loop
    select el.id into m
    from entry_lines el join journal_entries j on j.id = el.entry_id
    where el.clinic_id = s.clinic_id and el.account = s.account and j.status = 'validee'
      and ((b.amount > 0 and el.debit = b.amount) or (b.amount < 0 and el.credit = -b.amount))
      and j.entry_date between b.op_date - 7 and b.op_date + 7
      and not exists (select 1 from bank_lines x where x.matched_line_id = el.id)
    order by (b.reference is not null and length(b.reference) >= 4 and (el.label ilike '%' || b.reference || '%' or j.label ilike '%' || b.reference || '%')) desc,
             abs(j.entry_date - b.op_date), j.entry_date
    limit 1;
    if m is not null then
      update bank_lines set matched_line_id = m, matched_at = now(), matched_how = 'auto' where id = b.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function bank_match(p_bank_line uuid, p_entry_line uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b bank_lines%rowtype; s bank_statements%rowtype; el entry_lines%rowtype;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select * into b from bank_lines where id = p_bank_line and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Ligne de relevé introuvable'; end if;
  if p_entry_line is null then
    update bank_lines set matched_line_id = null, matched_at = null, matched_how = null where id = b.id;
    return;
  end if;
  select * into s from bank_statements where id = b.statement_id;
  select * into el from entry_lines where id = p_entry_line and clinic_id = b.clinic_id;
  if not found or el.account <> s.account then raise exception 'L''écriture doit porter sur le compte du relevé (%)', s.account; end if;
  if (b.amount > 0 and el.debit <> b.amount) or (b.amount < 0 and el.credit <> -b.amount) then raise exception 'Montants différents'; end if;
  update bank_lines set matched_line_id = p_entry_line, matched_at = now(), matched_how = 'manuel' where id = b.id;
end $$;

-- Comptabilise une opération du relevé absente de la comptabilité (frais, agios, virement reçu non saisi…).
create or replace function bank_book_line(p_bank_line uuid, p_account text, p_label text) returns uuid
language plpgsql security definer set search_path = public as $$
declare b bank_lines%rowtype; s bank_statements%rowtype; e uuid; m uuid;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select * into b from bank_lines where id = p_bank_line and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Ligne de relevé introuvable'; end if;
  if b.matched_line_id is not null then raise exception 'Ligne déjà rapprochée'; end if;
  select * into s from bank_statements where id = b.statement_id;
  perform seed_chart_extra(b.clinic_id);
  if not exists (select 1 from accounts where clinic_id = b.clinic_id and number = p_account) then raise exception 'Compte % inconnu', p_account; end if;
  if p_account = s.account then raise exception 'Choisissez le compte de contrepartie'; end if;
  e := new_entry(b.clinic_id, case when s.account = '521' then 'BQ' else 'MM' end, b.op_date, coalesce(nullif(p_label, ''), b.label), 'rapprochement', b.id);
  if b.amount < 0 then
    perform add_line(e, b.clinic_id, p_account, -b.amount, 0, b.label, null, null);
    perform add_line(e, b.clinic_id, s.account, 0, -b.amount, b.label, null, null);
  else
    perform add_line(e, b.clinic_id, s.account, b.amount, 0, b.label, null, null);
    perform add_line(e, b.clinic_id, p_account, 0, b.amount, b.label, null, null);
  end if;
  update journal_entries set status = 'validee' where id = e;
  select id into m from entry_lines where entry_id = e and account = s.account;
  update bank_lines set matched_line_id = m, matched_at = now(), matched_how = 'ecriture' where id = b.id;
  return e;
end $$;

-- État de rapprochement à la date de fin du relevé.
create or replace function bank_reconciliation(p_statement uuid)
returns table(solde_releve bigint, solde_comptable bigint, banque_non_rapproche bigint, compta_non_rapproche bigint, ecart bigint, lignes_releve int, lignes_rapprochees int)
language sql stable security definer set search_path = public as $$
  with s as (select * from bank_statements where id = p_statement and clinic_id = current_clinic_id() and has_role('admin', 'comptable', 'direction')),
  book as (
    select coalesce(sum(el.debit - el.credit), 0)::bigint v from entry_lines el join journal_entries j on j.id = el.entry_id, s
    where el.clinic_id = s.clinic_id and el.account = s.account and j.status = 'validee' and j.entry_date <= s.period_to),
  bank_open as (select coalesce(sum(amount), 0)::bigint v from bank_lines, s where statement_id = s.id and matched_line_id is null),
  book_open as (
    select coalesce(sum(el.debit - el.credit), 0)::bigint v from entry_lines el join journal_entries j on j.id = el.entry_id, s
    where el.clinic_id = s.clinic_id and el.account = s.account and j.status = 'validee' and j.entry_date between s.period_from and s.period_to
      and not exists (select 1 from bank_lines x where x.matched_line_id = el.id))
  select s.closing_balance, book.v, bank_open.v, book_open.v,
         (s.closing_balance - bank_open.v) - (book.v - book_open.v),
         (select count(*)::int from bank_lines where statement_id = s.id),
         (select count(*)::int from bank_lines where statement_id = s.id and matched_line_id is not null)
  from s, book, bank_open, book_open
$$;

-- ---------------------------------------------------------------- dépréciation des créances
create table if not exists provision_rules (
  clinic_id uuid not null references clinics(id) default current_clinic_id(),
  account text not null check (account in ('4111', '4112', '4113')),
  min_days integer not null check (min_days between 30 and 3650),
  rate integer not null check (rate between 1 and 100),
  primary key (clinic_id, account, min_days)
);
select apply_tenant_policies('provision_rules', array['admin', 'comptable']::staff_role[]);
grant select, insert, update, delete on provision_rules to authenticated;
grant all on provision_rules to service_role;
-- Valeurs proposées par défaut, modifiables : à faire valider par le commissaire aux comptes.
insert into provision_rules(clinic_id, account, min_days, rate)
select c.id, r.a, r.d, r.t from clinics c cross join (values ('4111', 180, 50), ('4111', 365, 100), ('4112', 365, 50), ('4112', 730, 100), ('4113', 365, 25), ('4113', 730, 50)) r(a, d, t)
on conflict do nothing;

-- Besoin de dépréciation à une date : créances non encaissées, taux de la règle la plus ancienne atteinte.
create or replace function provision_needs(p_date date default current_date)
returns table(account text, encours bigint, base_ancienne bigint, depreciation bigint)
language sql stable security definer set search_path = public as $$
  with c as (select current_clinic_id() as id),
  rec as (
    select '4111'::text as account, i.issued_at::date as d, greatest(i.patient_amount - i.paid, 0)::bigint as amt
    from invoices i, c where i.clinic_id = c.id and i.status <> 'annulee' and i.issued_at::date <= p_date
    union all
    select case when y.kind = 'etat' then '4113' else '4112' end, i.issued_at::date, i.payer_amount::bigint
    from invoices i join payers y on y.id = i.payer_id, c
    where i.clinic_id = c.id and i.status <> 'annulee' and i.payer_status not in ('payee', 'na') and i.payer_amount > 0 and i.issued_at::date <= p_date),
  rated as (
    select r.account, r.amt, coalesce((select rate from provision_rules pr, c where pr.clinic_id = c.id and pr.account = r.account and p_date - r.d >= pr.min_days order by pr.min_days desc limit 1), 0) as rate
    from rec r where r.amt > 0)
  select account, sum(amt)::bigint, coalesce(sum(amt) filter (where rate > 0), 0)::bigint, round(sum(amt * rate / 100.0))::bigint
  from rated where has_role('admin', 'comptable', 'direction') group by account order by account
$$;

create or replace function post_provisions(p_date date default current_date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); need bigint; have bigint; e uuid; diff bigint;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  if period_closed(c, p_date) then raise exception 'Période close au %', to_char(p_date, 'DD/MM/YYYY'); end if;
  perform seed_chart_extra(c);
  select coalesce(sum(depreciation), 0) into need from provision_needs(p_date);
  select coalesce(sum(el.credit - el.debit), 0) into have from entry_lines el join journal_entries j on j.id = el.entry_id
   where el.clinic_id = c and el.account = '491' and j.status = 'validee' and j.entry_date <= p_date;
  diff := need - have;
  if diff = 0 then return jsonb_build_object('besoin', need, 'existant', have, 'ecriture', null, 'montant', 0); end if;
  e := new_entry(c, 'OD', p_date, case when diff > 0 then 'Dotation aux dépréciations des créances douteuses' else 'Reprise de dépréciations des créances' end, 'provision', null);
  if diff > 0 then
    perform add_line(e, c, '6594', diff, 0, 'Dotation au ' || to_char(p_date, 'DD/MM/YYYY'), null, null);
    perform add_line(e, c, '491', 0, diff, 'Créances douteuses', null, null);
  else
    perform add_line(e, c, '491', -diff, 0, 'Créances douteuses', null, null);
    perform add_line(e, c, '7594', 0, -diff, 'Reprise au ' || to_char(p_date, 'DD/MM/YYYY'), null, null);
  end if;
  update journal_entries set status = 'validee' where id = e;
  return jsonb_build_object('besoin', need, 'existant', have, 'ecriture', e, 'montant', diff);
end $$;

revoke all on function auto_lettrage(), lettrer(uuid[]), delettrer(text, text), aged_balance(text, date), bank_auto_match(uuid), bank_match(uuid, uuid),
  bank_book_line(uuid, text, text), bank_reconciliation(uuid), provision_needs(date), post_provisions(date), seed_chart_extra(uuid) from public, anon;
grant execute on function auto_lettrage(), lettrer(uuid[]), delettrer(text, text), aged_balance(text, date), bank_auto_match(uuid), bank_match(uuid, uuid),
  bank_book_line(uuid, text, text), bank_reconciliation(uuid), provision_needs(date), post_provisions(date) to authenticated;
grant execute on function seed_chart_extra(uuid) to service_role;
