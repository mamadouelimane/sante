-- Lot 39 : recherche active des perdus de vue et visites à domicile.
-- Sources : programmes (VIH, TB, diabète…) en retard de visite, planification familiale en retard
-- de renouvellement, rendez-vous manqués non reprogrammés. Chaque relance (appel, SMS, visite à
-- domicile par un agent ou un relais communautaire, « bajenu gox ») est tracée avec son résultat.

create table if not exists tracing_actions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  source text not null check (source in ('programme', 'planification', 'rendez_vous')),
  ref_id uuid,
  method text not null check (method in ('appel', 'sms', 'visite_domicile')),
  status text not null default 'faite' check (status in ('planifiee', 'faite', 'annulee')),
  planned_on date,
  done_at timestamptz,
  outcome text check (outcome in ('joint_revient', 'rdv_pris', 'injoignable', 'absent_domicile', 'refus', 'decede', 'demenage', 'transfere', 'adresse_introuvable', 'autre')),
  next_attempt date,
  agent_name text,
  notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists tracing_actions_patient on tracing_actions(patient_id, created_at desc);
create index if not exists tracing_actions_planned on tracing_actions(clinic_id, planned_on) where status = 'planifiee';
alter table tracing_actions enable row level security;
drop policy if exists tracing_actions_select on tracing_actions;
drop policy if exists tracing_actions_insert on tracing_actions;
drop policy if exists tracing_actions_update on tracing_actions;
create policy tracing_actions_select on tracing_actions for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','direction')
  and exists (select 1 from patients p where p.id = patient_id));
create policy tracing_actions_insert on tracing_actions for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')
  and exists (select 1 from patients p where p.id = patient_id and p.clinic_id = current_clinic_id()));
create policy tracing_actions_update on tracing_actions for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')) with check (clinic_id = current_clinic_id());
grant select, insert, update on tracing_actions to authenticated;
revoke all on tracing_actions from anon;
grant all on tracing_actions to service_role;
drop trigger if exists tracing_actions_audit on tracing_actions;
create trigger tracing_actions_audit after insert or update or delete on tracing_actions for each row execute function trg_audit();

create or replace function tracing_actions_check() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status in ('faite', 'annulee') then raise exception 'Relance close : elle ne se modifie plus'; end if;
  if new.status = 'planifiee' then
    if new.method <> 'visite_domicile' then raise exception 'Seules les visites à domicile se planifient'; end if;
    if new.planned_on is null then raise exception 'Date de visite obligatoire'; end if;
    new.outcome := null; new.done_at := null;
  elsif new.status = 'faite' then
    if new.outcome is null then raise exception 'Indiquez le résultat de la relance'; end if;
    new.done_at := coalesce(new.done_at, now());
    if new.done_at > now() + interval '5 minutes' then raise exception 'Date de relance dans le futur'; end if;
  end if;
  return new;
end $$;
drop trigger if exists tracing_actions_check_trg on tracing_actions;
create trigger tracing_actions_check_trg before insert or update on tracing_actions for each row execute function tracing_actions_check();

