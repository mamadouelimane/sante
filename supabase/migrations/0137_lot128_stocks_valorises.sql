-- Lot 128 : stocks valorisés en comptabilité (SYSCOHADA, inventaire intermittent).
--   Les achats restent en charges (60x) ; à chaque clôture, le stock réel valorisé est porté au bilan :
--     médicaments 311 (lots de la pharmacie au coût d'achat du lot), consommables médicaux 321 et autres fournitures 335
--     (magasin central au coût moyen pondéré), pièces de rechange 338 (maintenance).
--   Variation de stock : D 3x / C 603x si le stock augmente, l'inverse s'il baisse (6031 médicaments, 6032 autres).
--   Dépréciation des produits périmés encore en stock (100 %) : D 6593 / C 391, ou reprise D 391 / C 7593.
--   Écarts d'inventaire et pertes valorisés sur la période (ajustements, périmés, pertes du magasin).

create or replace function seed_chart_stocks(p_clinic uuid) returns void
language sql security definer set search_path = public as $$
  insert into accounts(clinic_id, number, label) select p_clinic, n, l from (values
    ('311', 'Stocks de médicaments'), ('321', 'Stocks de consommables médicaux'), ('335', 'Stocks de fournitures'),
    ('338', 'Stocks de pièces de rechange'), ('391', 'Dépréciations des stocks'), ('6031', 'Variation des stocks de médicaments'),
    ('6032', 'Variation des stocks de consommables et fournitures'), ('6593', 'Dotations aux dépréciations des stocks'),
    ('7593', 'Reprises de dépréciations des stocks')
  ) v(n, l) on conflict do nothing
$$;
select seed_chart_stocks(id) from clinics;

-- Valeur du stock à ce jour, par compte.
create or replace function stock_valuation()
returns table(account text, label text, lines bigint, quantity numeric, value bigint, expired_value bigint)
language sql stable security definer set search_path = public as $$
  with c as (select current_clinic_id() as id where has_role('admin', 'comptable', 'direction', 'pharmacie', 'achats')),
  v as (
    select '311' as account, 'Médicaments (pharmacie)' as label, 1 as n, l.quantity::numeric as q, (l.quantity * coalesce(l.unit_cost, 0))::bigint as val,
           case when l.expiry is not null and l.expiry < current_date then (l.quantity * coalesce(l.unit_cost, 0))::bigint else 0 end as exp
    from stock_lots l, c where l.clinic_id = c.id and l.quantity > 0
    union all
    select case when a.category = 'consommable_medical' then '321' else '335' end,
           case when a.category = 'consommable_medical' then 'Consommables médicaux (magasin)' else 'Fournitures et autres articles (magasin)' end,
           1, s.quantity, round(s.quantity * a.unit_cost)::bigint, 0
    from store_stock s join articles a on a.id = s.article_id, c where s.clinic_id = c.id and s.quantity > 0
    union all
    select '338', 'Pièces de rechange (maintenance)', 1, p.quantity::numeric, (p.quantity * coalesce(p.unit_cost, 0))::bigint, 0
    from spare_parts p, c where p.clinic_id = c.id and p.quantity > 0)
  select account, min(label), sum(n)::bigint, sum(q), sum(val)::bigint, sum(exp)::bigint from v group by account order by account
$$;

create or replace function book_balance(p_clinic uuid, p_account text, p_date date) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(el.debit - el.credit), 0)::bigint from entry_lines el join journal_entries j on j.id = el.entry_id
  where el.clinic_id = p_clinic and el.account = p_account and j.status = 'validee' and j.entry_date <= p_date
$$;

-- Porte le stock valorisé du jour au bilan (une écriture « stock » datée du jour).
create or replace function post_stock_variation() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v record; e uuid; d bigint; exp bigint := 0; dep bigint; out jsonb := '{}';
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  if period_closed(c, current_date) then raise exception 'Période close'; end if;
  perform seed_chart_stocks(c);
  for v in select * from stock_valuation() union all
           select a, '', 0, 0, 0, 0 from unnest(array['311', '321', '335', '338']) a where a not in (select account from stock_valuation()) loop
    d := v.value - book_balance(c, v.account, current_date);
    exp := exp + v.expired_value;
    if d <> 0 then
      if e is null then e := new_entry(c, 'OD', current_date, 'Inventaire valorisé au ' || to_char(current_date, 'DD/MM/YYYY'), 'stock', null); end if;
      if d > 0 then
        perform add_line(e, c, v.account, d, 0, 'Stock final ' || v.account, null, null);
        perform add_line(e, c, case when v.account = '311' then '6031' else '6032' end, 0, d, 'Variation de stock ' || v.account, null, null);
      else
        perform add_line(e, c, case when v.account = '311' then '6031' else '6032' end, -d, 0, 'Variation de stock ' || v.account, null, null);
        perform add_line(e, c, v.account, 0, -d, 'Stock final ' || v.account, null, null);
      end if;
      out := out || jsonb_build_object(v.account, d);
    end if;
  end loop;
  dep := exp + book_balance(c, '391', current_date);   -- 391 est créditeur : solde négatif
  if dep <> 0 then
    if e is null then e := new_entry(c, 'OD', current_date, 'Inventaire valorisé au ' || to_char(current_date, 'DD/MM/YYYY'), 'stock', null); end if;
    if dep > 0 then
      perform add_line(e, c, '6593', dep, 0, 'Dépréciation des produits périmés', null, null);
      perform add_line(e, c, '391', 0, dep, 'Produits périmés en stock', null, null);
    else
      perform add_line(e, c, '391', -dep, 0, 'Produits périmés sortis du stock', null, null);
      perform add_line(e, c, '7593', 0, -dep, 'Reprise de dépréciation des stocks', null, null);
    end if;
    out := out || jsonb_build_object('391', dep);
  end if;
  if e is not null then update journal_entries set status = 'validee' where id = e; end if;
  return jsonb_build_object('ecriture', e, 'variations', out);
end $$;

-- Écarts d'inventaire et pertes valorisés sur une période.
create or replace function stock_losses(p_from date, p_to date)
returns table(source text, kind text, moves bigint, value bigint)
language sql stable security definer set search_path = public as $$
  select 'Pharmacie', m.kind, count(*), coalesce(sum(m.quantity * coalesce(l.unit_cost, 0)), 0)::bigint
  from stock_moves m left join stock_lots l on l.id = m.lot_id
  where m.clinic_id = current_clinic_id() and m.kind in ('ajustement', 'perime') and m.at::date between p_from and p_to
    and has_role('admin', 'comptable', 'direction', 'pharmacie')
  group by m.kind
  union all
  select 'Magasin', m.kind, count(*), coalesce(sum(m.quantity * m.unit_cost), 0)::bigint
  from store_moves m
  where m.clinic_id = current_clinic_id() and m.kind in ('ajustement', 'perte') and m.at::date between p_from and p_to
    and has_role('admin', 'comptable', 'direction', 'achats')
  group by m.kind
$$;

revoke all on function stock_valuation(), book_balance(uuid, text, date), post_stock_variation(), stock_losses(date, date), seed_chart_stocks(uuid) from public, anon;
grant execute on function stock_valuation(), post_stock_variation(), stock_losses(date, date) to authenticated;
grant execute on function seed_chart_stocks(uuid), book_balance(uuid, text, date) to service_role;
