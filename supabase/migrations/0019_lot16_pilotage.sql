-- Gravity Santé — lot 16 : pilotage de la direction.
-- Un seul calcul consolidé par mois : activité, finances, ressources humaines, qualité, pharmacie,
-- équipements et achats ; il alimente le tableau de bord de la direction et le rapport mensuel.
-- Idempotent.

create table if not exists monthly_reports (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  data jsonb not null,
  comment text,
  signed_by uuid references profiles(id) on delete set null,
  signed_at timestamptz not null default now(),
  unique (clinic_id, month)
);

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

-- le rapport signé fige les chiffres du mois (archive transmissible au ministère)
create or replace function sign_monthly_report(p_month date, p_comment text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; m0 date := date_trunc('month', p_month)::date;
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la direction'; end if;
  if m0 >= date_trunc('month', current_date)::date then raise exception 'Seul un mois terminé peut être signé'; end if;
  insert into monthly_reports(clinic_id, month, data, comment, signed_by)
  values (current_clinic_id(), m0, management_report(m0), nullif(trim(p_comment), ''), auth.uid())
  on conflict (clinic_id, month) do update set data = excluded.data, comment = excluded.comment, signed_by = excluded.signed_by, signed_at = now()
  returning id into v;
  return v;
end $$;

alter table monthly_reports enable row level security;
drop policy if exists monthly_reports_select on monthly_reports;
create policy monthly_reports_select on monthly_reports for select using (clinic_id = current_clinic_id() and has_role('admin','direction'));
grant select on monthly_reports to authenticated;
grant execute on function management_report(date), sign_monthly_report(date, text) to authenticated;
