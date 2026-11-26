-- Lot 133 : chaîne de la dépense publique des établissements publics de santé (EPS).
-- Cadre : le directeur est ordonnateur du budget (décret n° 98-702 du 26 août 1998, art. 15) ; l'agent comptable
-- particulier, comptable public, paie les dépenses et recouvre les recettes ; les actes de l'ordonnateur
-- (engagement, liquidation, ordonnancement) sont retracés dans une comptabilité budgétaire rapprochée de celle du
-- comptable (directive n° 07/2009/CM/UEMOA, art. 15). Le module est désactivé par défaut ; les désignations
-- (ordonnateurs, comptables) et la nomenclature des lignes restent à arrêter par chaque établissement.
--   Engagement (visa de l'ordonnateur, contrôle du crédit disponible) → liquidation (service fait, création de la
--   dette fournisseur) → mandat (ordonnateur) → prise en charge ou rejet motivé (agent comptable) → paiement.
--   Compte administratif (ordonnateur), compte de gestion (comptable) et état de concordance.

alter table budget_lines drop constraint if exists budget_lines_account_prefix_check;
alter table budget_lines add constraint budget_lines_account_prefix_check check (account_prefix ~ '^[267][0-9]{1,5}$');

create table if not exists public_finance_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  enabled boolean not null default false,
  ordonnateurs uuid[] not null default '{}',
  comptables uuid[] not null default '{}',
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  check (not (ordonnateurs && comptables))
);
alter table public_finance_settings enable row level security;
drop policy if exists public_finance_settings_select on public_finance_settings;
create policy public_finance_settings_select on public_finance_settings for select using (clinic_id = current_clinic_id());
grant select on public_finance_settings to authenticated;
grant all on public_finance_settings to service_role;

create or replace function pf_set_settings(p_enabled boolean, p_ordonnateurs uuid[], p_comptables uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_ordonnateurs && p_comptables then raise exception 'Séparation des fonctions : une même personne ne peut être ordonnateur et comptable'; end if;
  if exists (select 1 from unnest(coalesce(p_ordonnateurs, '{}') || coalesce(p_comptables, '{}')) u where not exists (select 1 from profiles p where p.id = u and p.clinic_id = current_clinic_id())) then
    raise exception 'Personne inconnue dans l''établissement';
  end if;
  if exists (select 1 from unnest(coalesce(p_ordonnateurs, '{}')) u join profiles p on p.id = u where p.role not in ('admin', 'direction')) then
    raise exception 'L''ordonnateur (ou son délégué) doit avoir le rôle administration ou direction';
  end if;
  if exists (select 1 from unnest(coalesce(p_comptables, '{}')) u join profiles p on p.id = u where p.role <> 'comptable') then
    raise exception 'L''agent comptable doit avoir le rôle comptabilité';
  end if;
  if p_enabled and (cardinality(coalesce(p_ordonnateurs, '{}')) = 0 or cardinality(coalesce(p_comptables, '{}')) = 0) then
    raise exception 'Désignez au moins un ordonnateur et un agent comptable';
  end if;
  insert into public_finance_settings(clinic_id, enabled, ordonnateurs, comptables) values (current_clinic_id(), p_enabled, coalesce(p_ordonnateurs, '{}'), coalesce(p_comptables, '{}'))
  on conflict (clinic_id) do update set enabled = excluded.enabled, ordonnateurs = excluded.ordonnateurs, comptables = excluded.comptables, updated_by = auth.uid(), updated_at = now();
end $$;

create or replace function pf_is(p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select enabled and auth.uid() = any(case p_kind when 'ordonnateur' then ordonnateurs else comptables end)
                   from public_finance_settings where clinic_id = current_clinic_id()), false)
$$;

