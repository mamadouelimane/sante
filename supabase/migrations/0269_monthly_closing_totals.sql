create function public.monthly_closing_totals(p_start date, p_end date)
returns table(month date, entries bigint, drafts bigint, debit numeric)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', j.entry_date)::date,
    count(*),
    count(*) filter (where j.status <> 'validee'),
    coalesce(sum(lines.debit), 0)
  from journal_entries j
  left join lateral (
    select sum(l.debit) as debit
    from entry_lines l
    where l.entry_id = j.id and l.clinic_id = j.clinic_id
  ) lines on true
  where j.clinic_id = current_clinic_id()
    and has_role('admin','comptable','direction')
    and j.entry_date between p_start and p_end
  group by 1
  order by 1
$$;
revoke all on function public.monthly_closing_totals(date,date) from public,anon;
grant execute on function public.monthly_closing_totals(date,date) to authenticated;
