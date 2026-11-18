-- Lot 17 : grilles tarifaires par catégorie de patient et gratuités de l'État (Plan Sésame, moins de 5 ans,
-- césarienne, dialyse) avec justificatifs.

-- ---------------------------------------------------------------- catégories tarifaires
create table if not exists tariff_categories (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  coefficient integer not null default 100 check (coefficient between 0 and 500),   -- % du prix de base
  is_default boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);
create unique index if not exists tariff_categories_one_default on tariff_categories(clinic_id) where is_default;

-- prix particulier d'un élément du catalogue pour une catégorie (prioritaire sur le coefficient)
create table if not exists tariff_prices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  category_id uuid not null references tariff_categories(id) on delete cascade,
  kind text not null check (kind in ('consultation','service','forfait','examen','medicament','sejour','acte')),
  ref_id uuid not null,
  label text not null,
  price integer not null check (price >= 0),
  created_at timestamptz not null default now(),
  unique (category_id, kind, ref_id)
);

alter table patients add column if not exists tariff_category_id uuid references tariff_categories(id) on delete set null;
alter table invoices add column if not exists tariff_category_id uuid references tariff_categories(id) on delete set null;
alter table invoice_items add column if not exists base_price integer check (base_price >= 0);

-- ---------------------------------------------------------------- gratuités
create table if not exists free_care_schemes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  code text not null,
  name text not null,
  payer_id uuid references payers(id) on delete set null,
  rule text not null default 'manuel' check (rule in ('age_min','age_max','manuel')),
  age_limit integer check (age_limit between 0 and 120),
  proof_label text not null default 'Justificatif',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);
alter table invoices add column if not exists free_care_scheme_id uuid references free_care_schemes(id) on delete set null;
alter table invoices add column if not exists free_care_proof text;
create index if not exists invoices_free_care_idx on invoices(clinic_id, free_care_scheme_id) where free_care_scheme_id is not null;

