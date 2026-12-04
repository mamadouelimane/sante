-- Lot TEC1 : indicateurs de maintenance par équipement (pannes, MTTR, MTBF, disponibilité, coûts, respect des délais
-- d'intervention des contrats) et plan de renouvellement. Démonstration : historique de 12 mois. Rejouable.
create or replace function maintenance_kpis(p_from timestamptz, p_to timestamptz)
returns table (equipment_id uuid, name text, inventory_number text, category text, criticality integer, location text, status text,
  acquired_on date, purchase_price integer, lifetime_years integer, failures integer, downtime_h numeric, mttr_h numeric, mtbf_h numeric,
  cost bigint, labor_h numeric, availability numeric, sla_total integer, sla_met integer)
language sql stable security invoker set search_path = public as $$
  with w as (
    select o.*, c.response_hours from work_orders o
    left join equipment e on e.id = o.equipment_id
    left join maintenance_contracts c on c.id = e.contract_id
    where o.clinic_id = (select current_clinic_id()) and o.reported_at between p_from and p_to and o.status <> 'annule'
  ), agg as (
    select equipment_id,
      count(*) filter (where kind = 'corrective')::int as failures,
      coalesce(sum(extract(epoch from (coalesce(finished_at, least(now(), p_to)) - reported_at)) / 3600) filter (where kind = 'corrective' and equipment_down), 0) as down_h,
      avg(extract(epoch from (finished_at - reported_at)) / 3600) filter (where kind = 'corrective' and finished_at is not null) as mttr,
      coalesce(sum(external_cost + parts_cost), 0)::bigint as cost,
      coalesce(sum(labor_hours), 0) as labor,
      count(*) filter (where kind = 'corrective' and response_hours is not null and started_at is not null)::int as sla_total,
      count(*) filter (where kind = 'corrective' and response_hours is not null and started_at is not null and started_at - reported_at <= make_interval(hours => response_hours))::int as sla_met
    from w where equipment_id is not null group by equipment_id
  )
  select e.id, e.name, e.inventory_number, e.category, e.criticality, e.location, e.status, e.acquired_on, e.purchase_price, e.lifetime_years,
    coalesce(a.failures, 0), round(coalesce(a.down_h, 0), 1), round(a.mttr, 1),
    case when coalesce(a.failures, 0) > 0 then round((extract(epoch from (least(p_to, now()) - greatest(p_from, coalesce(e.acquired_on::timestamptz, p_from)))) / 3600 - coalesce(a.down_h, 0)) / a.failures, 0) end,
    coalesce(a.cost, 0), coalesce(a.labor, 0), equipment_availability(e.id, p_from, p_to), coalesce(a.sla_total, 0), coalesce(a.sla_met, 0)
  from equipment e left join agg a on a.equipment_id = e.id
  where e.clinic_id = (select current_clinic_id()) and e.status <> 'reforme'
$$;
grant execute on function maintenance_kpis(timestamptz, timestamptz) to authenticated;

-- Démonstration : durées de vie, contrats avec délai d'intervention et 12 mois d'interventions passées.
create or replace function seed_demo_maintenance(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare e record; tech uuid; k uuid; i integer; n integer := 0; t0 timestamptz; dur interval; w uuid; prov text;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from work_orders where clinic_id = p_clinic and description = '[démo-historique]') then return 0; end if;
  select id into tech from profiles where clinic_id = p_clinic and role = 'technique' and active order by created_at limit 1;
  update equipment set lifetime_years = case category when 'biomedical' then 8 when 'imagerie' then 10 when 'laboratoire' then 7 when 'froid' then 10 when 'energie' then 15 when 'vehicule' then 8 else 10 end
    where clinic_id = p_clinic and lifetime_years is null;
  for prov in select unnest(array['Biomed Afrique', 'Imagerie Services Dakar', 'LaboTech Sénégal']) loop
    if not exists (select 1 from maintenance_contracts where clinic_id = p_clinic and provider = prov) then
      insert into maintenance_contracts (clinic_id, provider, kind, reference, starts_on, ends_on, annual_cost, response_hours, contact)
      values (p_clinic, prov, case prov when 'Imagerie Services Dakar' then 'tous_risques' else 'preventive' end,
        'CT-' || left(md5(prov), 6), (current_date - 300), (current_date + 65), case prov when 'Imagerie Services Dakar' then 12000000 else 6000000 end,
        case prov when 'Biomed Afrique' then 24 when 'Imagerie Services Dakar' then 48 else 24 end, '33 800 00 00');
    end if;
  end loop;
  update equipment set contract_id = (select id from maintenance_contracts where clinic_id = p_clinic and provider = 'Imagerie Services Dakar') where clinic_id = p_clinic and category = 'imagerie' and contract_id is null;
  update equipment set contract_id = (select id from maintenance_contracts where clinic_id = p_clinic and provider = 'LaboTech Sénégal') where clinic_id = p_clinic and category = 'laboratoire' and contract_id is null;
  update equipment set contract_id = (select id from maintenance_contracts where clinic_id = p_clinic and provider = 'Biomed Afrique') where clinic_id = p_clinic and category = 'biomedical' and criticality = 1 and contract_id is null;
  -- interventions passées (pannes plus fréquentes sur les équipements anciens)
  for e in select * from equipment where clinic_id = p_clinic and status = 'en_service' loop
    for i in 1..greatest(1, (2 + (extract(year from age(current_date, coalesce(e.acquired_on, current_date - 1000))))::int + (abs(hashtext(e.id::text)) % 3))) loop
      t0 := now() - make_interval(days => 15 + (abs(hashtext(e.id::text || i)) % 340), hours => abs(hashtext(i || e.id::text)) % 20);
      dur := make_interval(hours => 4 + (abs(hashtext(e.name || i)) % (case when e.criticality = 1 then 30 else 90 end)));
      insert into work_orders (clinic_id, equipment_id, kind, priority, title, description, equipment_down, reported_at, location)
      values (p_clinic, e.id, 'controle', case when e.criticality = 1 then 'urgente' else 'normale' end,
        (array['Ne démarre plus', 'Alarme intempestive', 'Erreur capteur', 'Fuite', 'Écran défectueux', 'Batterie hors d''usage'])[1 + (abs(hashtext(e.id::text || i || 'p')) % 6)], '[démo-historique]',
        false, t0, e.location) returning id into w;
      -- créé comme contrôle puis requalifié : aucune notification ni changement d'état de l'équipement pour l'historique
      update work_orders set kind = 'corrective', equipment_down = true, status = 'termine', action_taken = 'Diagnostic, remplacement de la pièce défectueuse, essais', equipment_outcome = 'en_service', assigned_to = tech,
        diagnosis = 'Pièce usée', labor_hours = 1 + (abs(hashtext(w::text)) % 6), external_cost = case when e.contract_id is null then (abs(hashtext(w::text)) % 8) * 25000 else 0 end where id = w;
      update work_orders set started_at = t0 + make_interval(hours => 2 + (abs(hashtext(w::text || 's')) % 60)), finished_at = t0 + dur + make_interval(hours => 2), status = 'cloture', closed_at = t0 + dur + interval '1 day' where id = w;
      insert into equipment_status_log (clinic_id, equipment_id, status, at) values (p_clinic, e.id, 'en_panne', t0), (p_clinic, e.id, 'en_service', t0 + dur + interval '2 hours');
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_maintenance(uuid) from public, anon, authenticated;
grant execute on function seed_demo_maintenance(uuid) to service_role;
select seed_demo_maintenance(id) from clinics where is_demo;
