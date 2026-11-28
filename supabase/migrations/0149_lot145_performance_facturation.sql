-- Lot 145 : performance des écrans de facturation (« À facturer », file de la caisse).
-- 1. Index manquants sur les recherches faites pour chaque patient (factures par demande d'analyse, d'imagerie, par consultation ;
--    interventions par patient).
-- 2. Patients à facturer sur une période choisie (7, 30, 120 jours) : la file de la caisse ne recalcule que les patients récents.
--    unbilled_patients() sans argument garde son comportement (120 jours).

create index if not exists invoices_lab_order_idx on invoices(lab_order_id) where lab_order_id is not null;
create index if not exists invoices_imaging_order_idx on invoices(imaging_order_id) where imaging_order_id is not null;
create index if not exists invoices_visit_idx on invoices(visit_id) where visit_id is not null;
create index if not exists surgeries_patient_idx on surgeries(patient_id);
create index if not exists invoice_items_ref_idx on invoice_items(ref_id) where ref_id is not null;

create or replace function unbilled_patients(p_days integer) returns table(patient_id uuid, file_number text, full_name text, items bigint, amount bigint, oldest timestamptz)
language sql stable security definer set search_path = public as $$
  with w as (select now() - make_interval(days => greatest(1, least(coalesce(p_days, 120), 120))) as since),
  c as (
    select distinct patient_id from (
      select lo.patient_id from lab_orders lo, w where lo.clinic_id = current_clinic_id() and lo.created_at > w.since and lo.status <> 'annulee'
      union select o.patient_id from imaging_orders o, w where o.clinic_id = current_clinic_id() and o.created_at > w.since and o.status <> 'annulee'
      union select s.patient_id from surgeries s, w where s.clinic_id = current_clinic_id() and s.status = 'terminee' and s.price is not null and s.scheduled_at > w.since
      union select a.patient_id from performed_acts a, w where a.clinic_id = current_clinic_id() and a.cancelled_at is null and a.performed_at > w.since
      union select v.patient_id from opd_visits v join tariff_settings ts on ts.clinic_id = v.clinic_id and ts.consult_billing_since is not null, w
             where v.clinic_id = current_clinic_id() and v.status = 'terminee' and v.created_at > w.since and v.created_at >= ts.consult_billing_since) z
  )
  select p.id, p.file_number, p.first_name || ' ' || p.last_name, count(*), sum(u.quantity * u.unit_price)::bigint, min(u.done_at)
    from c join patients p on p.id = c.patient_id
    cross join lateral unbilled_items(p.id, null) u
   where has_role('admin', 'accueil', 'caisse', 'comptable', 'direction')
   group by p.id, p.file_number, p.first_name, p.last_name
   order by min(u.done_at)
$$;
revoke all on function unbilled_patients(integer) from public, anon;
grant execute on function unbilled_patients(integer) to authenticated;

create or replace function unbilled_patients() returns table(patient_id uuid, file_number text, full_name text, items bigint, amount bigint, oldest timestamptz)
language sql stable security definer set search_path = public as $$ select * from unbilled_patients(120) $$;

analyze invoices; analyze invoice_items; analyze surgeries;
