-- Situation de trésorerie opérationnelle. Les lignes distinguent les flux réels
-- des imputations et des transferts internes.
create or replace function consolidated_cash_day(p_day date)
returns table (category text, method text, operations bigint, amount bigint)
language sql stable security invoker set search_path = public as $$
  with scope as (
    select current_clinic_id() as clinic_id,
      p_day::timestamp at time zone 'UTC' as begins,
      (p_day + 1)::timestamp at time zone 'UTC' as ends
    where has_role('admin','direction')
  ), movements as (
    select case when p.method in ('caution','avoir') then 'imputations' else 'factures' end as category,
      p.method, p.amount from payments p join scope s on p.clinic_id = s.clinic_id
      where p.paid_at >= s.begins and p.paid_at < s.ends
    union all
    select 'avances', p.method, p.amount from patient_deposits p join scope s on p.clinic_id = s.clinic_id
      where p.received_at >= s.begins and p.received_at < s.ends and p.kind <> 'avoir'
    union all
    select 'remboursements', r.method, r.amount from deposit_refunds r join scope s on r.clinic_id = s.clinic_id
      where r.refunded_at >= s.begins and r.refunded_at < s.ends
    union all
    select 'pharmacie', p.method, p.total from counter_sales p join scope s on p.clinic_id = s.clinic_id
      where p.sold_at >= s.begins and p.sold_at < s.ends and p.status = 'payee'
    union all
    select 'coffre', 'especes', d.amount from cash_drops d join scope s on d.clinic_id = s.clinic_id
      where d.dropped_at >= s.begins and d.dropped_at < s.ends
  )
  select m.category, m.method, count(*), sum(m.amount) from movements m
  group by m.category, m.method order by m.category, m.method
$$;
revoke all on function consolidated_cash_day(date) from public, anon;
grant execute on function consolidated_cash_day(date) to authenticated;
