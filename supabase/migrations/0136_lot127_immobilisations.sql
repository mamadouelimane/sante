-- Lot 127 : immobilisations et amortissements (SYSCOHADA révisé, amortissement linéaire au prorata temporis).
--   - Registre des immobilisations, alimenté à la main ou depuis la maintenance (équipements avec prix d'achat).
--   - Intégration au bilan des biens non encore comptabilisés : D 2x (coût) / C 28x (amortissements antérieurs) /
--     C 102 (dotation), avec les amortissements déjà pratiqués avant la mise en service du logiciel.
--   - Dotations mensuelles : une écriture par mois (D 681 par service / C 28x), calculée au jour près, sans doublon.
--   - Sortie d'actif (cession ou mise au rebut) : complément d'amortissement, D 28x / D 81 / C 2x, prix de cession 82.
--   - Subvention d'équipement (bailleur, État) : reprise au rythme de l'amortissement (D 1418 / C 865).

create or replace function seed_chart_assets(p_clinic uuid) returns void
language sql security definer set search_path = public as $$
  insert into accounts(clinic_id, number, label) select p_clinic, n, l from (values
    ('102', 'Capital par dotation'), ('1418', 'Subventions d''équipement inscrites au résultat'), ('2341', 'Installations techniques'),
    ('2813', 'Amortissements des logiciels'), ('2831', 'Amortissements des bâtiments'), ('2834', 'Amortissements des installations techniques'),
    ('2844', 'Amortissements du mobilier et du matériel informatique'), ('2845', 'Amortissements du matériel de transport'),
    ('414', 'Créances sur cessions d''immobilisations'), ('81', 'Valeurs comptables des cessions d''immobilisations'),
    ('82', 'Produits des cessions d''immobilisations'), ('865', 'Reprises de subventions d''investissement')
  ) v(n, l) on conflict do nothing
$$;
select seed_chart_assets(id) from clinics;

create table if not exists fixed_assets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) default current_clinic_id(),
  number text,
  equipment_id uuid unique references equipment(id) on delete set null,
  label text not null check (length(trim(label)) >= 2),
  account text not null,
  dep_account text not null,
  department_id uuid references departments(id) on delete set null,
  acquired_on date not null,
  in_service_on date not null,
  cost bigint not null check (cost > 0),
  residual bigint not null default 0 check (residual >= 0),
  lifetime_months integer not null check (lifetime_months between 12 and 600),
  opening_depreciation bigint not null default 0 check (opening_depreciation >= 0),
  opening_date date,
  subsidy bigint not null default 0 check (subsidy >= 0),
  integration_entry uuid references journal_entries(id),
  acquisition_booked boolean not null default false,
  status text not null default 'en_service' check (status in ('en_service', 'cede', 'rebut')),
  disposed_on date,
  disposal_price bigint,
  disposal_entry uuid references journal_entries(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (residual < cost), check (opening_depreciation <= cost - residual), check (subsidy <= cost), check (in_service_on >= acquired_on)
);
select apply_tenant_policies('fixed_assets', array['admin', 'comptable']::staff_role[]);
grant select, insert, update on fixed_assets to authenticated;
grant all on fixed_assets to service_role;
drop trigger if exists fixed_assets_audit on fixed_assets;
create trigger fixed_assets_audit after insert or update or delete on fixed_assets for each row execute function trg_audit();

create or replace function fixed_assets_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.number is null then new.number := 'IMM-' || lpad(next_counter(new.clinic_id, 'immobilisation')::text, 5, '0'); end if;
    if new.opening_depreciation > 0 and new.opening_date is null then raise exception 'Date des amortissements antérieurs obligatoire'; end if;
  elsif old.integration_entry is not null and (new.cost, new.residual, new.lifetime_months, new.in_service_on, new.account, new.dep_account, new.opening_depreciation)
        is distinct from (old.cost, old.residual, old.lifetime_months, old.in_service_on, old.account, old.dep_account, old.opening_depreciation) then
    raise exception 'Immobilisation déjà comptabilisée : coût, durée et comptes ne peuvent plus changer';
  end if;
  return new;
end $$;
drop trigger if exists fixed_assets_before on fixed_assets;
create trigger fixed_assets_before before insert or update on fixed_assets for each row execute function fixed_assets_before();

alter table fixed_assets add column if not exists acquisition_booked boolean not null default false;

create table if not exists depreciation_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  asset_id uuid not null references fixed_assets(id),
  month date not null check (extract(day from month) = 1),
  amount bigint not null check (amount > 0),
  subsidy_release bigint not null default 0,
  entry_id uuid not null references journal_entries(id),
  unique (asset_id, month)
);
select apply_tenant_policies('depreciation_lines', array['admin', 'comptable']::staff_role[]);
grant select on depreciation_lines to authenticated;
grant all on depreciation_lines to service_role;

-- Comptes par catégorie d'équipement de la maintenance.
create or replace function asset_accounts(p_category text) returns text[]
language sql immutable as $$
  select case p_category
    when 'batiment' then array['231', '2831'] when 'informatique' then array['2442', '2844'] when 'vehicule' then array['245', '2845']
    when 'energie' then array['2341', '2834'] when 'autre' then array['2441', '2844'] else array['2411', '2841'] end
