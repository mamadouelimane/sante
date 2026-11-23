-- Lot 67 : prévisions.
--  1. Affluence : consultations et passages aux urgences attendus les 7 prochains jours (moyenne du même jour
--     de la semaine sur 8 semaines, corrigée de la tendance), et profil horaire des urgences.
--  2. Ruptures de stock : consommation moyenne, jours de couverture, date de rupture, quantité à commander,
--     quantités qui périmeront avant d'être consommées.
--  3. Signaux épidémiques : cas de la semaine par groupe de maladies comparés au seuil (moyenne + 2 écarts-types
--     des 8 semaines précédentes).
-- Tout est calculé à partir des données de l'établissement, sans service extérieur.

create table if not exists forecast_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  lead_days integer not null default 15 check (lead_days between 1 and 120),      -- délai de livraison
  safety_days integer not null default 15 check (safety_days between 0 and 120),  -- stock de sécurité
  cover_days integer not null default 90 check (cover_days between 15 and 365),   -- durée couverte par une commande
  updated_at timestamptz not null default now()
);
alter table forecast_settings enable row level security;
drop policy if exists forecast_settings_select on forecast_settings;
create policy forecast_settings_select on forecast_settings for select using (clinic_id = current_clinic_id());
revoke all on forecast_settings from anon;
grant select on forecast_settings to authenticated;
grant all on forecast_settings to service_role;

create or replace function forecast_guard() returns void language plpgsql stable as $$
begin
  if not has_role('admin', 'direction', 'medecin', 'infirmier', 'pharmacie', 'achats', 'qualite') then raise exception 'Accès réservé'; end if;
end $$;

create or replace function set_forecast_settings(p_lead integer, p_safety integer, p_cover integer) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'pharmacie', 'achats') then raise exception 'Réservé à la pharmacie et aux achats'; end if;
  insert into forecast_settings(clinic_id, lead_days, safety_days, cover_days) values (current_clinic_id(), p_lead, p_safety, p_cover)
  on conflict (clinic_id) do update set lead_days = excluded.lead_days, safety_days = excluded.safety_days, cover_days = excluded.cover_days, updated_at = now();
end $$;

-- ---------------------------------------------------------------- affluence
create or replace function forecast_attendance(p_days integer default 7)
returns table(day date, weekday integer, consultations numeric, urgences numeric, consultations_hist numeric, urgences_hist numeric, trend numeric)
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); t_opd numeric; t_er numeric;
begin
  perform forecast_guard();
  -- tendance : 4 dernières semaines / 4 précédentes, bornée entre 0,7 et 1,3
  select greatest(0.7, least(1.3, (count(*) filter (where visit_date >= current_date - 28) + 1)::numeric / (count(*) filter (where visit_date < current_date - 28) + 1)))
    into t_opd from opd_visits where clinic_id = c and visit_date >= current_date - 56 and visit_date < current_date and status <> 'annulee';
  select greatest(0.7, least(1.3, (count(*) filter (where arrived_at::date >= current_date - 28) + 1)::numeric / (count(*) filter (where arrived_at::date < current_date - 28) + 1)))
    into t_er from er_visits where clinic_id = c and arrived_at::date >= current_date - 56 and arrived_at::date < current_date;
  return query
  with days as (select (current_date + g)::date d from generate_series(1, greatest(1, least(p_days, 28))) g),
  opd as (select extract(isodow from visit_date)::int dow, count(*)::numeric / 8 avg from opd_visits
          where clinic_id = c and visit_date >= current_date - 56 and visit_date < current_date and status <> 'annulee' group by 1),
  er as (select extract(isodow from arrived_at)::int dow, count(*)::numeric / 8 avg from er_visits
         where clinic_id = c and arrived_at::date >= current_date - 56 and arrived_at::date < current_date group by 1)
  select d.d, extract(isodow from d.d)::int, round(coalesce(o.avg, 0) * t_opd, 1), round(coalesce(e.avg, 0) * t_er, 1),
         round(coalesce(o.avg, 0), 1), round(coalesce(e.avg, 0), 1), round(t_opd, 2)
    from days d left join opd o on o.dow = extract(isodow from d.d) left join er e on e.dow = extract(isodow from d.d)
   order by d.d;
end $$;

