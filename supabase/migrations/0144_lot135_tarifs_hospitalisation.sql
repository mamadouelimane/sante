-- Lot 135 : tarification des hospitalisations par catégorie de chambre.
--   - Catégories de chambre et de lit (ex. salle commune, chambre à deux lits, chambre individuelle) : de une à cinq,
--     librement nommées ; une catégorie « de référence » sert de base à la prise en charge des organismes.
--   - Prix de journée par catégorie, général ou propre à une unité (réanimation, maternité…), à prix fixe ou en lettre
--     clé ; à défaut le prix de journée de l'unité (comportement antérieur).
--   - Supplément de confort : au-delà du prix de la catégorie de référence, l'écart est facturé à part et reste à la
--     charge du patient, sauf si la convention de l'organisme le couvre.
--   - Lit accompagnant facturé à la journée ; forfait d'admission ; décompte par période de 24 h entamée (comme
--     auparavant), en nuitées ou en jours calendaires.
--   - Historique des lits du séjour : chaque journée est facturée au tarif du lit occupé ce jour-là (transferts compris).

create table if not exists room_categories (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 2 and 60),
  rank integer not null default 1 check (rank between 1 and 5),
  is_reference boolean not null default false,
  daily_price integer check (daily_price is null or daily_price >= 0),
  key_letter text,
  coefficient numeric(8,2) check (coefficient is null or coefficient > 0),
  companion_price integer not null default 0 check (companion_price >= 0),
  description text,
  active boolean not null default true,
  unique (clinic_id, name)
);
create unique index if not exists room_categories_reference on room_categories(clinic_id) where is_reference;
select apply_tenant_policies('room_categories', array['admin']::staff_role[]);
grant select, insert, update, delete on room_categories to authenticated;
grant all on room_categories to service_role;

create table if not exists ward_category_prices (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  ward_id uuid not null references wards(id) on delete cascade,
  category_id uuid not null references room_categories(id) on delete cascade,
  daily_price integer not null check (daily_price >= 0),
  primary key (ward_id, category_id)
);
select apply_tenant_policies('ward_category_prices', array['admin']::staff_role[]);
grant select, insert, update, delete on ward_category_prices to authenticated;
grant all on ward_category_prices to service_role;

alter table beds add column if not exists category_id uuid references room_categories(id) on delete set null;
alter table admissions add column if not exists companion boolean not null default false;
alter table admissions add column if not exists requested_category_id uuid references room_categories(id) on delete set null;
alter table tariff_settings add column if not exists stay_count text not null default 'h24' check (stay_count in ('h24', 'nuitees', 'jours'));
alter table tariff_settings add column if not exists admission_fee integer not null default 0 check (admission_fee >= 0);

-- Nouvelle nature de ligne : supplément de confort (non couvert par défaut).
alter table invoice_items drop constraint if exists invoice_items_kind_check;
alter table invoice_items add constraint invoice_items_kind_check check (kind in ('consultation', 'service', 'forfait', 'examen', 'autre', 'medicament', 'sejour', 'acte', 'supplement'));
alter table payer_rules drop constraint if exists payer_rules_kind_check;
alter table payer_rules add constraint payer_rules_kind_check check (kind in ('consultation', 'acte', 'examen', 'medicament', 'sejour', 'service', 'supplement'));

-- Historique des lits occupés pendant le séjour.
create table if not exists admission_beds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  admission_id uuid not null references admissions(id) on delete cascade,
  bed_id uuid references beds(id) on delete set null,
  ward_id uuid references wards(id) on delete set null,
  category_id uuid references room_categories(id) on delete set null,
  from_at timestamptz not null,
  to_at timestamptz
);
create index if not exists admission_beds_adm on admission_beds(admission_id, from_at);
alter table admission_beds enable row level security;
drop policy if exists admission_beds_select on admission_beds;
create policy admission_beds_select on admission_beds for select using (clinic_id = current_clinic_id());
grant select on admission_beds to authenticated;
grant all on admission_beds to service_role;

create or replace function admissions_bed_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into admission_beds(clinic_id, admission_id, bed_id, ward_id, category_id, from_at)
    select new.clinic_id, new.id, new.bed_id, new.ward_id, (select category_id from beds where id = new.bed_id), new.admitted_at;
  elsif new.bed_id is distinct from old.bed_id and new.status = 'en_cours' then
    update admission_beds set to_at = now() where admission_id = new.id and to_at is null;
    insert into admission_beds(clinic_id, admission_id, bed_id, ward_id, category_id, from_at)
    select new.clinic_id, new.id, new.bed_id, new.ward_id, (select category_id from beds where id = new.bed_id), now();
  elsif old.status = 'en_cours' and new.status <> 'en_cours' then
    update admission_beds set to_at = coalesce(new.discharged_at, now()) where admission_id = new.id and to_at is null;
  end if;
  return null;
