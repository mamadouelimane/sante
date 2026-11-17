-- Gravity Santé — lot 13 : ressources humaines et paie (Sénégal).
-- Dossier du personnel, contrats, congés, paie mensuelle (IPRES, CSS, IPM, CFCE, IR, TRIMF),
-- bulletins, écritures comptables de paie ventilées par service.
-- Tous les taux sont des paramètres de l'établissement, modifiables.
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'rh';

-- ================================================================ paramètres de paie
create table if not exists payroll_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  ipres_rg_employee numeric not null default 5.6,
  ipres_rg_employer numeric not null default 8.4,
  ipres_rg_ceiling bigint not null default 432000,
  ipres_rc_employee numeric not null default 2.4,
  ipres_rc_employer numeric not null default 3.6,
  ipres_rc_ceiling bigint not null default 1296000,
  css_pf_rate numeric not null default 7,
  css_at_rate numeric not null default 3,
  css_ceiling bigint not null default 63000,
  ipm_enabled boolean not null default true,
  ipm_employee numeric not null default 3,
  ipm_employer numeric not null default 3,
  ipm_ceiling bigint not null default 250000,
  cfce_rate numeric not null default 3,
  transport_exempt bigint not null default 20800,
  abatement_rate numeric not null default 30,
  abatement_ceiling bigint not null default 900000,
  -- barème annuel de l'impôt sur le revenu (art. 173 CGI) : [plafond de tranche, taux] ; plafond null = au-delà
  ir_brackets jsonb not null default '[[630000,0],[1500000,20],[4000000,30],[8000000,35],[13500000,37],[50000000,40],[null,43]]',
  -- réduction pour charges de famille (art. 174 CGI) : [parts, taux, minimum, maximum]
  family_reductions jsonb not null default '[[1,0,0,0],[1.5,10,100000,300000],[2,15,200000,650000],[2.5,20,300000,1100000],[3,25,400000,1650000],[3.5,30,500000,2030000],[4,35,600000,2490000],[4.5,40,700000,2755000],[5,45,800000,3180000]]',
  -- TRIMF : [plafond de revenu brut annuel, montant annuel]
  trimf_brackets jsonb not null default '[[600000,900],[1000000,3600],[2000000,4800],[7000000,12000],[12000000,18000],[null,36000]]',
  seniority_enabled boolean not null default true,
  leave_days_per_month numeric not null default 2,
  updated_at timestamptz not null default now()
);

-- ================================================================ personnel
create table if not exists employees (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  profile_id uuid references profiles(id) on delete set null,
  matricule text,
  first_name text not null,
  last_name text not null,
  sex text check (sex in ('M','F')),
  birth_date date,
  phone text, email text, address text,
  job_title text not null,
  category text,
  is_cadre boolean not null default false,
  department_id uuid references departments(id) on delete set null,
  contract_type text not null default 'cdi' check (contract_type in ('cdi','cdd','stage','vacataire','fonctionnaire','prestataire')),
  hire_date date not null default current_date,
  contract_end date,
  base_salary bigint not null default 0 check (base_salary >= 0),
  housing_allowance bigint not null default 0 check (housing_allowance >= 0),
  transport_allowance bigint not null default 0 check (transport_allowance >= 0),
  responsibility_allowance bigint not null default 0 check (responsibility_allowance >= 0),
  marital_status text not null default 'celibataire' check (marital_status in ('celibataire','marie','divorce','veuf')),
  children integer not null default 0 check (children between 0 and 20),
  tax_parts numeric check (tax_parts between 1 and 5),
  payment_method text not null default 'virement' check (payment_method in ('virement','especes','wave','orange_money')),
  payment_phone text,
  ipres_number text, css_number text,
  status text not null default 'actif' check (status in ('actif','suspendu','sorti')),
  exit_date date, exit_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, matricule)
);
create unique index if not exists employees_profile_idx on employees(profile_id) where profile_id is not null;
create index if not exists employees_dep_idx on employees(clinic_id, department_id);

create or replace function default_tax_parts(p_marital text, p_children integer) returns numeric language sql immutable as $$
  select least(5, (case when p_marital = 'marie' then 1.5 else 1 end) + 0.5 * greatest(0, coalesce(p_children, 0)))
