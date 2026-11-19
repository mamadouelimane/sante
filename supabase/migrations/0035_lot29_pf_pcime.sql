-- Lot 29 : planification familiale (visites, méthodes, perdues de vue, couple-années de protection)
-- et prise en charge intégrée des maladies de l'enfant (PCIME, 2 mois à 5 ans).

-- ---------------------------------------------------------------- planification familiale
create table if not exists fp_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  visit_date date not null default current_date,
  kind text not null check (kind in ('nouvelle', 'renouvellement', 'changement', 'arret', 'conseil')),
  method text check (method in ('coc', 'pop', 'dmpa_im', 'dmpa_sc', 'implant_3', 'implant_5', 'diu', 'condom_m', 'condom_f', 'mama', 'collier', 'ligature', 'vasectomie', 'urgence')),
  quantity integer not null default 1 check (quantity >= 0),
  postpartum boolean not null default false,
  side_effects text,
  stop_reason text,
  next_visit date,
  provider_id uuid references profiles(id) on delete set null default auth.uid(),
  notes text,
  created_at timestamptz not null default now(),
  check (kind in ('conseil', 'arret') or method is not null),
  check (visit_date <= current_date)
);
create index if not exists fp_visits_patient on fp_visits(patient_id, visit_date desc);
create index if not exists fp_visits_clinic on fp_visits(clinic_id, visit_date);

-- prochain rendez-vous selon la méthode, si l'agent ne l'a pas fixé
create or replace function fp_visits_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.next_visit is null and new.kind not in ('arret', 'conseil') then
    new.next_visit := new.visit_date + case new.method
      when 'coc' then 28 * greatest(new.quantity, 1) when 'pop' then 28 * greatest(new.quantity, 1)
      when 'dmpa_im' then 91 when 'dmpa_sc' then 91
      when 'implant_3' then 365 when 'implant_5' then 365 when 'diu' then 42
      when 'condom_m' then 30 when 'condom_f' then 30 when 'collier' then 365 when 'mama' then 90
      else null end;
  end if;
  return new;
end $$;
drop trigger if exists fp_visits_before_trg on fp_visits;
create trigger fp_visits_before_trg before insert or update on fp_visits for each row execute function fp_visits_before();
revoke execute on function fp_visits_before() from public, anon, authenticated;

alter table fp_visits enable row level security;
drop policy if exists fp_visits_select on fp_visits;
drop policy if exists fp_visits_write on fp_visits;
drop policy if exists fp_visits_update on fp_visits;
create policy fp_visits_select on fp_visits for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
create policy fp_visits_write on fp_visits for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
create policy fp_visits_update on fp_visits for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')) with check (clinic_id = current_clinic_id());
grant select, insert, update on fp_visits to authenticated;
revoke all on fp_visits from anon;
grant all on fp_visits to service_role;
drop trigger if exists fp_visits_audit on fp_visits;
create trigger fp_visits_audit after insert or update or delete on fp_visits for each row execute function trg_audit();

-- Rapport mensuel : nouvelles utilisatrices et renouvellements par méthode, couple-années de protection (facteurs USAID),
-- perdues de vue (rendez-vous dépassé de plus de 14 jours sans nouvelle visite)
create or replace function fp_report(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (select * from fp_visits where clinic_id = current_clinic_id() and visit_date between p_from and p_to and has_role('admin','medecin','infirmier','direction')),
  f(method, cyp) as (values ('coc', 1/15.0), ('pop', 1/15.0), ('dmpa_im', 0.25), ('dmpa_sc', 0.25), ('implant_3', 2.5), ('implant_5', 3.8), ('diu', 4.6),
                            ('condom_m', 1/120.0), ('condom_f', 1/120.0), ('urgence', 0.05), ('collier', 1.5), ('mama', 0.25), ('ligature', 10), ('vasectomie', 10)),
  last as (select distinct on (patient_id) * from fp_visits where clinic_id = current_clinic_id() order by patient_id, visit_date desc, created_at desc)
  select jsonb_build_object(
    'visites', (select count(*) from v),
    'nouvelles', (select count(*) from v where kind = 'nouvelle'),
    'par_methode', (select coalesce(jsonb_agg(x order by x.method), '[]') from (
        select v.method, count(*) filter (where kind = 'nouvelle') as nouvelles, count(*) filter (where kind in ('renouvellement', 'changement')) as renouvellements,
               sum(v.quantity) as quantite, round(round(sum(v.quantity * coalesce(f.cyp, 0))::numeric, 6), 1) as cap
        from v left join f on f.method = v.method where v.method is not null group by v.method) x),
    'cap', (select round(round(coalesce(sum(v.quantity * f.cyp), 0)::numeric, 6), 1) from v join f on f.method = v.method),
    'post_partum', (select count(*) from v where postpartum),
    'jeunes', (select count(*) from v join patients p on p.id = v.patient_id where extract(year from age(v.visit_date, p.birth_date)) < 25),
    'utilisatrices_actives', (select count(*) from last where kind <> 'arret' and (next_visit is null or next_visit >= current_date - 14)),
    'perdues_de_vue', (select count(*) from last where kind <> 'arret' and next_visit < current_date - 14)
  );
$$;
revoke execute on function fp_report(date, date) from public, anon;
grant execute on function fp_report(date, date) to authenticated;

-- ---------------------------------------------------------------- PCIME
create table if not exists imci_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete set null,
  assessed_at timestamptz not null default now(),
  age_months integer not null check (age_months between 2 and 59),
  weight_kg numeric(4, 1),
  temp numeric(3, 1),
  findings jsonb not null default '{}',
  classifications jsonb not null default '[]',
  severity text not null check (severity in ('rouge', 'jaune', 'vert')),
  referred boolean not null default false,
  assessed_by uuid references profiles(id) on delete set null default auth.uid(),
  follow_up date,
  created_at timestamptz not null default now()
);
create index if not exists imci_patient on imci_assessments(patient_id, assessed_at desc);
create index if not exists imci_clinic on imci_assessments(clinic_id, assessed_at desc);
alter table imci_assessments enable row level security;
drop policy if exists imci_select on imci_assessments;
drop policy if exists imci_write on imci_assessments;
create policy imci_select on imci_assessments for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
create policy imci_write on imci_assessments for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
grant select, insert on imci_assessments to authenticated;
revoke all on imci_assessments from anon;
grant all on imci_assessments to service_role;
drop trigger if exists imci_assessments_audit on imci_assessments;
create trigger imci_assessments_audit after insert or update or delete on imci_assessments for each row execute function trg_audit();

create or replace function imci_report(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select * from imci_assessments where clinic_id = current_clinic_id() and assessed_at >= p_from and assessed_at < p_to + 1 and has_role('admin','medecin','infirmier','direction'))
  select jsonb_build_object(
    'evaluations', (select count(*) from a),
    'rouge', (select count(*) from a where severity = 'rouge'), 'jaune', (select count(*) from a where severity = 'jaune'), 'vert', (select count(*) from a where severity = 'vert'),
    'references', (select count(*) from a where referred),
    'classements', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
        select c->>'label' as label, c->>'color' as color, count(*) n from a, jsonb_array_elements(a.classifications) c group by 1, 2 order by 3 desc limit 15) x)
  );
$$;
revoke execute on function imci_report(date, date) from public, anon;
grant execute on function imci_report(date, date) to authenticated;