create table if not exists budget_commitments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  year integer not null,
  line_id uuid not null references budget_lines(id) on delete restrict,
  supplier_id uuid references suppliers(id) on delete restrict,
  purchase_order_id uuid references purchase_orders(id) on delete set null,
  object text not null check (length(trim(object)) between 3 and 300),
  amount bigint not null check (amount > 0),
  status text not null default 'propose' check (status in ('propose', 'engage', 'solde', 'annule')),
  proposed_by uuid references profiles(id) on delete set null default auth.uid(),
  approved_by uuid references profiles(id) on delete set null,
  approved_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  unique (clinic_id, year, number)
);
create table if not exists budget_liquidations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  commitment_id uuid not null references budget_commitments(id) on delete restrict,
  expense_id uuid not null references expenses(id) on delete restrict,
  amount bigint not null check (amount > 0),
  service_done_on date not null,
  invoice_ref text not null,
  certified_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists budget_mandates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null,
  year integer not null,
  liquidation_id uuid not null references budget_liquidations(id) on delete restrict,
  amount bigint not null check (amount > 0),
  status text not null default 'emis' check (status in ('emis', 'pris_en_charge', 'rejete', 'paye')),
  issued_by uuid references profiles(id) on delete set null default auth.uid(),
  issued_at timestamptz not null default now(),
  handled_by uuid references profiles(id) on delete set null,
  handled_at timestamptz,
  reject_reason text,
  paid_by uuid references profiles(id) on delete set null,
  paid_at timestamptz,
  payment_id uuid references expense_payments(id) on delete set null,
  unique (clinic_id, year, number)
);
create unique index if not exists budget_mandates_live on budget_mandates(liquidation_id) where status <> 'rejete';
do $$ declare t text; begin
  foreach t in array array['budget_commitments', 'budget_liquidations', 'budget_mandates'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''direction'', ''comptable'', ''achats''))', t || '_select', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;