$$;

create or replace function employees_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and coalesce(new.matricule, '') = '' then
    new.matricule := 'MAT-' || lpad(next_counter(new.clinic_id, 'matricule')::text, 5, '0');
  end if;
  if new.tax_parts is null or (tg_op = 'UPDATE' and (new.marital_status, new.children) is distinct from (old.marital_status, old.children) and new.tax_parts = old.tax_parts) then
    new.tax_parts := default_tax_parts(new.marital_status, new.children);
  end if;
  if new.contract_type = 'cdd' and new.contract_end is null then raise exception 'Un CDD doit avoir une date de fin'; end if;
  if new.status = 'sorti' and new.exit_date is null then new.exit_date := current_date; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists employees_before on employees;
create trigger employees_before before insert or update on employees for each row execute function employees_before();

-- ================================================================ congés et absences
create table if not exists leaves (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  kind text not null check (kind in ('annuel','maladie','maternite','paternite','exceptionnel','sans_solde')),
  start_date date not null,
  end_date date not null,
  days numeric not null default 0,
  reason text,
  status text not null default 'demande' check (status in ('demande','approuve','refuse','annule')),
  requested_by uuid references profiles(id) on delete set null,
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index if not exists leaves_emp_idx on leaves(employee_id, start_date);

-- jours ouvrables (lundi à samedi) entre deux dates
create or replace function working_days(p_from date, p_to date) returns integer language sql immutable as $$
  select count(*)::integer from generate_series(p_from, p_to, interval '1 day') d where extract(isodow from d) < 7
$$;

create or replace function leaves_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.days := working_days(new.start_date, new.end_date);
  if tg_op = 'INSERT' then
    new.requested_by := coalesce(new.requested_by, auth.uid());
    if exists (select 1 from leaves where employee_id = new.employee_id and status in ('demande','approuve')
               and daterange(start_date, end_date, '[]') && daterange(new.start_date, new.end_date, '[]')) then
      raise exception 'Une absence existe déjà sur cette période';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('approuve','refuse') then
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  return new;
end $$;
drop trigger if exists leaves_before on leaves;
create trigger leaves_before before insert or update on leaves for each row execute function leaves_before();

-- solde de congés payés de l'année civile en cours : acquis (jours par mois de service) moins pris ou demandés
create or replace function leave_balance(p_employee uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with x as (
    select e.id, coalesce(s.leave_days_per_month, 2) rate,
           greatest(e.hire_date, date_trunc('year', current_date)::date) d0,
           least(current_date, coalesce(e.exit_date, current_date)) d1
    from employees e left join payroll_settings s on s.clinic_id = e.clinic_id
    where e.id = p_employee and e.clinic_id = current_clinic_id())
  select jsonb_build_object(
    'acquis', round(x.rate * greatest(0, extract(year from age(x.d1, x.d0)) * 12 + extract(month from age(x.d1, x.d0))), 1),
    'pris', coalesce((select sum(days) from leaves where employee_id = x.id and kind = 'annuel' and status = 'approuve' and start_date >= date_trunc('year', current_date)), 0),
    'en_attente', coalesce((select sum(days) from leaves where employee_id = x.id and kind = 'annuel' and status = 'demande' and start_date >= date_trunc('year', current_date)), 0))
  from x
$$;

-- ================================================================ paie
create table if not exists pay_runs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  status text not null default 'brouillon' check (status in ('brouillon','valide','paye')),
  gross bigint not null default 0, net bigint not null default 0, employer_cost bigint not null default 0,
  created_by uuid references profiles(id) on delete set null,
  validated_by uuid references profiles(id) on delete set null,
  validated_at timestamptz, paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (clinic_id, month)
);

create table if not exists payslips (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  run_id uuid not null references pay_runs(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete restrict,
  department_id uuid references departments(id) on delete set null,
  -- instantané du contrat au moment du calcul
  job_title text, category text, is_cadre boolean not null default false, tax_parts numeric not null default 1,
  base_salary bigint not null default 0,
  unpaid_days numeric not null default 0,
  base_paid bigint not null default 0,
  seniority_rate numeric not null default 0,
  seniority bigint not null default 0,
  housing bigint not null default 0,
  transport bigint not null default 0,
  responsibility bigint not null default 0,
  variable_taxable bigint not null default 0,
  variable_exempt bigint not null default 0,
  gross bigint not null default 0,
  social_base bigint not null default 0,
  ipres_rg_emp bigint not null default 0, ipres_rg_er bigint not null default 0,
  ipres_rc_emp bigint not null default 0, ipres_rc_er bigint not null default 0,
  ipm_emp bigint not null default 0, ipm_er bigint not null default 0,
  css_pf bigint not null default 0, css_at bigint not null default 0,
  cfce bigint not null default 0,
  taxable_annual bigint not null default 0,
  ir bigint not null default 0,
  trimf bigint not null default 0,
  deductions bigint not null default 0,
  net bigint not null default 0,
  employer_cost bigint not null default 0,
  payment_method text,
  paid_at timestamptz,
  unique (run_id, employee_id)
);
create index if not exists payslips_emp_idx on payslips(employee_id);

-- éléments variables du mois : gardes, heures supplémentaires, primes, avances à retenir…
create table if not exists payslip_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  payslip_id uuid not null references payslips(id) on delete cascade,
  kind text not null check (kind in ('gain','gain_exonere','retenue')),
  label text not null,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now()
);

-- les écritures de paie s'ajoutent aux origines comptables
do $$ declare c text; begin
  select conname into c from pg_constraint where conrelid = 'journal_entries'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%source_type%';
  if c is not null then execute format('alter table journal_entries drop constraint %I', c); end if;
  alter table journal_entries add constraint journal_entries_source_type_check check (source_type in
    ('facture','annulation','paiement','reglement_organisme','depense','paiement_depense','manuel','paie','paiement_paie'));
end $$;

create or replace function ir_annual(p_income numeric, p_brackets jsonb) returns numeric language plpgsql immutable as $$
declare b jsonb; lo numeric := 0; hi numeric; t numeric := 0;
begin
  for b in select value from jsonb_array_elements(p_brackets) loop
    hi := (b->>0)::numeric;
    if hi is null or p_income <= hi then
      t := t + greatest(0, p_income - lo) * (b->>1)::numeric / 100; return t;
    end if;
    t := t + (hi - lo) * (b->>1)::numeric / 100; lo := hi;
  end loop;
  return t;
end $$;

create or replace function family_reduction(p_tax numeric, p_parts numeric, p_table jsonb) returns numeric language plpgsql immutable as $$
declare r jsonb; best jsonb;
begin
  for r in select value from jsonb_array_elements(p_table) order by (value->>0)::numeric loop
    if (r->>0)::numeric <= p_parts then best := r; end if;
  end loop;
  if best is null or (best->>1)::numeric = 0 then return 0; end if;
  return least(p_tax, greatest((best->>2)::numeric, least((best->>3)::numeric, p_tax * (best->>1)::numeric / 100)));
end $$;

create or replace function trimf_annual(p_gross_annual numeric, p_table jsonb) returns numeric language plpgsql immutable as $$
declare r jsonb;
begin
  for r in select value from jsonb_array_elements(p_table) loop
    if r->>0 is null or p_gross_annual <= (r->>0)::numeric then return (r->>1)::numeric; end if;
  end loop;
  return 0;
end $$;

-- calcule (ou recalcule) un bulletin à partir du contrat, des absences et des éléments variables
create or replace function compute_payslip(p_slip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ps payslips; e employees; s payroll_settings; r pay_runs; m_end date; years numeric;
  v_unpaid numeric; v_base bigint; v_sen bigint; v_sen_rate numeric; v_gain bigint; v_exempt bigint; v_ret bigint;
  v_gross bigint; v_soc bigint; v_tr_taxable bigint; rg_e bigint; rg_r bigint; rc_e bigint; rc_r bigint; ipm_e bigint; ipm_r bigint;
  pf bigint; at bigint; cf bigint; tx numeric; abat numeric; v_ir numeric; v_trimf numeric;
begin
  select * into ps from payslips where id = p_slip;
  select * into r from pay_runs where id = ps.run_id;
  if r.status <> 'brouillon' then raise exception 'Paie validée : le bulletin ne peut plus être recalculé'; end if;
  select * into e from employees where id = ps.employee_id;
  insert into payroll_settings(clinic_id) values (e.clinic_id) on conflict do nothing;
  select * into s from payroll_settings where clinic_id = e.clinic_id;
  m_end := (r.month + interval '1 month - 1 day')::date;
  -- absences non payées du mois (jours calendaires, base 30)
  select coalesce(sum(least(l.end_date, m_end) - greatest(l.start_date, r.month) + 1), 0) into v_unpaid
    from leaves l where l.employee_id = e.id and l.kind = 'sans_solde' and l.status = 'approuve'
     and l.start_date <= m_end and l.end_date >= r.month;
  -- entrée ou sortie en cours de mois
  if e.hire_date > r.month then v_unpaid := v_unpaid + (e.hire_date - r.month); end if;
  if e.exit_date is not null and e.exit_date < m_end then v_unpaid := v_unpaid + (m_end - e.exit_date); end if;
  v_unpaid := least(30, v_unpaid);
  v_base := round(e.base_salary * (30 - v_unpaid) / 30.0);
  -- prime d'ancienneté : 2 % après 2 ans, puis 1 % par année, plafonnée à 25 %
  years := extract(year from age(m_end, e.hire_date));
  v_sen_rate := case when s.seniority_enabled and years >= 2 then least(25, years) else 0 end;
  v_sen := round(v_base * v_sen_rate / 100.0);
  select coalesce(sum(amount) filter (where kind = 'gain'), 0), coalesce(sum(amount) filter (where kind = 'gain_exonere'), 0),
         coalesce(sum(amount) filter (where kind = 'retenue'), 0) into v_gain, v_exempt, v_ret from payslip_items where payslip_id = ps.id;
  v_gross := v_base + v_sen + e.housing_allowance + e.transport_allowance + e.responsibility_allowance + v_gain + v_exempt;
  v_tr_taxable := greatest(0, e.transport_allowance - s.transport_exempt);
  v_soc := v_base + v_sen + e.housing_allowance + e.responsibility_allowance + v_gain + v_tr_taxable;
  rg_e := round(least(v_soc, s.ipres_rg_ceiling) * s.ipres_rg_employee / 100);
  rg_r := round(least(v_soc, s.ipres_rg_ceiling) * s.ipres_rg_employer / 100);
  if e.is_cadre then
    rc_e := round(greatest(0, least(v_soc, s.ipres_rc_ceiling) - s.ipres_rg_ceiling) * s.ipres_rc_employee / 100);
    rc_r := round(greatest(0, least(v_soc, s.ipres_rc_ceiling) - s.ipres_rg_ceiling) * s.ipres_rc_employer / 100);
  else rc_e := 0; rc_r := 0; end if;
  if s.ipm_enabled then
    ipm_e := round(least(v_soc, s.ipm_ceiling) * s.ipm_employee / 100);
    ipm_r := round(least(v_soc, s.ipm_ceiling) * s.ipm_employer / 100);
  else ipm_e := 0; ipm_r := 0; end if;
  pf := round(least(v_soc, s.css_ceiling) * s.css_pf_rate / 100);
  at := round(least(v_soc, s.css_ceiling) * s.css_at_rate / 100);
  cf := round(v_soc * s.cfce_rate / 100);
  -- impôt sur le revenu : base annuelle, abattement forfaitaire, barème, réduction pour charges de famille
  tx := greatest(0, (v_soc - rg_e - rc_e) * 12);
  abat := least(tx * s.abatement_rate / 100, s.abatement_ceiling);
  tx := floor((tx - abat) / 1000) * 1000;
  v_ir := ir_annual(tx, s.ir_brackets);
  v_ir := greatest(0, v_ir - family_reduction(v_ir, e.tax_parts, s.family_reductions));
  v_trimf := trimf_annual(v_soc * 12, s.trimf_brackets);
  update payslips set department_id = e.department_id, job_title = e.job_title, category = e.category, is_cadre = e.is_cadre, tax_parts = e.tax_parts,
    base_salary = e.base_salary, unpaid_days = v_unpaid, base_paid = v_base, seniority_rate = v_sen_rate, seniority = v_sen,
    housing = e.housing_allowance, transport = e.transport_allowance, responsibility = e.responsibility_allowance,
    variable_taxable = v_gain, variable_exempt = v_exempt, gross = v_gross, social_base = v_soc,
    ipres_rg_emp = rg_e, ipres_rg_er = rg_r, ipres_rc_emp = rc_e, ipres_rc_er = rc_r, ipm_emp = ipm_e, ipm_er = ipm_r,
    css_pf = pf, css_at = at, cfce = cf, taxable_annual = tx::bigint, ir = round(v_ir / 12), trimf = round(v_trimf / 12),
    deductions = v_ret, payment_method = e.payment_method,
    net = v_gross - rg_e - rc_e - ipm_e - round(v_ir / 12) - round(v_trimf / 12) - v_ret,
    employer_cost = v_gross + rg_r + rc_r + ipm_r + pf + at + cf
  where id = ps.id;
end $$;

create or replace function refresh_pay_run_totals(p_run uuid) returns void language sql security definer set search_path = public as $$
  update pay_runs set gross = t.g, net = t.n, employer_cost = t.c
  from (select coalesce(sum(gross), 0) g, coalesce(sum(net), 0) n, coalesce(sum(employer_cost), 0) c from payslips where run_id = p_run) t
  where id = p_run
$$;

-- prépare la paie du mois : un bulletin par agent payé par l'établissement (les fonctionnaires sont payés par l'État)
create or replace function prepare_pay_run(p_month date) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v_run uuid; m date := date_trunc('month', p_month)::date; sl record;
begin
  if not has_role('admin','rh') then raise exception 'Réservé aux ressources humaines'; end if;
  select id into v_run from pay_runs where clinic_id = c and month = m;
  if v_run is null then
    insert into pay_runs(clinic_id, month, created_by) values (c, m, auth.uid()) returning id into v_run;
  elsif (select status from pay_runs where id = v_run) <> 'brouillon' then
    raise exception 'La paie de ce mois est déjà validée';
  end if;
  insert into payslips(clinic_id, run_id, employee_id)
  select c, v_run, e.id from employees e
  where e.clinic_id = c and e.contract_type not in ('fonctionnaire','prestataire') and e.base_salary > 0
    and e.hire_date <= (m + interval '1 month - 1 day')::date
    and (e.status = 'actif' or (e.status = 'sorti' and e.exit_date >= m))
  on conflict (run_id, employee_id) do nothing;
  for sl in select id from payslips where run_id = v_run loop perform compute_payslip(sl.id); end loop;
  perform refresh_pay_run_totals(v_run);
  return v_run;
end $$;

create or replace function recompute_payslip(p_slip uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_run uuid;
begin
  if not has_role('admin','rh') then raise exception 'Réservé aux ressources humaines'; end if;
  select run_id into v_run from payslips where id = p_slip and clinic_id = current_clinic_id();
  if v_run is null then raise exception 'Bulletin introuvable'; end if;
  perform compute_payslip(p_slip);
  perform refresh_pay_run_totals(v_run);
end $$;

-- validation : verrouille la paie et passe l'écriture de salaires, ventilée par service
create or replace function validate_pay_run(p_run uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r pay_runs; e uuid; d record; t record; m_end date;
begin
  if not has_role('admin','rh') then raise exception 'Réservé aux ressources humaines'; end if;
  select * into r from pay_runs where id = p_run and clinic_id = c for update;
  if r.id is null then raise exception 'Paie introuvable'; end if;
  if r.status <> 'brouillon' then raise exception 'Paie déjà validée'; end if;
  if not exists (select 1 from payslips where run_id = p_run) then raise exception 'Aucun bulletin dans cette paie'; end if;
  if exists (select 1 from payslips where run_id = p_run and net < 0) then raise exception 'Un bulletin a un net négatif : vérifiez les retenues'; end if;
  m_end := (r.month + interval '1 month - 1 day')::date;
  perform seed_chart_of_accounts(c);
  e := new_entry(c, 'OD', m_end, 'Paie de ' || to_char(r.month, 'MM/YYYY'), 'paie', p_run);
  for d in select department_id, sum(base_paid + seniority + housing) sal, sum(transport + responsibility + variable_taxable + variable_exempt) prim,
                  sum(ipres_rg_er + ipres_rc_er + ipm_er + css_pf + css_at) soc, sum(cfce) cf
           from payslips where run_id = p_run group by department_id loop
    perform add_line(e, c, '661', d.sal, 0, 'Salaires de base, ancienneté, logement', d.department_id, null);
    perform add_line(e, c, '663', d.prim, 0, 'Primes, indemnités, éléments variables', d.department_id, null);
    perform add_line(e, c, '664', d.soc, 0, 'Charges sociales patronales', d.department_id, null);
    perform add_line(e, c, '641', d.cf, 0, 'Contribution forfaitaire (CFCE)', d.department_id, null);
  end loop;
  select sum(net) net, sum(ipres_rg_emp + ipres_rg_er + ipres_rc_emp + ipres_rc_er + ipm_emp + ipm_er + css_pf + css_at) soc,
         sum(ir + trimf + cfce) tax, sum(deductions) ret into t from payslips where run_id = p_run;
  perform add_line(e, c, '421', 0, t.net, 'Salaires nets à payer', null, null);
  perform add_line(e, c, '431', 0, t.soc, 'IPRES, CSS, IPM', null, null);
  perform add_line(e, c, '447', 0, t.tax, 'IR, TRIMF et CFCE retenus', null, null);
  perform add_line(e, c, '471', 0, t.ret, 'Avances et retenues diverses', null, null);
  update journal_entries set status = 'validee' where id = e;
  update pay_runs set status = 'valide', validated_by = auth.uid(), validated_at = now() where id = p_run;
  return e;
end $$;

-- paiement des salaires : une écriture par moyen de paiement
create or replace function pay_pay_run(p_run uuid, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r pay_runs; e uuid; m record;
begin
  if not has_role('admin','rh','comptable') then raise exception 'Réservé aux ressources humaines et à la comptabilité'; end if;
  select * into r from pay_runs where id = p_run and clinic_id = c for update;
  if r.status <> 'valide' then raise exception 'La paie doit être validée avant d''être payée'; end if;
  for m in select coalesce(payment_method, 'virement') method, sum(net) amount from payslips where run_id = p_run and net > 0 group by 1 loop
    e := new_entry(c, treasury_journal(case m.method when 'virement' then 'banque' else m.method end), coalesce(p_date, current_date),
                   'Paiement des salaires de ' || to_char(r.month, 'MM/YYYY') || ' — ' || m.method, 'paiement_paie', null);
    perform add_line(e, c, '421', m.amount, 0, 'Salaires nets', null, null);
    perform add_line(e, c, treasury_account(case m.method when 'virement' then 'banque' else m.method end), 0, m.amount, m.method, null, null);
    update journal_entries set status = 'validee' where id = e;
  end loop;
  update payslips set paid_at = now() where run_id = p_run;
  update pay_runs set status = 'paye', paid_at = now() where id = p_run;
end $$;

-- un bulletin ne se modifie plus après validation
create or replace function payslip_items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select r.status from payslips p join pay_runs r on r.id = p.run_id where p.id = coalesce(new.payslip_id, old.payslip_id)) <> 'brouillon' then
    raise exception 'Paie validée : les éléments variables ne peuvent plus être modifiés';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists payslip_items_guard on payslip_items;
create trigger payslip_items_guard before insert or update or delete on payslip_items for each row execute function payslip_items_guard();

-- l'agent annule lui-même une demande encore en attente
create or replace function cancel_my_leave(p_leave uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update leaves l set status = 'annule' from employees e
  where l.id = p_leave and e.id = l.employee_id and l.status = 'demande' and l.clinic_id = current_clinic_id()
    and (e.profile_id = auth.uid() or has_role('admin','rh'));
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;

-- ================================================================ création d'établissement et sauvegarde
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  perform seed_hospital_departments(v_clinic);
  perform seed_chart_of_accounts(v_clinic);
  insert into payroll_settings(clinic_id) values (v_clinic) on conflict do nothing;
  return v_clinic;
end $$;
insert into payroll_settings(clinic_id) select id from clinics on conflict do nothing;

create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs',
  'maintenance_contracts','equipment','equipment_status_log','maintenance_plans','spare_parts','work_orders','work_order_parts',
  'accounts','fiscal_periods','journal_entries','entry_lines','suppliers','expenses','expense_payments',
  'payroll_settings','employees','leaves','pay_runs','payslips','payslip_items','access_log','audit_log'];
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if not p_table = any(allowed) then raise exception 'Table non sauvegardable : %', p_table; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
  elsif p_table = 'payroll_settings' then
    select coalesce(jsonb_agg(to_jsonb(s)), '[]') into r from payroll_settings s where s.clinic_id = current_clinic_id();
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
      into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  end if;
  return r;
end $$;

-- ================================================================ droits (données salariales : accès strict)
alter table payroll_settings enable row level security;
alter table employees enable row level security;
alter table leaves enable row level security;
alter table pay_runs enable row level security;
alter table payslips enable row level security;
alter table payslip_items enable row level security;
do $$ declare t text; begin
  foreach t in array array['payroll_settings','employees','leaves','pay_runs','payslips','payslip_items'] loop
    execute format('drop policy if exists %I_select on %I', t, t);
    execute format('drop policy if exists %I_write on %I', t, t);
    execute format('drop policy if exists %I_own on %I', t, t);
    execute format('create policy %I_write on %I for all using (clinic_id = current_clinic_id() and has_role(''admin'',''rh'')) with check (clinic_id = current_clinic_id() and has_role(''admin'',''rh''))', t, t);
  end loop;
end $$;
create or replace function my_employee_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from employees where profile_id = auth.uid()
$$;
create or replace function run_released(p_run uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pay_runs where id = p_run and status <> 'brouillon')
$$;
create policy payroll_settings_select on payroll_settings for select using (clinic_id = current_clinic_id() and has_role('admin','rh','comptable','direction'));
create policy employees_select on employees for select using (clinic_id = current_clinic_id() and (has_role('admin','rh','comptable','direction') or profile_id = auth.uid()));
create policy payslips_select on payslips for select using (clinic_id = current_clinic_id() and (has_role('admin','rh','comptable','direction')
  or (employee_id = any(my_employee_ids()) and run_released(run_id))));
create policy pay_runs_select on pay_runs for select using (clinic_id = current_clinic_id() and (has_role('admin','rh','comptable','direction')
  or id in (select run_id from payslips where employee_id = any(my_employee_ids()))));
create policy payslip_items_select on payslip_items for select using (clinic_id = current_clinic_id() and (has_role('admin','rh','comptable','direction')
  or payslip_id in (select id from payslips where employee_id = any(my_employee_ids()))));
create policy leaves_select on leaves for select using (clinic_id = current_clinic_id() and (has_role('admin','rh','direction')
  or employee_id = any(my_employee_ids())));
-- chaque agent peut demander un congé pour lui-même
create policy leaves_own on leaves for insert with check (clinic_id = current_clinic_id() and status = 'demande'
  and employee_id = any(my_employee_ids()));
do $$ declare t text; begin
  foreach t in array array['employees','leaves','pay_runs','payslip_items'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;
grant select, insert, update, delete on payroll_settings, employees, leaves, pay_runs, payslips, payslip_items to authenticated;
revoke execute on function compute_payslip(uuid), refresh_pay_run_totals(uuid) from public, anon, authenticated;
grant execute on function prepare_pay_run(date), recompute_payslip(uuid), validate_pay_run(uuid), pay_pay_run(uuid, date),
  leave_balance(uuid), cancel_my_leave(uuid), my_employee_ids(), run_released(uuid), working_days(date, date), default_tax_parts(text, integer) to authenticated;