-- liste des patients à relancer (retard d'au moins p_min_days jours), avec la dernière relance
create or replace function defaulters(p_min_days integer default 7)
returns table (patient_id uuid, source text, ref_id uuid, label text, due_on date, days_late integer,
               first_name text, last_name text, file_number text, phone text, address text,
               last_action_at timestamptz, last_outcome text, attempts integer, visit_planned date)
-- security invoker : les droits de l'appelant s'appliquent (dossiers protégés, périmètre de service ;
-- l'accueil ne voit ni les programmes ni la planification familiale, seulement les rendez-vous manqués)
language sql stable security invoker set search_path = public as $$
  with prog as (
    select e.patient_id, 'programme'::text src, e.id ref, e.program || coalesce(' n° ' || e.registration_number, '') lbl,
      coalesce((select v.next_visit from program_visits v where v.enrollment_id = e.id order by v.visit_date desc limit 1),
               (select max(v.visit_date) + 90 from program_visits v where v.enrollment_id = e.id), e.enrolled_at + 30) due
    from program_enrollments e where e.clinic_id = current_clinic_id() and e.status = 'actif'
  ), fp as (
    select distinct on (f.patient_id) f.patient_id, 'planification'::text src, f.id ref, 'Planification familiale — ' || coalesce(f.method, '') lbl, f.next_visit due
    from fp_visits f where f.clinic_id = current_clinic_id() and f.next_visit is not null
    order by f.patient_id, f.visit_date desc, f.created_at desc
  ), rdv as (
    select a.patient_id, 'rendez_vous'::text src, a.id ref, 'Rendez-vous manqué' || coalesce(' — ' || a.reason, '') lbl, (a.start_at at time zone 'Africa/Dakar')::date due
    from appointments a where a.clinic_id = current_clinic_id() and a.status = 'absent' and a.start_at > now() - interval '60 days'
      and not exists (select 1 from appointments b where b.patient_id = a.patient_id and b.start_at > a.start_at and b.status in ('prevu', 'arrive', 'vu'))
  ), allx as (select * from prog union all select * from fp union all select * from rdv)
  select x.patient_id, x.src, x.ref, x.lbl, x.due, (current_date - x.due)::int,
    p.first_name, p.last_name, p.file_number, p.phone, p.address,
    t.done_at, t.outcome, coalesce(t.n, 0)::int, t.planned
  from allx x
  join patients p on p.id = x.patient_id and p.deceased_at is null
  left join lateral (
    select max(done_at) filter (where status = 'faite') done_at,
      (array_agg(outcome order by done_at desc) filter (where status = 'faite'))[1] outcome,
      count(*) filter (where status = 'faite') n,
      min(planned_on) filter (where status = 'planifiee') planned
    from tracing_actions ta where ta.patient_id = x.patient_id and ta.source = x.src and ta.ref_id = x.ref
  ) t on true
  where x.due is not null and x.due <= current_date - p_min_days
    -- une sortie définitive constatée lors d'une relance retire le patient de la liste
    and coalesce(t.outcome, '') not in ('decede', 'demenage', 'transfere', 'refus')
    and has_role('admin','medecin','infirmier','accueil','direction')
  order by (current_date - x.due) desc;
$$;
revoke execute on function defaulters(integer) from public, anon;
grant execute on function defaulters(integer) to authenticated;

-- indicateurs : relances des 90 derniers jours et retour aux soins dans les 30 jours suivant la relance
create or replace function tracing_stats(p_days integer default 90)
returns jsonb language sql stable security invoker set search_path = public as $$
  with t as (select * from tracing_actions where clinic_id = current_clinic_id() and status = 'faite' and done_at >= now() - make_interval(days => p_days)),
  back as (
    select t.id from t where exists (select 1 from opd_visits o where o.patient_id = t.patient_id and o.visit_date > t.done_at::date and o.visit_date <= t.done_at::date + 30)
       or exists (select 1 from program_visits v join program_enrollments e on e.id = v.enrollment_id where e.patient_id = t.patient_id and v.visit_date > t.done_at::date and v.visit_date <= t.done_at::date + 30)
       or exists (select 1 from fp_visits f where f.patient_id = t.patient_id and f.visit_date > t.done_at::date and f.visit_date <= t.done_at::date + 30)
       or exists (select 1 from appointments a where a.patient_id = t.patient_id and a.status in ('arrive', 'vu') and a.start_at > t.done_at and a.start_at <= t.done_at + interval '30 days'))
  select jsonb_build_object(
    'relances', (select count(*) from t), 'patients_relances', (select count(distinct patient_id) from t),
    'appels', (select count(*) from t where method = 'appel'), 'sms', (select count(*) from t where method = 'sms'), 'visites', (select count(*) from t where method = 'visite_domicile'),
    'joints', (select count(*) from t where outcome in ('joint_revient', 'rdv_pris')),
    'retours_30j', (select count(distinct t.patient_id) from t join back b on b.id = t.id),
    'visites_planifiees', (select count(*) from tracing_actions where clinic_id = current_clinic_id() and status = 'planifiee'))
  where has_role('admin','medecin','infirmier','accueil','direction');
$$;
revoke execute on function tracing_stats(integer) from public, anon;
grant execute on function tracing_stats(integer) to authenticated;