-- ---------------------------------------------------------------- référentiel d'un établissement
create or replace function seed_tariffs(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into payers(clinic_id, name, kind, rate, delay_days) values
    (p_clinic, 'État — Plan Sésame (60 ans et plus)', 'etat', 100, 120),
    (p_clinic, 'État — gratuité des moins de 5 ans', 'etat', 100, 120),
    (p_clinic, 'État — gratuité de la césarienne', 'etat', 100, 120),
    (p_clinic, 'État — gratuité de la dialyse', 'etat', 100, 120)
  on conflict (clinic_id, name) do nothing;
  insert into tariff_categories(clinic_id, name, coefficient, is_default) values
    (p_clinic, 'Tarif normal', 100, true),
    (p_clinic, 'Agent de l''établissement', 50, false),
    (p_clinic, 'Indigent (après enquête sociale)', 0, false),
    (p_clinic, 'Non-résident', 150, false)
  on conflict (clinic_id, name) do nothing;
  insert into free_care_schemes(clinic_id, code, name, payer_id, rule, age_limit, proof_label)
  select p_clinic, s.code, s.name, (select id from payers where clinic_id = p_clinic and name = s.payer), s.rule, s.age, s.proof
  from (values
    ('sesame', 'Plan Sésame (60 ans et plus)', 'État — Plan Sésame (60 ans et plus)', 'age_min', 60, 'Pièce d''identité (date de naissance)'),
    ('moins5', 'Gratuité des moins de 5 ans', 'État — gratuité des moins de 5 ans', 'age_max', 4, 'Extrait de naissance ou carnet de santé'),
    ('cesarienne', 'Gratuité de la césarienne', 'État — gratuité de la césarienne', 'manuel', null, 'Compte rendu opératoire'),
    ('dialyse', 'Gratuité de la dialyse', 'État — gratuité de la dialyse', 'manuel', null, 'Prescription du néphrologue')
  ) as s(code, name, payer, rule, age, proof)
  on conflict (clinic_id, code) do nothing;
end $$;
revoke execute on function seed_tariffs(uuid) from public, anon, authenticated;
grant execute on function seed_tariffs(uuid) to service_role;

do $$ declare c uuid; begin
  for c in select id from clinics loop perform seed_tariffs(c); end loop;
end $$;

-- nouvelle clinique : référentiel tarifaire semé à la création
create or replace function seed_clinic_reference_tariffs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform seed_tariffs(new.id);
  return null;
end $$;
revoke execute on function seed_clinic_reference_tariffs() from public, anon, authenticated;
drop trigger if exists clinics_seed_tariffs on clinics;
create trigger clinics_seed_tariffs after insert on clinics for each row execute function seed_clinic_reference_tariffs();

-- ---------------------------------------------------------------- application à la facturation
-- À la création d'une facture : catégorie tarifaire du patient (ou celle par défaut), puis prise en charge :
-- couverture du patient d'abord, sinon gratuité selon l'âge.
create or replace function invoices_apply_coverage() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; s record; v_age integer;
begin
  select pa.payer_id, pa.coverage_rate, pa.rights_until, pa.birth_date, pa.nin, pa.tariff_category_id, py.active
    into p from patients pa left join payers py on py.id = pa.payer_id where pa.id = new.patient_id;
  if new.tariff_category_id is null then
    new.tariff_category_id := coalesce(
      (select id from tariff_categories where id = p.tariff_category_id and active),
      (select id from tariff_categories where clinic_id = new.clinic_id and is_default and active));
  end if;
  if new.no_coverage or new.payer_id is not null then
    if new.payer_id is not null and new.payer_status = 'na' then new.payer_status := 'a_envoyer'; end if;
    return new;
  end if;
  if p.payer_id is not null and coalesce(p.active, false) and p.coverage_rate > 0
     and (p.rights_until is null or p.rights_until >= current_date) then
    new.payer_id := p.payer_id;
    new.coverage_rate := p.coverage_rate;
    new.payer_status := 'a_envoyer';
    return new;
  end if;
  if p.birth_date is not null then
    v_age := extract(year from age(current_date, p.birth_date))::integer;
    select f.id, f.payer_id, f.name into s from free_care_schemes f join payers py on py.id = f.payer_id and py.active
     where f.clinic_id = new.clinic_id and f.active
       and ((f.rule = 'age_min' and v_age >= f.age_limit) or (f.rule = 'age_max' and v_age <= f.age_limit))
     order by f.code limit 1;
    if found then
      new.payer_id := s.payer_id;
      new.coverage_rate := 100;
      new.payer_status := 'a_envoyer';
      new.free_care_scheme_id := s.id;
      new.free_care_proof := 'Âge vérifié : né(e) le ' || to_char(p.birth_date, 'DD/MM/YYYY') || coalesce(' — NIN ' || p.nin, '');
    end if;
  end if;
  return new;
end $$;

-- Si la prise en charge change (retrait, autre organisme), la gratuité et son justificatif suivent.
create or replace function invoices_free_care_sync() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.payer_id is distinct from old.payer_id and new.free_care_scheme_id is not distinct from old.free_care_scheme_id then
    new.free_care_scheme_id := null;
    new.free_care_proof := null;
  end if;
  return new;
end $$;
drop trigger if exists invoices_free_care_sync on invoices;
create trigger invoices_free_care_sync before update on invoices for each row execute function invoices_free_care_sync();

-- Prix appliqué d'une ligne : prix particulier de la catégorie, sinon prix de base × coefficient.
create or replace function invoice_items_tariff() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cat uuid; v_coef integer; v_price integer;
begin
  -- prix déjà calculé par l'écran de facturation (prix de base fourni à côté) : on le garde
  if new.base_price is not null or new.kind = 'autre' then
    new.base_price := coalesce(new.base_price, new.unit_price);
    return new;
  end if;
  new.base_price := new.unit_price;
  select i.tariff_category_id, c.coefficient into v_cat, v_coef
    from invoices i left join tariff_categories c on c.id = i.tariff_category_id where i.id = new.invoice_id;
  if v_cat is null then return new; end if;
  if new.ref_id is not null then
    select price into v_price from tariff_prices where category_id = v_cat and kind = new.kind and ref_id = new.ref_id;
  end if;
  new.unit_price := coalesce(v_price, round(new.base_price * v_coef / 100.0)::integer);
  return new;
end $$;
revoke execute on function invoice_items_tariff() from public, anon, authenticated;
drop trigger if exists invoice_items_tariff on invoice_items;
create trigger invoice_items_tariff before insert on invoice_items for each row execute function invoice_items_tariff();

-- Une facture à zéro (indigent, gratuité totale) est soldée.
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
      when v_paid >= v_patient and exists (select 1 from invoice_items where invoice_id = p_invoice) then 'payee'
      when v_paid > 0 then 'partielle'
      else 'impayee' end,
    updated_at = now()
  where id = p_invoice;
end $$;
revoke execute on function recompute_invoice(uuid) from public, anon, authenticated;

-- Gratuité appliquée à la main (césarienne, dialyse, ou tranche d'âge non détectée) avec son justificatif.
create or replace function apply_free_care(p_invoice uuid, p_scheme uuid, p_proof text) returns void
language plpgsql security definer set search_path = public as $$
declare v invoices%rowtype; s free_care_schemes%rowtype;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la caisse et à l''administration'; end if;
  select * into v from invoices where id = p_invoice and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if v.status = 'annulee' then raise exception 'Facture annulée'; end if;
  if v.batch_id is not null or v.payer_status not in ('na','a_envoyer') then raise exception 'Facture déjà transmise à un organisme'; end if;
  if v.paid > 0 then raise exception 'Un paiement est déjà enregistré : remboursez-le avant d''appliquer une gratuité'; end if;
  select * into s from free_care_schemes where id = p_scheme and clinic_id = v.clinic_id and active;
  if not found or s.payer_id is null then raise exception 'Gratuité inconnue ou sans organisme payeur'; end if;
  if length(trim(coalesce(p_proof, ''))) < 4 then raise exception 'Indiquez le justificatif (%)', s.proof_label; end if;
  update invoices set payer_id = s.payer_id, coverage_rate = 100, no_coverage = false, payer_status = 'a_envoyer',
         free_care_scheme_id = s.id, free_care_proof = trim(p_proof)
   where id = p_invoice;
end $$;
revoke execute on function apply_free_care(uuid, uuid, text) from public, anon;
grant execute on function apply_free_care(uuid, uuid, text) to authenticated;

-- Bilan des gratuités d'un mois, par dispositif (pour l'État et la direction).
create or replace function free_care_summary(p_month date) returns table(scheme_id uuid, code text, name text, invoices bigint, patients bigint, amount bigint, sent bigint, paid bigint)
language sql stable security definer set search_path = public as $$
  select f.id, f.code, f.name, count(i.id), count(distinct i.patient_id), coalesce(sum(i.payer_amount), 0),
         coalesce(sum(i.payer_amount) filter (where i.payer_status in ('envoyee','payee','rejetee')), 0),
         coalesce(sum(i.payer_amount) filter (where i.payer_status = 'payee'), 0)
  from free_care_schemes f
  left join invoices i on i.free_care_scheme_id = f.id and i.status <> 'annulee'
       and i.issued_at >= date_trunc('month', p_month) and i.issued_at < date_trunc('month', p_month) + interval '1 month'
  where f.clinic_id = current_clinic_id() and has_role('admin','direction','comptable','caisse')
  group by f.id, f.code, f.name order by f.name;
$$;
revoke execute on function free_care_summary(date) from public, anon;
grant execute on function free_care_summary(date) to authenticated;

-- ---------------------------------------------------------------- droits
select apply_tenant_policies('tariff_categories', array['admin']::staff_role[]);
select apply_tenant_policies('tariff_prices', array['admin']::staff_role[]);
select apply_tenant_policies('free_care_schemes', array['admin']::staff_role[]);
grant select, insert, update, delete on tariff_categories, tariff_prices, free_care_schemes to authenticated;
revoke all on tariff_categories, tariff_prices, free_care_schemes from anon;
grant all on tariff_categories, tariff_prices, free_care_schemes to service_role;

do $$ declare t text; begin
  foreach t in array array['tariff_categories','tariff_prices','free_care_schemes'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- rapport mensuel : montant des gratuités
create or replace function management_report(p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m0 date := date_trunc('month', p_month)::date; m1 date; ndays int; t0 timestamptz; t1 timestamptz;
  r jsonb; jours numeric; sorties int; lits int; deces int;
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la direction'; end if;
  m1 := (m0 + interval '1 month')::date; ndays := m1 - m0; t0 := m0::timestamptz; t1 := m1::timestamptz;
  -- journées : part de chaque séjour comprise dans le mois (bornée à aujourd'hui)
  select coalesce(sum(greatest(0, extract(epoch from (least(coalesce(discharged_at, now()), t1, now()) - greatest(admitted_at, t0))) / 86400)), 0)
    into jours from admissions where clinic_id = c and admitted_at < t1 and coalesce(discharged_at, now()) > t0;
  select count(*) filter (where status in ('sortie','transfere','decede')), count(*) filter (where status = 'decede')
    into sorties, deces from admissions where clinic_id = c and discharged_at >= t0 and discharged_at < t1;
  select count(*) into lits from beds where clinic_id = c and status <> 'bloque';
  r := jsonb_build_object(
    'mois', m0,
    'activite', jsonb_build_object(
      'consultations', (select count(*) from opd_visits where clinic_id = c and status = 'terminee' and visit_date >= m0 and visit_date < m1),
      'nouveaux_patients', (select count(*) from patients where clinic_id = c and created_at >= t0 and created_at < t1),
      'urgences', (select count(*) from er_visits where clinic_id = c and arrived_at >= t0 and arrived_at < t1),
      'urgences_graves', (select count(*) from er_visits where clinic_id = c and triage <= 2 and arrived_at >= t0 and arrived_at < t1),
      'admissions', (select count(*) from admissions where clinic_id = c and admitted_at >= t0 and admitted_at < t1),
      'sorties', sorties,
      'deces', deces,
      'journees', round(jours),
      'dms', case when sorties > 0 then round(jours / sorties, 1) end,
      'lits', lits,
      'taux_occupation', case when lits > 0 then round(100 * jours / (lits * least(ndays, greatest(1, current_date - m0 + 1)))::numeric, 1) end,
      'mortalite', case when sorties > 0 then round(100.0 * deces / sorties, 1) end,
      'interventions', (select count(*) from surgeries where clinic_id = c and status = 'terminee' and coalesce(ended_at, scheduled_at) >= t0 and coalesce(ended_at, scheduled_at) < t1),
      'accouchements', (select count(*) from deliveries where clinic_id = c and delivered_at >= t0 and delivered_at < t1),
      'examens_labo', (select count(*) from lab_orders where clinic_id = c and status = 'validee' and created_at >= t0 and created_at < t1),
      'examens_imagerie', (select count(*) from imaging_orders where clinic_id = c and status = 'validee' and validated_at >= t0 and validated_at < t1)),
    'finances', jsonb_build_object(
      'facture', (select coalesce(sum(total), 0) from invoices where clinic_id = c and status <> 'annulee' and issued_at >= t0 and issued_at < t1),
      'part_organismes', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and status <> 'annulee' and issued_at >= t0 and issued_at < t1),
      'gratuites', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and status <> 'annulee' and free_care_scheme_id is not null and issued_at >= t0 and issued_at < t1),
      'encaisse', (select coalesce(sum(amount), 0) from payments where clinic_id = c and paid_at >= t0 and paid_at < t1),
      'regle_organismes', (select coalesce(sum(paid_amount), 0) from claim_batches where clinic_id = c and settled_at >= t0 and settled_at < t1),
      'creances_patients', (select coalesce(sum(greatest(0, total - payer_amount - paid)), 0) from invoices where clinic_id = c and status in ('impayee','partielle')),
      'creances_organismes', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and status <> 'annulee' and payer_amount > 0 and coalesce(payer_status, '') not in ('payee','rejetee')),
      'depenses', (select coalesce(sum(amount), 0) from expenses where clinic_id = c and status <> 'annulee' and expense_date >= m0 and expense_date < m1),
      'masse_salariale', (select coalesce(sum(employer_cost), 0) from pay_runs where clinic_id = c and month = m0 and status <> 'brouillon'),
      'produits_comptables', (select coalesce(sum(l.credit - l.debit), 0) from entry_lines l join journal_entries j on j.id = l.entry_id
                               where l.clinic_id = c and j.status = 'validee' and left(l.account, 1) = '7' and j.entry_date >= m0 and j.entry_date < m1),
      'charges_comptables', (select coalesce(sum(l.debit - l.credit), 0) from entry_lines l join journal_entries j on j.id = l.entry_id
                               where l.clinic_id = c and j.status = 'validee' and left(l.account, 1) = '6' and j.entry_date >= m0 and j.entry_date < m1)),
    'rh', jsonb_build_object(
      'effectif', (select count(*) from employees where clinic_id = c and status = 'actif'),
      'entrees', (select count(*) from employees where clinic_id = c and hire_date >= m0 and hire_date < m1),
      'sorties', (select count(*) from employees where clinic_id = c and exit_date >= m0 and exit_date < m1),
      'jours_maladie', (select coalesce(sum(working_days(greatest(start_date, m0), least(end_date, m1 - 1))), 0) from leaves
                        where clinic_id = c and kind = 'maladie' and status = 'approuve' and start_date < m1 and end_date >= m0),
      'cdd_echeance_60j', (select count(*) from employees where clinic_id = c and status = 'actif' and contract_end between current_date and current_date + 60)),
    'qualite', jsonb_build_object(
      'evenements', (select count(*) from incidents where clinic_id = c and occurred_at >= t0 and occurred_at < t1),
      'graves', (select count(*) from incidents where clinic_id = c and severity >= 4 and occurred_at >= t0 and occurred_at < t1),
      'ias', (select count(*) from incidents where clinic_id = c and category = 'infection' and occurred_at >= t0 and occurred_at < t1),
      'chutes', (select count(*) from incidents where clinic_id = c and category = 'chute' and occurred_at >= t0 and occurred_at < t1),
      'non_analyses', (select count(*) from incidents where clinic_id = c and status = 'declare'),
      'actions_en_retard', (select count(*) from corrective_actions where clinic_id = c and status in ('a_faire','en_cours') and due_date < current_date)),
    'pharmacie', jsonb_build_object(
      'sous_seuil', (select count(*) from drugs d where d.clinic_id = c and d.active and d.reorder_level > 0
                     and coalesce((select sum(quantity) from stock_lots l where l.drug_id = d.id and l.expiry > current_date), 0) <= d.reorder_level),
      'ruptures', (select count(*) from drugs d where d.clinic_id = c and d.active and d.reorder_level > 0
                   and coalesce((select sum(quantity) from stock_lots l where l.drug_id = d.id and l.expiry > current_date), 0) = 0),
      'lots_perimes', (select count(*) from stock_lots where clinic_id = c and quantity > 0 and expiry <= current_date),
      'valeur_peremption_90j', (select coalesce(sum(quantity::bigint * unit_cost), 0) from stock_lots where clinic_id = c and quantity > 0 and expiry > current_date and expiry <= current_date + 90),
      'valeur_stock', (select coalesce(sum(quantity::bigint * unit_cost), 0) from stock_lots where clinic_id = c and quantity > 0 and expiry > current_date)),
    'equipements', jsonb_build_object(
      'total', (select count(*) from equipment where clinic_id = c and status <> 'reforme'),
      'en_panne', (select count(*) from equipment where clinic_id = c and status in ('en_panne','hors_service')),
      'vitaux_en_panne', (select count(*) from equipment where clinic_id = c and criticality = 1 and status in ('en_panne','hors_service','en_maintenance')),
      'ot_ouverts', (select count(*) from work_orders where clinic_id = c and status in ('ouvert','pris_en_charge','attente_piece')),
      'preventif_en_retard', (select count(*) from maintenance_plans where clinic_id = c and active and next_due_on < current_date),
      'disponibilite_vitaux', (select round(avg(equipment_availability(id, t0, t1)), 1) from equipment where clinic_id = c and criticality = 1 and status <> 'reforme')),
    'achats', jsonb_build_object(
      'commandes', (select count(*) from purchase_orders where clinic_id = c and status <> 'annule' and order_date >= m0 and order_date < m1),
      'montant_commande', (select coalesce(sum(total), 0) from purchase_orders where clinic_id = c and status <> 'annule' and order_date >= m0 and order_date < m1),
      'livraisons_en_retard', (select count(*) from purchase_orders where clinic_id = c and status in ('envoye','partiel') and expected_date < current_date),
      'a_viser', (select count(*) from purchase_orders where clinic_id = c and status = 'a_approuver'),
      'demandes_en_attente', (select count(*) from purchase_requests where clinic_id = c and status = 'soumise')));
  return r;
end $$;
grant execute on function management_report(date), sign_monthly_report(date, text) to authenticated;
