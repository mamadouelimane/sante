create function public.reconcile_fixed_assets()
returns table(account text,label text,register_balance bigint,ledger_balance bigint,variance bigint)
language sql stable security definer set search_path = public as $$
  with authorized as (
    select current_clinic_id() as clinic_id
    where has_role('admin','comptable','direction')
  ), assets as (
    select a.*
    from fixed_assets a join authorized c on c.clinic_id = a.clinic_id
    where a.in_service_on <= current_date and (a.disposed_on is null or a.disposed_on > current_date)
      and (a.acquisition_booked or exists (
        select 1 from journal_entries j where j.id = a.integration_entry and j.clinic_id = a.clinic_id
          and j.status = 'validee' and j.entry_date <= current_date
      ))
  ), posted_depreciation as (
    select d.asset_id, sum(d.amount)::bigint as amount
    from depreciation_lines d join assets a on a.id = d.asset_id and a.clinic_id = d.clinic_id
    join journal_entries j on j.id = d.entry_id and j.clinic_id = d.clinic_id
    where j.status = 'validee' and j.entry_date <= current_date
    group by d.asset_id
  ), mapped as (
    select a.account, a.cost as amount from assets a
    union all
    select a.dep_account, -(a.opening_depreciation + coalesce(d.amount,0))
    from assets a left join posted_depreciation d on d.asset_id = a.id
  ), register as (
    select m.account, sum(m.amount)::bigint as balance from mapped m group by m.account
  ), ledger as (
    select b.account,b.label,b.solde from account_balance('-infinity'::date,current_date) b
    where b.account like '2%' or exists(select 1 from register r where r.account = b.account)
  )
  select coalesce(r.account,l.account),l.label,coalesce(r.balance,0),coalesce(l.solde,0),
    coalesce(l.solde,0) - coalesce(r.balance,0)
  from register r full join ledger l on l.account = r.account
  order by 1
$$;
revoke all on function public.reconcile_fixed_assets() from public,anon;
grant execute on function public.reconcile_fixed_assets() to authenticated;