$$;

-- Amortissement cumulé théorique d'un bien à une date (linéaire, au jour près, plafonné à la base amortissable).
create or replace function asset_cumulative(a fixed_assets, p_date date) returns bigint
language sql immutable as $$
  select case when p_date < a.in_service_on then 0
    else least(a.cost - a.residual, round((a.cost - a.residual) * ((p_date - a.in_service_on + 1)::numeric / (a.lifetime_months / 12.0 * 365.25))))::bigint end
$$;

create or replace function asset_booked(p_asset uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce((select opening_depreciation from fixed_assets where id = p_asset), 0) + coalesce((select sum(amount) from depreciation_lines where asset_id = p_asset), 0)
$$;

-- Intégration au bilan d'un bien acquis avant le logiciel (ou hors circuit des dépenses).
create or replace function asset_integrate(p_asset uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare a fixed_assets%rowtype; e uuid;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select * into a from fixed_assets where id = p_asset and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Immobilisation introuvable'; end if;
  if a.integration_entry is not null or a.acquisition_booked then raise exception 'Déjà au bilan'; end if;
  perform seed_chart_assets(a.clinic_id);
  e := new_entry(a.clinic_id, 'OD', coalesce(a.opening_date, a.in_service_on), 'Intégration au bilan : ' || a.number || ' — ' || a.label, 'amortissement', a.id);
  perform add_line(e, a.clinic_id, a.account, a.cost, 0, a.label, a.department_id, null);
  perform add_line(e, a.clinic_id, a.dep_account, 0, a.opening_depreciation, 'Amortissements antérieurs', null, null);
  perform add_line(e, a.clinic_id, case when a.subsidy > 0 then '141' else '102' end, 0, a.cost - a.opening_depreciation, case when a.subsidy > 0 then 'Subvention d''équipement' else 'Dotation' end, null, null);
  update journal_entries set status = 'validee' where id = e;
  update fixed_assets set integration_entry = e where id = a.id;
  return e;
end $$;

-- Dotations d'un mois : une écriture, une ligne de dotation par bien (rattachée à son service).
create or replace function post_depreciation(p_month date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m date := date_trunc('month', p_month)::date; eom date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  a fixed_assets%rowtype; amt bigint; rel bigint; e uuid; n int := 0; tot bigint := 0;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  if period_closed(c, eom) then raise exception 'Période close'; end if;
  if eom > (date_trunc('month', current_date) + interval '1 month - 1 day')::date then raise exception 'Mois futur'; end if;
  perform seed_chart_assets(c);
  for a in select f.* from fixed_assets f where f.clinic_id = c and f.status = 'en_service' and f.in_service_on <= eom
             and (f.integration_entry is not null or f.acquisition_booked)
             and not exists (select 1 from depreciation_lines d where d.asset_id = f.id and d.month = m) order by f.number loop
    amt := asset_cumulative(a, eom) - asset_booked(a.id);
    if amt <= 0 then continue; end if;
    rel := case when a.subsidy > 0 then round(amt::numeric * a.subsidy / (a.cost - a.residual))::bigint else 0 end;
    if e is null then e := new_entry(c, 'OD', eom, 'Dotations aux amortissements — ' || to_char(m, 'MM/YYYY'), 'amortissement', null); end if;
    perform add_line(e, c, '681', amt, 0, a.number || ' ' || a.label, a.department_id, null);
    perform add_line(e, c, a.dep_account, 0, amt, a.number || ' ' || a.label, null, null);
    if rel > 0 then
      perform add_line(e, c, '1418', rel, 0, 'Reprise de subvention ' || a.number, null, null);
      perform add_line(e, c, '865', 0, rel, 'Reprise de subvention ' || a.number, null, null);
    end if;
    insert into depreciation_lines(clinic_id, asset_id, month, amount, subsidy_release, entry_id) values (c, a.id, m, amt, rel, e);
    n := n + 1; tot := tot + amt;
  end loop;
  if e is not null then update journal_entries set status = 'validee' where id = e; end if;
  return jsonb_build_object('biens', n, 'montant', tot, 'ecriture', e);
end $$;

-- Sortie d'actif : complément d'amortissement jusqu'à la date, puis constatation de la sortie.
create or replace function asset_dispose(p_asset uuid, p_date date, p_price bigint, p_kind text, p_treasury text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare a fixed_assets%rowtype; c uuid := current_clinic_id(); comp bigint; cum bigint; e uuid; m date := date_trunc('month', p_date)::date;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  if p_kind not in ('cede', 'rebut') then raise exception 'Type de sortie invalide'; end if;
  select * into a from fixed_assets where id = p_asset and clinic_id = c for update;
  if not found or a.status <> 'en_service' then raise exception 'Immobilisation introuvable ou déjà sortie'; end if;
  if a.integration_entry is null and not a.acquisition_booked then raise exception 'Bien hors bilan : intégrez-le au bilan avant de le sortir'; end if;
  if p_date < a.in_service_on then raise exception 'Date de sortie antérieure à la mise en service'; end if;
  if period_closed(c, p_date) then raise exception 'Période close'; end if;
  perform seed_chart_assets(c);
  comp := asset_cumulative(a, p_date) - asset_booked(a.id);
  e := new_entry(c, 'OD', p_date, case p_kind when 'cede' then 'Cession : ' else 'Mise au rebut : ' end || a.number || ' — ' || a.label, 'cession', a.id);
  if comp > 0 and not exists (select 1 from depreciation_lines where asset_id = a.id and month = m) then
    perform add_line(e, c, '681', comp, 0, 'Complément d''amortissement ' || a.number, a.department_id, null);
    perform add_line(e, c, a.dep_account, 0, comp, 'Complément d''amortissement ' || a.number, null, null);
    insert into depreciation_lines(clinic_id, asset_id, month, amount, entry_id) values (c, a.id, m, comp, e);
  end if;
  cum := asset_booked(a.id);
  perform add_line(e, c, a.dep_account, cum, 0, 'Sortie ' || a.number, null, null);
  perform add_line(e, c, '81', a.cost - cum, 0, 'Valeur nette comptable ' || a.number, a.department_id, null);
  perform add_line(e, c, a.account, 0, a.cost, 'Sortie ' || a.number, null, null);
  if coalesce(p_price, 0) > 0 then
    perform add_line(e, c, coalesce(nullif(p_treasury, ''), '414'), p_price, 0, 'Prix de cession ' || a.number, null, null);
    perform add_line(e, c, '82', 0, p_price, 'Prix de cession ' || a.number, null, null);
  end if;
  update journal_entries set status = 'validee' where id = e;
  update fixed_assets set status = p_kind, disposed_on = p_date, disposal_price = coalesce(p_price, 0), disposal_entry = e where id = a.id;
  if a.equipment_id is not null then update equipment set status = 'reforme', status_since = now(), retired_reason = coalesce(retired_reason, 'Sortie de l''actif') where id = a.equipment_id and status <> 'reforme'; end if;
  return e;
end $$;

-- Reprise des équipements de la maintenance ayant un prix d'achat.
create or replace function import_equipment_assets() returns integer
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); n int;
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à la comptabilité'; end if;
  insert into fixed_assets(clinic_id, equipment_id, label, account, dep_account, department_id, acquired_on, in_service_on, cost, lifetime_months, created_by)
  select c, q.id, q.name || coalesce(' ' || q.brand, '') || coalesce(' ' || q.model, '') || coalesce(' (' || q.inventory_number || ')', ''),
         (asset_accounts(q.category))[1], (asset_accounts(q.category))[2], q.department_id,
         coalesce(q.acquired_on, q.created_at::date), coalesce(q.acquired_on, q.created_at::date), q.purchase_price,
         12 * coalesce(q.lifetime_years, case q.category when 'batiment' then 25 when 'informatique' then 3 when 'vehicule' then 5 else 5 end), auth.uid()
  from equipment q
  where q.clinic_id = c and q.purchase_price > 0 and q.status <> 'reforme'
    and not exists (select 1 from fixed_assets f where f.equipment_id = q.id);
  get diagnostics n = row_count;
  -- biens en service avant l'exercice : amortissements antérieurs arrêtés au dernier jour de l'exercice précédent
  update fixed_assets f set opening_date = (date_trunc('year', current_date) - interval '1 day')::date,
         opening_depreciation = asset_cumulative(f, (date_trunc('year', current_date) - interval '1 day')::date)
  where f.clinic_id = c and f.equipment_id is not null and f.integration_entry is null and f.opening_depreciation = 0
    and f.in_service_on < date_trunc('year', current_date)::date and not exists (select 1 from depreciation_lines d where d.asset_id = f.id);
  return n;
end $$;

create or replace function assets_summary(p_date date default current_date)
returns table(id uuid, number text, label text, account text, cost bigint, cumul bigint, vnc bigint, theorique bigint, status text, integrated boolean, in_service_on date, lifetime_months int, department_id uuid)
language sql stable security definer set search_path = public as $$
  select f.id, f.number, f.label, f.account, f.cost, asset_booked(f.id), f.cost - asset_booked(f.id),
         case when f.status = 'en_service' and (f.integration_entry is not null or f.acquisition_booked) then asset_cumulative(f, p_date) else asset_booked(f.id) end, f.status, f.integration_entry is not null or f.acquisition_booked, f.in_service_on, f.lifetime_months, f.department_id
  from fixed_assets f where f.clinic_id = current_clinic_id() and has_role('admin', 'comptable', 'direction')
  order by f.status, f.account, f.number
$$;

revoke all on function asset_integrate(uuid), post_depreciation(date), asset_dispose(uuid, date, bigint, text, text), import_equipment_assets(), assets_summary(date), asset_booked(uuid), seed_chart_assets(uuid) from public, anon;
grant execute on function asset_integrate(uuid), post_depreciation(date), asset_dispose(uuid, date, bigint, text, text), import_equipment_assets(), assets_summary(date), asset_booked(uuid) to authenticated;
grant execute on function seed_chart_assets(uuid) to service_role;
