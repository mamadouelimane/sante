-- Lot 129 : états financiers SYSCOHADA révisé et clôture annuelle.
--   - Flux de trésorerie (méthode directe) : chaque mouvement de trésorerie (classe 5) est classé selon sa contrepartie
--     (investissement : classe 2, cessions 82, créances sur cessions 414 ; financement : classe 1 ; sinon activité).
--   - Clôture de l'exercice : écriture du 31/12 qui solde les comptes de charges et de produits (classes 6, 7 et 8) dans
--     le résultat net (131 bénéfice / 139 perte), puis clôture des douze mois. Les comptes de bilan restent cumulés
--     (la balance d'ouverture de l'exercice suivant est leur solde au 31/12).
--   - Affectation du résultat (décision de l'organe délibérant) : réserves 1061, report à nouveau 121/129.

create or replace function seed_chart_closing(p_clinic uuid) returns void
language sql security definer set search_path = public as $$
  insert into accounts(clinic_id, number, label) select p_clinic, n, l from (values
    ('1061', 'Réserves'), ('121', 'Report à nouveau créditeur'), ('129', 'Report à nouveau débiteur'),
    ('131', 'Résultat net : bénéfice'), ('139', 'Résultat net : perte'), ('891', 'Impôts sur les bénéfices')
  ) v(n, l) on conflict do nothing
$$;
select seed_chart_closing(id) from clinics;

create table if not exists fiscal_years (
  clinic_id uuid not null references clinics(id),
  year integer not null check (year between 2000 and 2100),
  closed_at timestamptz,
  closed_by uuid references profiles(id),
  result bigint,
  closing_entry uuid references journal_entries(id),
  allocation_entry uuid references journal_entries(id),
  primary key (clinic_id, year)
);
select apply_tenant_policies('fiscal_years', array['admin']::staff_role[]);
grant select on fiscal_years to authenticated;
grant all on fiscal_years to service_role;

-- Balance de gestion (classes 6, 7, 8) hors écriture de clôture : base du compte de résultat d'un exercice clôturé.
create or replace function management_balance(p_from date, p_to date)
returns table(account text, label text, debit bigint, credit bigint, solde bigint)
language sql stable security definer set search_path = public as $$
  select l.account, a.label, sum(l.debit)::bigint, sum(l.credit)::bigint, (sum(l.debit) - sum(l.credit))::bigint
  from entry_lines l join journal_entries j on j.id = l.entry_id join accounts a on a.clinic_id = l.clinic_id and a.number = l.account
  where l.clinic_id = current_clinic_id() and j.status = 'validee' and j.source_type <> 'cloture' and j.entry_date between p_from and p_to
    and left(l.account, 1) in ('6', '7', '8') and has_role('admin', 'comptable', 'direction')
  group by l.account, a.label order by l.account
$$;

-- Flux de trésorerie d'une période (méthode directe).
create or replace function treasury_flows(p_from date, p_to date)
returns table(category text, label text, inflow bigint, outflow bigint)
language sql stable security definer set search_path = public as $$
  with e as (
    select j.id, j.label, j.source_type,
      sum(el.debit - el.credit) filter (where left(el.account, 1) = '5') as cash,
      bool_or(left(el.account, 1) = '2' or el.account in ('82', '414')) as inv,
      bool_or(left(el.account, 1) = '1') as fin
    from journal_entries j join entry_lines el on el.entry_id = j.id
    where j.clinic_id = current_clinic_id() and j.status = 'validee' and j.entry_date between p_from and p_to
      and has_role('admin', 'comptable', 'direction')
    group by j.id, j.label, j.source_type
    having sum(el.debit - el.credit) filter (where left(el.account, 1) = '5') <> 0)
  select case when inv then 'investissement' when fin then 'financement' else 'activite' end,
         case when inv then 'Acquisitions et cessions d''immobilisations' when fin then 'Dotations, subventions et emprunts'
              else case source_type when 'paiement' then 'Encaissements des patients' when 'reglement_organisme' then 'Règlements des organismes et de l''État'
                     when 'vente_comptoir' then 'Ventes au comptoir' when 'avance' then 'Avances reçues des patients' when 'remboursement_avance' then 'Remboursements d''avances'
                     when 'paiement_depense' then 'Paiements des fournisseurs' when 'paiement_paie' then 'Salaires et charges sociales'
                     else 'Autres opérations' end end,
         coalesce(sum(cash) filter (where cash > 0), 0)::bigint, coalesce(-sum(cash) filter (where cash < 0), 0)::bigint
  from e group by 1, 2 order by 1, 2
$$;

-- Résultat de l'exercice (classes 6, 7 et 8 hors écriture de clôture).
create or replace function year_result(p_year integer) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(el.credit - el.debit), 0)::bigint
  from entry_lines el join journal_entries j on j.id = el.entry_id
  where el.clinic_id = current_clinic_id() and j.status = 'validee' and j.source_type <> 'cloture'
    and left(el.account, 1) in ('6', '7', '8') and extract(year from j.entry_date) = p_year
$$;

