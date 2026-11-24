-- Lot 90 : tableaux de bord du directeur général, du directeur administratif et financier et des chefs de service.

-- ---------------------------------------------------------------- objectifs de l'établissement
create table if not exists dashboard_targets (
  clinic_id uuid not null references clinics(id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  indicator text not null check (indicator in ('consultations','admissions','taux_occupation','dms','facture','taux_recouvrement','attente_urgences_min','mortalite')),
  value numeric not null check (value >= 0),
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now(),
  primary key (clinic_id, year, indicator)
);
alter table dashboard_targets enable row level security;
grant select on dashboard_targets to authenticated;
grant all on dashboard_targets to service_role;
drop policy if exists dashboard_targets_read on dashboard_targets;
create policy dashboard_targets_read on dashboard_targets for select using (clinic_id = current_clinic_id() and has_role('admin','direction','comptable'));
drop trigger if exists audit_dashboard_targets on dashboard_targets;
create trigger audit_dashboard_targets after insert or update or delete on dashboard_targets for each row execute function trg_audit();

create or replace function set_dashboard_target(p_year int, p_indicator text, p_value numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la direction'; end if;
  if p_value is null then
    delete from dashboard_targets where clinic_id = current_clinic_id() and year = p_year and indicator = p_indicator;
    return;
  end if;
  insert into dashboard_targets(clinic_id, year, indicator, value, updated_by) values (current_clinic_id(), p_year, p_indicator, p_value, auth.uid())
  on conflict (clinic_id, year, indicator) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
end $$;
revoke all on function set_dashboard_target(int, text, numeric) from public, anon;
grant execute on function set_dashboard_target(int, text, numeric) to authenticated, service_role;

-- ---------------------------------------------------------------- qui voit quel service
create or replace function can_see_department(p_dept uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin','direction')
      or exists (select 1 from departments where id = p_dept and clinic_id = current_clinic_id() and auth.uid() in (head_id, nurse_manager_id))
$$;
revoke all on function can_see_department(uuid) from public, anon;
grant execute on function can_see_department(uuid) to authenticated, service_role;

create or replace function my_departments() returns table(id uuid, name text, pole text, is_head boolean)
language sql stable security definer set search_path = public as $$
  select d.id, d.name, d.pole, d.head_id = auth.uid()
  from departments d where d.clinic_id = current_clinic_id() and d.active and auth.uid() in (d.head_id, d.nurse_manager_id)
  order by d.sort, d.name
$$;
revoke all on function my_departments() from public, anon;
grant execute on function my_departments() to authenticated, service_role;

-- ---------------------------------------------------------------- indicateurs d'un mois (établissement ou service) : fonction interne
create or replace function kpi_month(c uuid, p_month date, p_dept uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m0 date := date_trunc('month', p_month)::date; m1 date; t0 timestamptz; t1 timestamptz; ndays int;
  jours numeric; sorties int; deces int; lits int; fact numeric; enc numeric; reg numeric;
begin
  m1 := (m0 + interval '1 month')::date; t0 := m0::timestamptz; t1 := m1::timestamptz;
  ndays := least(m1 - m0, greatest(1, current_date - m0 + 1));
  select coalesce(sum(greatest(0, extract(epoch from (least(coalesce(a.discharged_at, now()), t1, now()) - greatest(a.admitted_at, t0))) / 86400)), 0)
    into jours from admissions a left join wards w on w.id = a.ward_id
    where a.clinic_id = c and a.admitted_at < t1 and coalesce(a.discharged_at, now()) > t0 and (a.status = 'en_cours' or a.discharged_at is not null) and (p_dept is null or w.department_id = p_dept);
  select count(*) filter (where a.status in ('sortie','transfere','decede')), count(*) filter (where a.status = 'decede') into sorties, deces
    from admissions a left join wards w on w.id = a.ward_id
    where a.clinic_id = c and a.discharged_at >= t0 and a.discharged_at < t1 and (p_dept is null or w.department_id = p_dept);
  select count(*) into lits from beds b join wards w on w.id = b.ward_id
    where b.clinic_id = c and b.status <> 'bloque' and w.active and (p_dept is null or w.department_id = p_dept);
  if p_dept is null then
    select coalesce(sum(total), 0) into fact from invoices where clinic_id = c and status <> 'annulee' and issued_at >= t0 and issued_at < t1;
    select coalesce(sum(amount), 0) into enc from payments where clinic_id = c and paid_at >= t0 and paid_at < t1 and method not in ('assurance','avoir');
    select coalesce(sum(paid_amount), 0) into reg from claim_batches where clinic_id = c and settled_at >= t0 and settled_at < t1;
  else
    select coalesce(sum(ii.quantity::numeric * ii.unit_price), 0),
           coalesce(sum(case when i.total > 0 then ii.quantity::numeric * ii.unit_price * least(i.paid, i.total) / i.total else 0 end), 0)
      into fact, enc
      from invoice_items ii join invoices i on i.id = ii.invoice_id
      where i.clinic_id = c and i.status <> 'annulee' and i.issued_at >= t0 and i.issued_at < t1 and ii.department_id = p_dept;
    reg := 0;
  end if;
  return jsonb_build_object(
    'mois', m0,
    'consultations', (select count(*) from opd_visits where clinic_id = c and status = 'terminee' and visit_date >= m0 and visit_date < m1 and (p_dept is null or department_id = p_dept)),
    'admissions', (select count(*) from admissions a left join wards w on w.id = a.ward_id where a.clinic_id = c and a.admitted_at >= t0 and a.admitted_at < t1 and (p_dept is null or w.department_id = p_dept)),
    'sorties', sorties, 'deces', deces, 'journees', round(jours),
    'dms', case when sorties > 0 then round(jours / sorties, 1) end,
    'lits', lits,
    'taux_occupation', case when lits > 0 then round(100 * jours / (lits * ndays), 1) end,
    'mortalite', case when sorties > 0 then round(100.0 * deces / sorties, 1) end,
    'urgences', case when p_dept is null then (select count(*) from er_visits where clinic_id = c and arrived_at >= t0 and arrived_at < t1) end,
    'attente_urgences_min', case when p_dept is null then (select round(avg(extract(epoch from seen_at - arrived_at) / 60)) from er_visits where clinic_id = c and seen_at is not null and arrived_at >= t0 and arrived_at < t1) end,
    'facture', round(fact), 'encaisse', round(enc), 'regle_organismes', round(reg),
    'taux_recouvrement', case when fact > 0 then round(100 * (enc + reg) / fact, 1) end,
    'depenses', (select coalesce(sum(amount), 0) from expenses where clinic_id = c and status <> 'annulee' and expense_date >= m0 and expense_date < m1 and (p_dept is null or department_id = p_dept)),
    'masse_salariale', case when p_dept is null then (select coalesce(sum(employer_cost), 0) from pay_runs where clinic_id = c and month = m0 and status <> 'brouillon') end,
    'evenements', (select count(*) from incidents where clinic_id = c and occurred_at >= t0 and occurred_at < t1 and (p_dept is null or department_id = p_dept)),
    'graves', (select count(*) from incidents where clinic_id = c and severity >= 4 and occurred_at >= t0 and occurred_at < t1 and (p_dept is null or department_id = p_dept)),
    'ias', (select count(*) from incidents where clinic_id = c and category = 'infection' and occurred_at >= t0 and occurred_at < t1 and (p_dept is null or department_id = p_dept)));
end $$;
revoke all on function kpi_month(uuid, date, uuid) from public, anon, authenticated;

-- série mensuelle (du plus ancien au mois en cours)
create or replace function dashboard_series(p_months int default 12, p_dept uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r jsonb := '[]'; i int;
begin
  if p_dept is null and not has_role('admin','direction','comptable') then raise exception 'Réservé à la direction'; end if;
  if p_dept is not null and not can_see_department(p_dept) then raise exception 'Réservé au chef de ce service et à la direction'; end if;
  for i in reverse least(greatest(p_months, 1), 24) - 1 .. 0 loop
    r := r || jsonb_build_array(kpi_month(c, (date_trunc('month', current_date) - make_interval(months => i))::date, p_dept));
  end loop;
  return r;
end $$;
revoke all on function dashboard_series(int, uuid) from public, anon;
grant execute on function dashboard_series(int, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- directeur général
create or replace function dg_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m0 date := date_trunc('month', current_date)::date; live jsonb; svc jsonb; tg jsonb;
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
  select coalesce(jsonb_agg(x order by x->>'pole', x->>'name'), '[]') into svc from (
    select jsonb_build_object('id', d.id, 'name', d.name, 'pole', coalesce(d.pole, 'Autres'), 'head', h.full_name,
      'target_month', case when d.revenue_target > 0 then round(d.revenue_target / 12.0) end,
      'kpi', kpi_month(c, m0, d.id)) x
    from departments d left join profiles h on h.id = d.head_id where d.clinic_id = c and d.active) s;
  select coalesce(jsonb_object_agg(indicator, value), '{}') into tg from dashboard_targets where clinic_id = c and year = extract(year from current_date)::int;
  return jsonb_build_object('live', live, 'services', svc, 'objectifs', tg, 'effectif', (select count(*) from employees where clinic_id = c and status = 'actif'));
end $$;
revoke all on function dg_dashboard() from public, anon;
grant execute on function dg_dashboard() to authenticated, service_role;

-- ---------------------------------------------------------------- directeur administratif et financier
create or replace function daf_dashboard(p_month date default current_date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); m0 date := date_trunc('month', p_month)::date; m1 date; t0 timestamptz; t1 timestamptz;
  methods jsonb; aging_p jsonb; aging_pat jsonb; delays jsonb; deps jsonb; cash jsonb; tg jsonb;
begin
  if not has_role('admin','direction','comptable') then raise exception 'Réservé à la direction financière'; end if;
  m1 := (m0 + interval '1 month')::date; t0 := m0::timestamptz; t1 := m1::timestamptz;
  select coalesce(jsonb_object_agg(method, s), '{}') into methods from (
    select method, sum(amount) s from payments where clinic_id = c and paid_at >= t0 and paid_at < t1 group by method) x;
  -- balance âgée des organismes (part organisme non réglée, selon l'ancienneté de la facture)
  select coalesce(jsonb_agg(x order by (x->>'total')::numeric desc), '[]') into aging_p from (
    select jsonb_build_object('payer_id', p.id, 'payer', p.name, 'kind', p.kind, 'delay_days', p.delay_days,
      'b0', coalesce(sum(i.payer_amount) filter (where current_date - i.issued_at::date <= 30), 0),
      'b30', coalesce(sum(i.payer_amount) filter (where current_date - i.issued_at::date between 31 and 60), 0),
      'b60', coalesce(sum(i.payer_amount) filter (where current_date - i.issued_at::date between 61 and 90), 0),
      'b90', coalesce(sum(i.payer_amount) filter (where current_date - i.issued_at::date > 90), 0),
      'total', coalesce(sum(i.payer_amount), 0),
      'hors_delai', coalesce(sum(i.payer_amount) filter (where current_date - i.issued_at::date > coalesce(p.delay_days, 60)), 0),
      'factures', count(*)) x
    from invoices i join payers p on p.id = i.payer_id
    where i.clinic_id = c and i.status <> 'annulee' and i.payer_amount > 0 and coalesce(i.payer_status, '') not in ('payee','rejetee')
    group by p.id, p.name, p.kind, p.delay_days) s;
  select jsonb_build_object(
      'b0', coalesce(sum(r) filter (where age <= 30), 0), 'b30', coalesce(sum(r) filter (where age between 31 and 60), 0),
      'b60', coalesce(sum(r) filter (where age between 61 and 90), 0), 'b90', coalesce(sum(r) filter (where age > 90), 0),
      'total', coalesce(sum(r), 0), 'factures', count(*))
    into aging_pat from (select greatest(0, total - payer_amount - paid) r, current_date - issued_at::date age from invoices
      where clinic_id = c and status in ('impayee','partielle') and total - payer_amount - paid > 0) z;
  -- délai réel de règlement des bordereaux sur 12 mois, par organisme
  select coalesce(jsonb_agg(x order by (x->>'jours')::numeric desc nulls last), '[]') into delays from (
    select jsonb_build_object('payer', p.name, 'delay_days', p.delay_days,
      'jours', round(avg(extract(epoch from b.settled_at - b.sent_at) / 86400) filter (where b.settled_at is not null)),
      'regles', count(*) filter (where b.settled_at is not null),
      'en_attente', count(*) filter (where b.status = 'envoyee'),
      'montant_en_attente', coalesce(sum(b.total) filter (where b.status = 'envoyee'), 0),
      'taux_paiement', case when sum(b.total) filter (where b.settled_at is not null) > 0
        then round(100.0 * sum(b.paid_amount) filter (where b.settled_at is not null) / sum(b.total) filter (where b.settled_at is not null), 1) end) x
    from claim_batches b join payers p on p.id = b.payer_id
    where b.clinic_id = c and b.sent_at > now() - interval '12 months'
    group by p.id, p.name, p.delay_days) s;
  -- recettes et dépenses par service
  select coalesce(jsonb_agg(x order by (x->>'billed')::numeric desc), '[]') into deps from (
    select jsonb_build_object('id', d.id, 'name', d.name, 'pole', coalesce(d.pole, 'Autres'),
      'billed', coalesce(f.billed, 0), 'collected', coalesce(f.collected, 0), 'payer_part', coalesce(f.payer_part, 0),
      'maintenance', coalesce(f.maintenance_cost, 0),
      'depenses', (select coalesce(sum(amount), 0) from expenses e where e.clinic_id = c and e.department_id = d.id and e.status <> 'annulee' and e.expense_date >= m0 and e.expense_date < m1),
      'target_month', case when d.revenue_target > 0 then round(d.revenue_target / 12.0) end,
      'ytd', coalesce(y.billed, 0),
      'target_ytd', case when d.revenue_target > 0 then round(d.revenue_target * extract(month from least(m1 - 1, current_date)) / 12.0) end,
      'budget', d.annual_budget) x
    from departments d
    left join department_finance(m0, m1 - 1) f on f.department_id = d.id
    left join department_finance(date_trunc('year', m0)::date, least(m1 - 1, current_date)) y on y.department_id = d.id
    where d.clinic_id = c and d.active) s;
  cash := jsonb_build_object(
    'encaisse_jour', (select coalesce(sum(amount), 0) from payments where clinic_id = c and paid_at::date = current_date and method not in ('assurance','avoir')),
    'mobile_jour', (select coalesce(sum(amount), 0) from payments where clinic_id = c and paid_at::date = current_date and method in ('wave','orange_money')),
    'caisses_ouvertes', (select count(*) from cash_sessions where clinic_id = c and closed_at is null),
    'ecarts_30j', (select coalesce(sum(abs(difference)), 0) from cash_sessions where clinic_id = c and closed_at > now() - interval '30 days'),
    'sessions_ecart_30j', (select count(*) from cash_sessions where clinic_id = c and closed_at > now() - interval '30 days' and coalesce(difference, 0) <> 0));
  select coalesce(jsonb_object_agg(indicator, value), '{}') into tg from dashboard_targets where clinic_id = c and year = extract(year from m0)::int;
  return jsonb_build_object('mois', m0, 'methodes', methods, 'organismes', aging_p, 'patients', aging_pat, 'delais', delays, 'services', deps, 'caisse', cash,
    'objectifs', tg,
    'rejets_mois', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and payer_status = 'rejetee' and issued_at >= t0 and issued_at < t1),
    'factures_rejetees_mois', (select count(*) from invoices where clinic_id = c and payer_status = 'rejetee' and issued_at >= t0 and issued_at < t1),
    'gratuites_mois', (select coalesce(sum(total), 0) from invoices where clinic_id = c and status <> 'annulee' and free_care_scheme_id is not null and issued_at >= t0 and issued_at < t1),
    'a_facturer_organismes', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and status <> 'annulee' and payer_amount > 0 and batch_id is null and coalesce(payer_status, '') not in ('payee','rejetee')),
    'accords_en_attente', (select count(*) from prior_auth_requests where clinic_id = c and status in ('envoyee','en_etude')),
    'fournisseurs_a_payer', (select coalesce(sum(amount - paid), 0) from expenses where clinic_id = c and status not in ('annulee','payee') and amount > paid),
    'fournisseurs_echus', (select coalesce(sum(amount - paid), 0) from expenses where clinic_id = c and status not in ('annulee','payee') and amount > paid and due_date < current_date));
end $$;
revoke all on function daf_dashboard(date) from public, anon;
grant execute on function daf_dashboard(date) to authenticated, service_role;

-- ---------------------------------------------------------------- chef de service
create or replace function service_dashboard(p_dept uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); d departments; clin boolean; money boolean; pats jsonb; team jsonb; eq jsonb; inc jsonb; dms numeric;
begin
  select * into d from departments where id = p_dept and clinic_id = c;
  if d.id is null then raise exception 'Service introuvable'; end if;
  if not can_see_department(p_dept) then raise exception 'Réservé au chef de ce service et à la direction'; end if;
  clin := has_role('admin','medecin','infirmier');
  money := has_role('admin','direction') or d.head_id = auth.uid();
  -- durée moyenne de séjour du service sur 6 mois, pour repérer les séjours longs
  select avg(extract(epoch from a.discharged_at - a.admitted_at) / 86400) into dms
    from admissions a join wards w on w.id = a.ward_id
    where a.clinic_id = c and w.department_id = p_dept and a.discharged_at > now() - interval '6 months';
  select coalesce(jsonb_agg(x order by (x->>'jours')::numeric desc), '[]') into pats from (
    select jsonb_build_object('admission_id', a.id,
      'patient', case when clin then p.last_name || ' ' || p.first_name end,
      'lit', coalesce(b.room || ' · ', '') || b.number, 'salle', w.name,
      'jours', round((extract(epoch from now() - a.admitted_at) / 86400)::numeric, 1),
      'sortie_prevue', a.expected_discharge,
      'diagnostic', case when clin then coalesce(a.diagnosis, a.reason) end,
      'long', extract(epoch from now() - a.admitted_at) / 86400 > greatest(coalesce(dms, 7) * 1.5, 7)) x
    from admissions a join wards w on w.id = a.ward_id join patients p on p.id = a.patient_id left join beds b on b.id = a.bed_id
    where a.clinic_id = c and a.status = 'en_cours' and w.department_id = p_dept) s;
  select coalesce(jsonb_agg(x order by x->>'debut', x->>'nom'), '[]') into team from (
    select jsonb_build_object('nom', e.first_name || ' ' || e.last_name, 'fonction', e.job_title, 'garde', t.label,
      'debut', to_char(r.starts_at at time zone 'Africa/Dakar', 'HH24:MI'), 'fin', to_char(r.ends_at at time zone 'Africa/Dakar', 'HH24:MI')) x
    from roster_assignments r join employees e on e.id = r.employee_id left join shift_types t on t.id = r.shift_type_id
    where r.clinic_id = c and r.department_id = p_dept and r.starts_at <= now() + interval '12 hours' and r.ends_at >= now()) s;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'status', status, 'vital', criticality = 1) order by criticality, name), '[]') into eq
    from equipment where clinic_id = c and department_id = p_dept and status in ('en_panne','hors_service','en_maintenance');
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'number', number, 'category', category, 'severity', severity, 'status', status, 'occurred_at', occurred_at) order by occurred_at desc), '[]') into inc
    from (select * from incidents where clinic_id = c and department_id = p_dept and status not in ('clos','classe') order by occurred_at desc limit 8) z;
  return jsonb_build_object(
    'service', jsonb_build_object('id', d.id, 'name', d.name, 'pole', d.pole, 'kind', d.kind,
       'head', (select full_name from profiles where id = d.head_id), 'major', (select full_name from profiles where id = d.nurse_manager_id),
       'target_month', case when money and d.revenue_target > 0 then round(d.revenue_target / 12.0) end,
       'target_year', case when money then d.revenue_target end, 'budget', case when money then d.annual_budget end),
    'voir_finances', money, 'voir_patients', clin, 'dms_reference', round(coalesce(dms, 0), 1),
    'live', jsonb_build_object(
      'hospitalises', (select count(*) from admissions a join wards w on w.id = a.ward_id where a.clinic_id = c and a.status = 'en_cours' and w.department_id = p_dept),
      'lits', (select count(*) from beds b join wards w on w.id = b.ward_id where b.clinic_id = c and w.active and w.department_id = p_dept and b.status <> 'bloque'),
      'lits_libres', (select count(*) from beds b join wards w on w.id = b.ward_id where b.clinic_id = c and w.active and w.department_id = p_dept and b.status = 'libre'),
      'lits_nettoyage', (select count(*) from beds b join wards w on w.id = b.ward_id where b.clinic_id = c and w.active and w.department_id = p_dept and b.status = 'nettoyage'),
      'entrees_24h', (select count(*) from admissions a join wards w on w.id = a.ward_id where a.clinic_id = c and w.department_id = p_dept and a.admitted_at > now() - interval '24 hours'),
      'sorties_prevues', (select count(*) from admissions a join wards w on w.id = a.ward_id where a.clinic_id = c and a.status = 'en_cours' and w.department_id = p_dept and a.expected_discharge <= current_date),
      'consultations_attente', (select count(*) from opd_visits where clinic_id = c and department_id = p_dept and visit_date = current_date and status in ('attente','en_cours')),
      'consultations_jour', (select count(*) from opd_visits where clinic_id = c and department_id = p_dept and visit_date = current_date and status <> 'annulee'),
      'rdv_7j', (select count(*) from appointments ap join profiles pr on pr.id = ap.doctor_id where ap.clinic_id = c and pr.department_id = p_dept and ap.start_at between now() and now() + interval '7 days' and ap.status not in ('annule','absent'))),
    'patients', pats, 'equipe', team, 'equipements', eq, 'evenements', inc);
end $$;
revoke all on function service_dashboard(uuid) from public, anon;
grant execute on function service_dashboard(uuid) to authenticated, service_role;

-- objectif annuel de recettes d'un service, fixé par la direction
create or replace function set_department_target(p_dept uuid, p_target bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la direction'; end if;
  if coalesce(p_target, 0) < 0 then raise exception 'Objectif invalide'; end if;
  update departments set revenue_target = coalesce(p_target, 0), updated_at = now() where id = p_dept and clinic_id = current_clinic_id();
  if not found then raise exception 'Service introuvable'; end if;
end $$;
revoke all on function set_department_target(uuid, bigint) from public, anon;
grant execute on function set_department_target(uuid, bigint) to authenticated, service_role;
