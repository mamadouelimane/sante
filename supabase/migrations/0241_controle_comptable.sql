create or replace function accounting_department_totals(p_from date, p_to date)
returns table (department uuid, department_name text, charges numeric, products numeric)
language sql stable security invoker set search_path = public as $$
  select l.department_id, coalesce(d.name, 'Sans imputation'),
    coalesce(sum(l.debit::numeric - l.credit) filter (where l.account like '6%'), 0),
    coalesce(sum(l.credit::numeric - l.debit) filter (where l.account like '7%'), 0)
  from journal_entries j join entry_lines l on l.entry_id = j.id and l.clinic_id = j.clinic_id
  left join departments d on d.id = l.department_id and d.clinic_id = j.clinic_id
  where j.clinic_id = current_clinic_id() and has_role('admin','comptable','direction')
    and j.status = 'validee' and j.source_type <> 'cloture'
    and j.entry_date between p_from and p_to and left(l.account, 1) in ('6', '7')
  group by l.department_id, d.name
  order by d.name nulls last, l.department_id
$$;

-- Expose uniquement les métadonnées d'audit comptable aux profils financiers.
create or replace function accounting_audit_events(p_from date, p_to date)
returns table (id bigint, actor uuid, operation text, entity text, reference text, occurred_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.user_id, a.action, a.table_name, a.row_id, a.at
  from audit_log a
  where a.clinic_id = current_clinic_id() and has_role('admin','comptable','direction')
    and a.table_name in ('journal_entries', 'expenses', 'expense_payments', 'fiscal_years', 'fiscal_periods')
    and a.at >= p_from and a.at < p_to + 1
  order by a.at desc, a.id desc
  limit 200
$$;

drop trigger if exists accounting_fiscal_periods_audit on fiscal_periods;
create trigger accounting_fiscal_periods_audit after insert or update or delete on fiscal_periods
for each row execute function trg_audit();
drop trigger if exists accounting_fiscal_years_audit on fiscal_years;
create trigger accounting_fiscal_years_audit after insert or update or delete on fiscal_years
for each row execute function trg_audit();

revoke all on function accounting_department_totals(date,date) from public, anon;
revoke all on function accounting_audit_events(date,date) from public, anon;
grant execute on function accounting_department_totals(date,date) to authenticated;
grant execute on function accounting_audit_events(date,date) to authenticated;