create or replace function close_fiscal_year(p_year integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); d31 date := make_date(p_year, 12, 31); r record; e uuid; res bigint; m date;
begin
  if not has_role('admin') then raise exception 'Clôture de l''exercice réservée à l''administrateur'; end if;
  if exists (select 1 from fiscal_years where clinic_id = c and year = p_year and closed_at is not null) then raise exception 'Exercice % déjà clôturé', p_year; end if;
  if d31 >= current_date then raise exception 'L''exercice % n''est pas terminé', p_year; end if;
  if exists (select 1 from fiscal_years where clinic_id = c and year < p_year and closed_at is null)
     or exists (select 1 from journal_entries j where j.clinic_id = c and extract(year from j.entry_date) < p_year and j.status = 'validee'
                and not exists (select 1 from fiscal_years y where y.clinic_id = c and y.year = extract(year from j.entry_date)::int and y.closed_at is not null)
                and exists (select 1 from entry_lines el where el.entry_id = j.id and left(el.account, 1) in ('6', '7', '8'))) then
    raise exception 'Clôturez d''abord les exercices antérieurs';
  end if;
  if exists (select 1 from journal_entries where clinic_id = c and status = 'brouillon' and extract(year from entry_date) = p_year) then
    raise exception 'Des écritures en brouillon restent à valider sur l''exercice';
  end if;
  if period_closed(c, d31) then raise exception 'Décembre % est clos : rouvrez-le pour passer l''écriture de clôture', p_year; end if;
  perform seed_chart_closing(c);
  res := year_result(p_year);
  e := new_entry(c, 'OD', d31, 'Clôture de l''exercice ' || p_year || ' : détermination du résultat', 'cloture', null);
  for r in select el.account, sum(el.debit - el.credit) as s from entry_lines el join journal_entries j on j.id = el.entry_id
           where el.clinic_id = c and j.status = 'validee' and left(el.account, 1) in ('6', '7', '8') and extract(year from j.entry_date) = p_year
           group by el.account having sum(el.debit - el.credit) <> 0 loop
    if r.s > 0 then perform add_line(e, c, r.account, 0, r.s, 'Solde ' || r.account, null, null);
    else perform add_line(e, c, r.account, -r.s, 0, 'Solde ' || r.account, null, null); end if;
  end loop;
  if res > 0 then perform add_line(e, c, '131', 0, res, 'Bénéfice de l''exercice ' || p_year, null, null);
  elsif res < 0 then perform add_line(e, c, '139', -res, 0, 'Perte de l''exercice ' || p_year, null, null); end if;
  update journal_entries set status = 'validee' where id = e;
  for m in select generate_series(make_date(p_year, 1, 1), make_date(p_year, 12, 1), interval '1 month')::date loop
    insert into fiscal_periods(clinic_id, month, closed_at, closed_by) values (c, m, now(), auth.uid())
    on conflict (clinic_id, month) do update set closed_at = coalesce(fiscal_periods.closed_at, now()), closed_by = coalesce(fiscal_periods.closed_by, auth.uid());
  end loop;
  insert into fiscal_years(clinic_id, year, closed_at, closed_by, result, closing_entry) values (c, p_year, now(), auth.uid(), res, e)
  on conflict (clinic_id, year) do update set closed_at = now(), closed_by = auth.uid(), result = res, closing_entry = e;
  return jsonb_build_object('resultat', res, 'ecriture', e);
end $$;

-- Affectation du résultat d'un exercice clôturé (date de la décision, dans une période ouverte).
create or replace function allocate_result(p_year integer, p_reserves bigint, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); y fiscal_years%rowtype; e uuid; rest bigint;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select * into y from fiscal_years where clinic_id = c and year = p_year for update;
  if not found or y.closed_at is null then raise exception 'Exercice % non clôturé', p_year; end if;
  if y.allocation_entry is not null then raise exception 'Résultat % déjà affecté', p_year; end if;
  if p_date <= make_date(p_year, 12, 31) then raise exception 'La décision d''affectation est postérieure à la clôture'; end if;
  if coalesce(p_reserves, 0) < 0 or (y.result <= 0 and coalesce(p_reserves, 0) > 0) or coalesce(p_reserves, 0) > greatest(y.result, 0) then
    raise exception 'Montant mis en réserve invalide';
  end if;
  e := new_entry(c, 'OD', p_date, 'Affectation du résultat de l''exercice ' || p_year, 'affectation', null);
  if y.result >= 0 then
    rest := y.result - coalesce(p_reserves, 0);
    perform add_line(e, c, '131', y.result, 0, 'Résultat ' || p_year, null, null);
    perform add_line(e, c, '1061', 0, coalesce(p_reserves, 0), 'Mise en réserve', null, null);
    perform add_line(e, c, '121', 0, rest, 'Report à nouveau', null, null);
  else
    perform add_line(e, c, '129', -y.result, 0, 'Report à nouveau débiteur', null, null);
    perform add_line(e, c, '139', 0, -y.result, 'Résultat ' || p_year, null, null);
  end if;
  update journal_entries set status = 'validee' where id = e;
  update fiscal_years set allocation_entry = e where clinic_id = c and year = p_year;
  return e;
end $$;

revoke all on function management_balance(date, date), treasury_flows(date, date), year_result(integer), close_fiscal_year(integer), allocate_result(integer, bigint, date), seed_chart_closing(uuid) from public, anon;
grant execute on function management_balance(date, date), treasury_flows(date, date), year_result(integer), close_fiscal_year(integer), allocate_result(integer, bigint, date) to authenticated;
grant execute on function seed_chart_closing(uuid) to service_role;
