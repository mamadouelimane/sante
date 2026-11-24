-- Lot 94 (performance) : le tableau de bord de la direction générale garde 3 minutes ses indicateurs par service.
create table if not exists dashboard_cache (
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null,
  payload jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (clinic_id, kind)
);
alter table dashboard_cache enable row level security;
revoke all on dashboard_cache from anon, authenticated;

create or replace function dg_dashboard() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m0 date := date_trunc('month', current_date)::date; live jsonb; svc jsonb; tg jsonb; cached record;
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la direction'; end if;
  live := jsonb_build_object(
    'hospitalises', (select count(*) from admissions where clinic_id = c and status = 'en_cours'),
    'lits', (select count(*) from beds b join wards w on w.id = b.ward_id where b.clinic_id = c and w.active and b.status <> 'bloque'),
    'lits_libres', (select count(*) from beds b join wards w on w.id = b.ward_id where b.clinic_id = c and w.active and b.status = 'libre'),
    'urgences_presentes', (select count(*) from er_visits where clinic_id = c and status in ('attente','en_soins','observation')),
    'urgences_attente', (select count(*) from er_visits where clinic_id = c and status = 'attente'),
    'urgences_graves', (select count(*) from er_visits where clinic_id = c and status in ('attente','en_soins','observation') and triage <= 2),
    'consultations_jour', (select count(*) from opd_visits where clinic_id = c and visit_date = current_date and status <> 'annulee'),
    'interventions_jour', (select count(*) from surgeries where clinic_id = c and scheduled_at::date = current_date and status <> 'annulee'),
    'accouchements_24h', (select count(*) from deliveries where clinic_id = c and delivered_at > now() - interval '24 hours'),
    'deces_24h', (select count(*) from admissions where clinic_id = c and status = 'decede' and discharged_at > now() - interval '24 hours'),
    'encaisse_jour', (select coalesce(sum(amount), 0) from payments where clinic_id = c and paid_at::date = current_date and method not in ('assurance','avoir')),
    'graves_7j', (select count(*) from incidents where clinic_id = c and severity >= 4 and occurred_at > now() - interval '7 days'),
    'vitaux_en_panne', (select count(*) from equipment where clinic_id = c and criticality = 1 and status in ('en_panne','hors_service','en_maintenance')),
    'ruptures', (select count(*) from drugs d where d.clinic_id = c and d.active and d.reorder_level > 0
                  and coalesce((select sum(quantity) from stock_lots l where l.drug_id = d.id and l.expiry > current_date), 0) = 0));
  -- indicateurs du mois par service : coûteux (un calcul par service), gardés 3 minutes par établissement
  select payload, computed_at into cached from dashboard_cache where clinic_id = c and kind = 'dg_services';
  if cached.computed_at is not null and cached.computed_at > now() - interval '3 minutes' then svc := cached.payload;
  else
    select coalesce(jsonb_agg(x order by x->>'pole', x->>'name'), '[]') into svc from (
      select jsonb_build_object('id', d.id, 'name', d.name, 'pole', coalesce(d.pole, 'Autres'), 'head', h.full_name,
        'target_month', case when d.revenue_target > 0 then round(d.revenue_target / 12.0) end,
        'kpi', kpi_month(c, m0, d.id)) x
      from departments d left join profiles h on h.id = d.head_id where d.clinic_id = c and d.active) s;
    insert into dashboard_cache(clinic_id, kind, payload, computed_at) values (c, 'dg_services', svc, now())
      on conflict (clinic_id, kind) do update set payload = excluded.payload, computed_at = excluded.computed_at;
  end if;
  select coalesce(jsonb_object_agg(indicator, value), '{}') into tg from dashboard_targets where clinic_id = c and year = extract(year from current_date)::int;
  return jsonb_build_object('live', live, 'services', svc, 'objectifs', tg, 'effectif', (select count(*) from employees where clinic_id = c and status = 'actif'));
end $$;
revoke all on function dg_dashboard() from public, anon;
grant execute on function dg_dashboard() to authenticated, service_role;