-- arrivées aux urgences par heure (moyenne quotidienne sur 8 semaines) pour caler les effectifs
create or replace function forecast_er_hours() returns table(hour integer, arrivals numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform forecast_guard();
  return query
  select h, round(coalesce((select count(*) from er_visits v where v.clinic_id = current_clinic_id() and v.arrived_at >= current_date - 56 and v.arrived_at < current_date
                                  and extract(hour from v.arrived_at)::int = h), 0)::numeric / 56, 2)
    from generate_series(0, 23) h order by h;
end $$;

-- ---------------------------------------------------------------- stocks
-- quantité qui périmera avant d'être consommée : les lots sont consommés dans l'ordre des péremptions ;
-- un lot périmé n'est pas consommé, la consommation passe au lot suivant
create or replace function stock_expiry_loss(p_drug uuid, p_daily numeric) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare l record; used numeric := 0; take numeric; loss numeric := 0;
begin
  for l in select quantity, expiry from stock_lots where drug_id = p_drug and clinic_id = current_clinic_id() and quantity > 0 and expiry >= current_date order by expiry loop
    take := least(l.quantity, greatest(0, coalesce(p_daily, 0) * (l.expiry - current_date) - used));
    used := used + take;
    loss := loss + (l.quantity - take);
  end loop;
  return loss;
end $$;

create or replace function forecast_stock()
returns table(drug_id uuid, dci text, strength text, stock numeric, daily numeric, days_left numeric, rupture_on date, order_qty numeric, expiring_loss numeric, level text)
language plpgsql stable security definer set search_path = public as $$
declare s forecast_settings;
begin
  perform forecast_guard();
  select * into s from forecast_settings where clinic_id = current_clinic_id();
  if s.clinic_id is null then s.lead_days := 15; s.safety_days := 15; s.cover_days := 90; end if;
  return query
  with st as (select l.drug_id, sum(l.quantity) q from stock_lots l where l.clinic_id = current_clinic_id() and l.quantity > 0 and (l.expiry is null or l.expiry >= current_date) group by l.drug_id),
  cons as (select m.drug_id, -sum(m.quantity)::numeric / 60 d from stock_moves m
           where m.clinic_id = current_clinic_id() and m.kind in ('dispensation', 'vente', 'preparation') and m.at >= current_date - 60 and m.at < current_date group by m.drug_id),
  loss as (select c3.drug_id, stock_expiry_loss(c3.drug_id, c3.d) q from (select d2.id drug_id, coalesce(cn.d, 0) d from drugs d2 left join cons cn on cn.drug_id = d2.id where d2.clinic_id = current_clinic_id() and d2.active) c3),
  base as (select d.id, d.dci, d.strength, coalesce(st.q, 0)::numeric q, coalesce(c.d, 0) dly, coalesce(ls.q, 0)::numeric lq
           from drugs d left join st on st.drug_id = d.id left join cons c on c.drug_id = d.id left join loss ls on ls.drug_id = d.id
           where d.clinic_id = current_clinic_id() and d.active and (st.q is not null or c.d is not null))
  select b.id, b.dci, b.strength, b.q, round(b.dly, 2),
         case when b.dly > 0 then round(b.q / b.dly, 1) end,
         case when b.dly > 0 then (current_date + floor(b.q / b.dly)::int) end,
         case when b.dly > 0 then greatest(0, ceil(b.dly * (s.cover_days + s.lead_days) - b.q)) else 0 end,
         round(b.lq, 0),
         case when b.dly > 0 and b.q = 0 then 'rupture'
              when b.dly > 0 and b.q / b.dly < s.lead_days then 'critique'
              when b.dly > 0 and b.q / b.dly < s.lead_days + s.safety_days then 'commander'
              when b.lq > 0 then 'peremption'
              else 'ok' end
    from base b
   order by case when b.dly > 0 then b.q / b.dly end nulls last, b.dci;
end $$;

-- ---------------------------------------------------------------- signaux épidémiques
create or replace function epidemic_signals()
returns table(grp text, label text, this_week integer, baseline numeric, threshold numeric, weeks integer[], alert boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform forecast_guard();
  return query
  with groups(grp, label, re) as (values
    ('paludisme', 'Paludisme', '^B5[0-4]'), ('diarrhee', 'Diarrhées aiguës', '^A0[0-9]'), ('ira', 'Infections respiratoires aiguës', '^J(0[0-9]|1[0-9]|2[0-2])'),
    ('rougeole', 'Rougeole', '^B05'), ('meningite', 'Méningites', '^(A39|G0[0-3])'), ('dengue', 'Dengue et arboviroses', '^A9[0-2]'),
    ('typhoide', 'Fièvre typhoïde', '^A01'), ('covid', 'COVID-19', '^U07')),
  wk as (select g.grp, w, (select count(*) from diagnoses d where d.clinic_id = current_clinic_id() and d.status <> 'errone' and d.code ~ g.re
                                  and d.created_at >= date_trunc('week', now()) - make_interval(weeks => w) and d.created_at < date_trunc('week', now()) - make_interval(weeks => w - 1))::int n
         from groups g, generate_series(0, 8) w),
  agg as (select wk.grp, max(n) filter (where w = 0) cur, avg(n) filter (where w > 0) m, coalesce(stddev_samp(n) filter (where w > 0), 0) sd,
                 array_agg(n order by w desc) series from wk group by wk.grp)
  select g.grp, g.label, a.cur, round(a.m, 1), round(greatest(3, a.m + 2 * a.sd), 1), a.series, a.cur >= greatest(3, a.m + 2 * a.sd)
    from groups g join agg a on a.grp = g.grp order by (a.cur >= greatest(3, a.m + 2 * a.sd)) desc, a.cur desc;
end $$;

revoke all on function stock_expiry_loss(uuid, numeric) from public, anon, authenticated;
revoke all on function forecast_guard(), set_forecast_settings(integer, integer, integer), forecast_attendance(integer), forecast_er_hours(), forecast_stock(), epidemic_signals() from public, anon;
grant execute on function forecast_guard(), set_forecast_settings(integer, integer, integer), forecast_attendance(integer), forecast_er_hours(), forecast_stock(), epidemic_signals() to authenticated, service_role;
