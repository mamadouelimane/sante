-- Lot CPT3 : éditions comptables. Balance à six colonnes et journal centralisateur, calculés en base sur les écritures
-- validées (droits de l'utilisateur appliqués). Rejouable.
create or replace function balance_six(p_du date, p_au date)
returns table (account text, label text, an_debit bigint, an_credit bigint, mvt_debit bigint, mvt_credit bigint, solde_debit bigint, solde_credit bigint)
language sql stable security invoker set search_path = public as $$
  with m as (
    select l.account,
      -- à-nouveaux : comptes de bilan depuis l'origine, comptes de gestion depuis le début de l'année
      sum(l.debit - l.credit) filter (where j.entry_date < p_du and (l.account < '6' or j.entry_date >= date_trunc('year', p_du)::date)) as an,
      sum(l.debit) filter (where j.entry_date between p_du and p_au) as d,
      sum(l.credit) filter (where j.entry_date between p_du and p_au) as c
    from entry_lines l join journal_entries j on j.id = l.entry_id and j.status = 'validee'
    where l.clinic_id = (select current_clinic_id()) and j.entry_date <= p_au
    group by l.account
  )
  select m.account, a.label,
    greatest(coalesce(m.an, 0), 0)::bigint, greatest(-coalesce(m.an, 0), 0)::bigint,
    coalesce(m.d, 0)::bigint, coalesce(m.c, 0)::bigint,
    greatest(coalesce(m.an, 0) + coalesce(m.d, 0) - coalesce(m.c, 0), 0)::bigint,
    greatest(-(coalesce(m.an, 0) + coalesce(m.d, 0) - coalesce(m.c, 0)), 0)::bigint
  from m left join accounts a on a.clinic_id = (select current_clinic_id()) and a.number = m.account
  where coalesce(m.an, 0) <> 0 or coalesce(m.d, 0) <> 0 or coalesce(m.c, 0) <> 0
  order by m.account
$$;
grant execute on function balance_six(date, date) to authenticated;

create or replace function journal_centralizer(p_du date, p_au date)
returns table (journal text, month date, entries bigint, debit bigint, credit bigint)
language sql stable security invoker set search_path = public as $$
  select j.journal, date_trunc('month', j.entry_date)::date, count(distinct j.id), coalesce(sum(l.debit), 0)::bigint, coalesce(sum(l.credit), 0)::bigint
  from journal_entries j join entry_lines l on l.entry_id = j.id
  where j.clinic_id = (select current_clinic_id()) and j.status = 'validee' and j.entry_date between p_du and p_au
  group by 1, 2 order by 1, 2
$$;
grant execute on function journal_centralizer(date, date) to authenticated;