end $$;
drop trigger if exists admissions_bed_history on admissions;
create trigger admissions_bed_history after insert or update of bed_id, status on admissions for each row execute function admissions_bed_history();

-- Reprise de l'existant : un segment par séjour sur le lit actuel.
insert into admission_beds(clinic_id, admission_id, bed_id, ward_id, category_id, from_at, to_at)
select a.clinic_id, a.id, a.bed_id, a.ward_id, b.category_id, a.admitted_at, a.discharged_at
from admissions a left join beds b on b.id = a.bed_id
where not exists (select 1 from admission_beds x where x.admission_id = a.id);

-- La catégorie d'un lit suit en cours de séjour si elle change avant le premier transfert (paramétrage tardif).
create or replace function beds_category_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.category_id is distinct from old.category_id then
    update admission_beds set category_id = new.category_id where bed_id = new.id and to_at is null;
  end if;
  return null;
end $$;
drop trigger if exists beds_category_sync on beds;
create trigger beds_category_sync after update of category_id on beds for each row execute function beds_category_sync();

-- Prix de journée d'une unité pour une catégorie : prix propre à l'unité, sinon prix de la catégorie, sinon prix de l'unité.
create or replace function stay_day_price(p_ward uuid, p_category uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select daily_price from ward_category_prices where ward_id = p_ward and category_id = p_category),
    (select case when c.key_letter is not null and c.coefficient is not null and l.value > 0 then round(c.coefficient * l.value)::integer else c.daily_price end
       from room_categories c left join tariff_key_letters l on l.clinic_id = c.clinic_id and l.letter = c.key_letter where c.id = p_category),
    (select daily_rate from wards where id = p_ward), 0)
$$;