-- Crédit disponible d'une ligne : dotation − engagements en cours (proposés compris, pour ne pas surengager).
create or replace function pf_available(p_line uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path = public as $$
  select l.amount - coalesce((select sum(case when c.status = 'solde' then coalesce((select sum(q.amount) from budget_liquidations q where q.commitment_id = c.id), 0) else c.amount end)
                               from budget_commitments c where c.line_id = l.id and c.status in ('propose', 'engage', 'solde') and c.id is distinct from p_except), 0)
  from budget_lines l where l.id = p_line
$$;

create or replace function pf_commit(p_line uuid, p_supplier uuid, p_object text, p_amount bigint, p_po uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare l budget_lines%rowtype; v uuid; ord boolean := pf_is('ordonnateur');
begin
  if not coalesce((select enabled from public_finance_settings where clinic_id = current_clinic_id()), false) then raise exception 'La chaîne de la dépense publique n''est pas activée'; end if;
  if pf_is('comptable') then raise exception 'Séparation des fonctions : l''agent comptable n''engage pas de dépense'; end if;
  if not (ord or has_role('admin', 'direction', 'comptable', 'achats')) then raise exception 'Droits insuffisants'; end if;
  select * into l from budget_lines where id = p_line and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Ligne budgétaire introuvable'; end if;
  if left(l.account_prefix, 1) = '7' then raise exception 'Une ligne de recettes ne s''engage pas'; end if;
  if p_amount > pf_available(p_line) then raise exception 'Crédit insuffisant sur la ligne « % » : disponible % FCFA', l.label, pf_available(p_line); end if;
  perform pg_advisory_xact_lock(hashtext('eng' || current_clinic_id()::text || l.year));
  insert into budget_commitments(clinic_id, number, year, line_id, supplier_id, purchase_order_id, object, amount, status, approved_by, approved_at)
  values (current_clinic_id(), coalesce((select max(number) from budget_commitments where clinic_id = current_clinic_id() and year = l.year), 0) + 1, l.year,
          p_line, p_supplier, p_po, trim(p_object), p_amount, case when ord then 'engage' else 'propose' end, case when ord then auth.uid() end, case when ord then now() end)
  returning id into v;
  return v;
end $$;

create or replace function pf_decide_commitment(p_id uuid, p_approve boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c budget_commitments%rowtype;
begin
  if not pf_is('ordonnateur') then raise exception 'Réservé à l''ordonnateur'; end if;
  select * into c from budget_commitments where id = p_id and clinic_id = current_clinic_id() for update;
  if not found or c.status <> 'propose' then raise exception 'Engagement introuvable ou déjà traité'; end if;
  if p_approve then
    if c.amount > pf_available(c.line_id, c.id) then raise exception 'Crédit insuffisant : disponible % FCFA', pf_available(c.line_id, c.id); end if;
    update budget_commitments set status = 'engage', approved_by = auth.uid(), approved_at = now() where id = p_id;
  else
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif du refus obligatoire'; end if;
    update budget_commitments set status = 'annule', cancel_reason = trim(p_reason), approved_by = auth.uid(), approved_at = now() where id = p_id;
  end if;
end $$;

-- Liquidation : constat du service fait et de la dette ; crée la dépense fournisseur (écriture 6x/2x – 401).
create or replace function pf_liquidate(p_commitment uuid, p_amount bigint, p_account text, p_invoice_ref text, p_service_done date, p_close boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare c budget_commitments%rowtype; l budget_lines%rowtype; done bigint; e uuid; q uuid;
begin
  if pf_is('comptable') then raise exception 'Séparation des fonctions : l''agent comptable ne liquide pas'; end if;
  if not (pf_is('ordonnateur') or has_role('admin', 'direction', 'comptable', 'achats')) then raise exception 'Droits insuffisants'; end if;
  select * into c from budget_commitments where id = p_commitment and clinic_id = current_clinic_id() for update;
  if not found or c.status <> 'engage' then raise exception 'L''engagement doit être visé par l''ordonnateur'; end if;
  if c.supplier_id is null then raise exception 'Fournisseur manquant sur l''engagement'; end if;
  select * into l from budget_lines where id = c.line_id;
  if not (p_account like l.account_prefix || '%') then raise exception 'Le compte % n''appartient pas à la ligne %', p_account, l.account_prefix; end if;
  if not exists (select 1 from accounts where clinic_id = c.clinic_id and number = p_account) then raise exception 'Compte % absent du plan comptable', p_account; end if;
  if p_service_done is null or p_service_done > current_date then raise exception 'Date de service fait invalide'; end if;
  if length(trim(coalesce(p_invoice_ref, ''))) < 2 then raise exception 'Référence de la facture du fournisseur obligatoire'; end if;
  select coalesce(sum(amount), 0) into done from budget_liquidations where commitment_id = c.id;
  if done + p_amount > c.amount then raise exception 'La liquidation dépasse le reste engagé (% FCFA)', c.amount - done; end if;
  insert into expenses(clinic_id, supplier_id, reference, expense_date, account, department_id, label, amount, created_by, purchase_order_id)
  values (c.clinic_id, c.supplier_id, trim(p_invoice_ref), p_service_done, p_account, l.department_id, left('Eng. ' || c.number || '/' || c.year || ' — ' || c.object, 200), p_amount, auth.uid(), c.purchase_order_id)
  returning id into e;
  insert into budget_liquidations(clinic_id, commitment_id, expense_id, amount, service_done_on, invoice_ref) values (c.clinic_id, c.id, e, p_amount, p_service_done, trim(p_invoice_ref))
  returning id into q;
  if p_close or done + p_amount = c.amount then update budget_commitments set status = 'solde' where id = c.id; end if;
  return q;
end $$;

create or replace function pf_mandate(p_liquidation uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare q budget_liquidations%rowtype; y integer; v uuid;
begin
  if not pf_is('ordonnateur') then raise exception 'Le mandat est signé par l''ordonnateur'; end if;
  select * into q from budget_liquidations where id = p_liquidation and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Liquidation introuvable'; end if;
  if exists (select 1 from budget_mandates where liquidation_id = q.id and status <> 'rejete') then raise exception 'Déjà mandatée'; end if;
  y := extract(year from current_date)::int;
  perform pg_advisory_xact_lock(hashtext('man' || current_clinic_id()::text || y));
  insert into budget_mandates(clinic_id, number, year, liquidation_id, amount)
  values (q.clinic_id, coalesce((select max(number) from budget_mandates where clinic_id = q.clinic_id and year = y), 0) + 1, y, q.id, q.amount) returning id into v;
  return v;
end $$;

-- Contrôles de l'agent comptable avant prise en charge : qualité de l'ordonnateur, disponibilité du crédit,
-- service fait, exacte liquidation. Un rejet est motivé et renvoie le dossier à l'ordonnateur.
create or replace function pf_take_charge(p_mandate uuid, p_accept boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare m budget_mandates%rowtype;
begin
  if not pf_is('comptable') then raise exception 'Réservé à l''agent comptable'; end if;
  select * into m from budget_mandates where id = p_mandate and clinic_id = current_clinic_id() for update;
  if not found or m.status <> 'emis' then raise exception 'Mandat introuvable ou déjà traité'; end if;
  if m.issued_by = auth.uid() then raise exception 'Séparation des fonctions'; end if;
  if not p_accept and length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Motif du rejet obligatoire'; end if;
  update budget_mandates set status = case when p_accept then 'pris_en_charge' else 'rejete' end, handled_by = auth.uid(), handled_at = now(),
    reject_reason = case when p_accept then null else trim(p_reason) end where id = p_mandate;
  if not p_accept then
    perform notify_staff(m.clinic_id, array['admin', 'direction']::staff_role[], 'warn', 'Mandat n° ' || m.number || '/' || m.year || ' rejeté par l''agent comptable', trim(p_reason), '/comptabilite/depense-publique', null);
  end if;
end $$;

create or replace function pf_pay(p_mandate uuid, p_method text, p_reference text, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare m budget_mandates%rowtype; q budget_liquidations%rowtype; pid uuid;
begin
  if not pf_is('comptable') then raise exception 'Le paiement est effectué par l''agent comptable'; end if;
  select * into m from budget_mandates where id = p_mandate and clinic_id = current_clinic_id() for update;
  if not found or m.status <> 'pris_en_charge' then raise exception 'Le mandat doit être pris en charge avant paiement'; end if;
  if p_method not in ('banque', 'especes', 'wave', 'orange_money') then raise exception 'Mode de paiement invalide'; end if;
  select * into q from budget_liquidations where id = m.liquidation_id;
  insert into expense_payments(clinic_id, expense_id, amount, method, reference, paid_on, created_by)
  values (m.clinic_id, q.expense_id, m.amount, p_method, nullif(trim(p_reference), ''), coalesce(p_date, current_date), auth.uid()) returning id into pid;
  update budget_mandates set status = 'paye', paid_by = auth.uid(), paid_at = now(), payment_id = pid where id = p_mandate;
  return pid;
end $$;

-- Situation d'exécution par ligne (dépenses) et par prévision (recettes).
create or replace function pf_execution(p_year integer)
returns table(line_id uuid, account_prefix text, label text, kind text, credits bigint, engaged bigint, liquidated bigint, mandated bigint, taken bigint, paid bigint, realized bigint)
language sql stable security definer set search_path = public as $$
  select l.id, l.account_prefix, l.label, case when left(l.account_prefix, 1) = '7' then 'recette' when left(l.account_prefix, 1) = '2' then 'investissement' else 'fonctionnement' end,
    l.amount,
    coalesce((select sum(c.amount) from budget_commitments c where c.line_id = l.id and c.status in ('engage', 'solde')), 0)::bigint,
    coalesce((select sum(q.amount) from budget_liquidations q join budget_commitments c on c.id = q.commitment_id where c.line_id = l.id), 0)::bigint,
    coalesce((select sum(m.amount) from budget_mandates m join budget_liquidations q on q.id = m.liquidation_id join budget_commitments c on c.id = q.commitment_id where c.line_id = l.id and m.status <> 'rejete'), 0)::bigint,
    coalesce((select sum(m.amount) from budget_mandates m join budget_liquidations q on q.id = m.liquidation_id join budget_commitments c on c.id = q.commitment_id where c.line_id = l.id and m.status in ('pris_en_charge', 'paye')), 0)::bigint,
    coalesce((select sum(m.amount) from budget_mandates m join budget_liquidations q on q.id = m.liquidation_id join budget_commitments c on c.id = q.commitment_id where c.line_id = l.id and m.status = 'paye'), 0)::bigint,
    case when left(l.account_prefix, 1) = '7' then coalesce((select sum(el.credit - el.debit) from entry_lines el join journal_entries j on j.id = el.entry_id
        where el.clinic_id = l.clinic_id and j.status = 'validee' and el.account like l.account_prefix || '%' and extract(year from j.entry_date) = p_year and j.source_type <> 'cloture'), 0)::bigint end
  from budget_lines l
  where l.clinic_id = current_clinic_id() and l.year = p_year and has_role('admin', 'direction', 'comptable', 'achats')
  order by left(l.account_prefix, 1) desc, l.account_prefix
$$;

-- Concordance entre la comptabilité de l'ordonnateur (mandats émis) et celle du comptable (prises en charge).
create or replace function pf_reconciliation(p_year integer) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'emis', coalesce(sum(m.amount) filter (where m.status <> 'rejete'), 0),
    'pris_en_charge', coalesce(sum(m.amount) filter (where m.status in ('pris_en_charge', 'paye')), 0),
    'en_attente', coalesce(sum(m.amount) filter (where m.status = 'emis'), 0),
    'rejetes', coalesce(sum(m.amount) filter (where m.status = 'rejete'), 0),
    'payes', coalesce(sum(m.amount) filter (where m.status = 'paye'), 0),
    'restes_a_payer', coalesce(sum(m.amount) filter (where m.status = 'pris_en_charge'), 0),
    'ecarts', coalesce(jsonb_agg(jsonb_build_object('number', m.number, 'amount', m.amount, 'status', m.status, 'reason', m.reject_reason) order by m.number)
                filter (where m.status in ('emis', 'rejete')), '[]'::jsonb),
    'paiements_hors_mandat', (select coalesce(sum(x.amount), 0) from expense_payments x where x.clinic_id = current_clinic_id() and extract(year from x.paid_on) = p_year
                               and not exists (select 1 from budget_mandates bm where bm.payment_id = x.id)))
  from budget_mandates m where m.clinic_id = current_clinic_id() and m.year = p_year and has_role('admin', 'direction', 'comptable')
$$;

revoke all on function pf_set_settings(boolean, uuid[], uuid[]), pf_is(text), pf_available(uuid, uuid), pf_commit(uuid, uuid, text, bigint, uuid), pf_decide_commitment(uuid, boolean, text),
  pf_liquidate(uuid, bigint, text, text, date, boolean), pf_mandate(uuid), pf_take_charge(uuid, boolean, text), pf_pay(uuid, text, text, date), pf_execution(integer), pf_reconciliation(integer) from public, anon;
grant execute on function pf_set_settings(boolean, uuid[], uuid[]), pf_is(text), pf_available(uuid, uuid), pf_commit(uuid, uuid, text, bigint, uuid), pf_decide_commitment(uuid, boolean, text),
  pf_liquidate(uuid, bigint, text, text, date, boolean), pf_mandate(uuid), pf_take_charge(uuid, boolean, text), pf_pay(uuid, text, text, date), pf_execution(integer), pf_reconciliation(integer) to authenticated;