-- Lignes de séjour à facturer (jusqu'à la sortie, ou jusqu'à aujourd'hui pour une facture intermédiaire).
-- ref : identifiant stable par nature de ligne, pour ne facturer que les journées non encore facturées.
create or replace function stay_charges(p_admission uuid)
returns table(ref uuid, kind text, label text, days integer, unit_price integer)
language plpgsql stable security definer set search_path = public as $$
declare a admissions%rowtype; mode text; fee integer; refcat uuid; payer boolean; d0 date; d1 date;
begin
  select * into a from admissions where id = p_admission and clinic_id = current_clinic_id();
  if not found then return; end if;
  select coalesce(t.stay_count, 'h24'), coalesce(t.admission_fee, 0) into mode, fee from clinics c left join tariff_settings t on t.clinic_id = c.id where c.id = a.clinic_id;
  select id into refcat from room_categories where clinic_id = a.clinic_id and is_reference and active;
  payer := exists (select 1 from patients p where p.id = a.patient_id and p.payer_id is not null and p.coverage_rate > 0);
  d0 := (a.admitted_at at time zone 'Africa/Dakar')::date;
  d1 := (coalesce(a.discharged_at, now()) at time zone 'Africa/Dakar')::date;
  return query
  with days as (
    -- instant de référence de chaque journée facturée : fin de période de 24 h, ou fin de journée calendaire
    select case when mode = 'h24' then least(a.admitted_at + (g * interval '1 day'), coalesce(a.discharged_at, now()))
                else least(((d0 + g + 1)::timestamp at time zone 'Africa/Dakar') - interval '1 second', coalesce(a.discharged_at, now())) end as t
    from generate_series(case when mode = 'h24' then 1 else 0 end,
           case when mode = 'h24' then greatest(1, ceil(extract(epoch from coalesce(a.discharged_at, now()) - a.admitted_at) / 86400)::int)
                when mode = 'jours' then d1 - d0
                else greatest(d1 - d0 - 1, 0) end) g),
  occ as (
    select d.t, s.ward_id, s.category_id from days d
    cross join lateral (select x.* from admission_beds x where x.admission_id = a.id and x.from_at <= d.t
                        order by x.from_at desc limit 1) s),
  grp as (
    select o.ward_id, o.category_id, count(*)::int as n, stay_day_price(o.ward_id, o.category_id) as price,
           case when payer and refcat is not null and o.category_id is not null and o.category_id <> refcat then stay_day_price(o.ward_id, refcat) end as ref_price
    from occ o group by o.ward_id, o.category_id)
  select md5(a.id::text || ':jour:' || coalesce(g.ward_id::text, '') || ':' || coalesce(g.category_id::text, ''))::uuid, 'sejour',
         'Journées d''hospitalisation — ' || coalesce(w.name, 'unité') || coalesce(' — ' || c.name, ''), g.n, least(g.price, coalesce(g.ref_price, g.price))
  from grp g left join wards w on w.id = g.ward_id left join room_categories c on c.id = g.category_id
  union all
  select md5(a.id::text || ':supp:' || coalesce(g.ward_id::text, '') || ':' || coalesce(g.category_id::text, ''))::uuid, 'supplement',
         'Supplément ' || c.name || ' (au-delà de la catégorie de référence)', g.n, g.price - g.ref_price
  from grp g join room_categories c on c.id = g.category_id where g.ref_price is not null and g.price > g.ref_price
  union all
  select md5(a.id::text || ':acc:' || coalesce(g.category_id::text, ''))::uuid, 'supplement', 'Lit accompagnant' || coalesce(' — ' || c.name, ''), g.n, c.companion_price
  from grp g join room_categories c on c.id = g.category_id where a.companion and c.companion_price > 0
  union all
  select md5(a.id::text || ':admission')::uuid, 'forfait', 'Forfait d''admission', 1, fee where fee > 0;
end $$;

-- Prise en charge : les suppléments ne sont couverts que si la convention les inclut expressément.
create or replace function recompute_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sub integer; v_paid integer; v_inv invoices%rowtype; v_total integer; v_payer integer; v_patient integer;
        y payers%rowtype; v_cov numeric; v_used integer; v_capped integer := 0; v_max integer; v_sup integer;
begin
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then return; end if;
  select coalesce(sum(quantity * unit_price),0), coalesce(sum(quantity * unit_price) filter (where kind = 'supplement'), 0) into v_sub, v_sup from invoice_items where invoice_id = p_invoice;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = p_invoice;
  v_total := greatest(v_sub - v_inv.discount, 0);
  if v_inv.payer_id is null then
    v_payer := 0;
  else
    select * into y from payers where id = v_inv.payer_id;
    if (v_inv.free_care_scheme_id is null or coalesce((select use_convention from free_care_schemes where id = v_inv.free_care_scheme_id), false))
       and v_sub > 0 and exists (select 1 from payer_rules where payer_id = v_inv.payer_id) then
      select sum(it.quantity * it.unit_price * case when r.kind is null then (case when it.kind = 'supplement' then 0 else v_inv.coverage_rate end)
                                                   when r.covered then coalesce(r.rate, v_inv.coverage_rate) else 0 end / 100.0)
        into v_cov
      from invoice_items it left join payer_rules r on r.payer_id = v_inv.payer_id and r.kind = it.kind
      where it.invoice_id = p_invoice;
      v_payer := round(coalesce(v_cov, 0) * v_total / v_sub)::integer;
    elsif v_sub > 0 then
      v_payer := round(v_total * (v_sub - v_sup)::numeric / v_sub * v_inv.coverage_rate / 100.0)::integer;
    else
      v_payer := 0;
    end if;
    if v_inv.free_care_scheme_id is null then
      if y.annual_ceiling is not null then
        select coalesce(sum(payer_amount), 0) into v_used from invoices
         where patient_id = v_inv.patient_id and payer_id = v_inv.payer_id and id <> p_invoice and status <> 'annulee'
           and free_care_scheme_id is null and extract(year from issued_at) = extract(year from v_inv.issued_at);
        if v_payer > greatest(y.annual_ceiling - v_used, 0) then
          v_capped := v_payer - greatest(y.annual_ceiling - v_used, 0);
          v_payer := greatest(y.annual_ceiling - v_used, 0);
        end if;
      end if;
      if v_inv.voucher_id is not null then
        select max_amount into v_max from care_vouchers where id = v_inv.voucher_id;
        if v_max is not null and v_payer > v_max then v_capped := v_capped + (v_payer - v_max); v_payer := v_max; end if;
      end if;
    end if;
  end if;
  v_patient := v_total - v_payer;
  update invoices set
    subtotal = v_sub, total = v_total, payer_amount = v_payer, patient_amount = v_patient, paid = v_paid, ceiling_capped = v_capped,
    status = case
      when v_inv.status = 'annulee' then 'annulee'
      when v_paid >= v_patient and exists (select 1 from invoice_items where invoice_id = p_invoice) then 'payee'
      when v_paid > 0 then 'partielle'
      else 'impayee' end,
    updated_at = now()
  where id = p_invoice;
end $$;

revoke all on function stay_day_price(uuid, uuid), stay_charges(uuid) from public, anon;
grant execute on function stay_day_price(uuid, uuid), stay_charges(uuid) to authenticated;
