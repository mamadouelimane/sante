-- Lot 114 : cancérologie, santé mentale, rééducation.
--  * Cancérologie (normes ASCO/ONS de sécurité de la chimiothérapie, CTCAE v5) : toxicités gradées par cycle ;
--    grade ≥ 3 → le cycle suivant exige une réduction de dose ou une justification ; neutropénie fébrile → alerte vitale ;
--    doses cumulées maximales (anthracyclines 450 mg/m², bléomycine 400 U) bloquantes ; délais du parcours
--    (diagnostic → RCP → premier traitement, cible 30 jours).
--  * Santé mentale (OMS mhGAP, C-SSRS) : dépistage du risque suicidaire en 6 questions avec niveau de risque et mesures
--    obligatoires ; registre des mesures d'isolement et de contention (décision médicale motivée, alternatives tentées,
--    surveillance toutes les 2 h, durée maximale 12 h pour l'isolement et 6 h pour la contention avant renouvellement).
--  * Rééducation (CIF) : objectifs SMART mesurables et leur atteinte, échelles fonctionnelles (TUG, 6 minutes, EVA,
--    MRC), alerte de risque de chute (TUG > 13,5 s), indicateurs.

-- ================================================================ cancérologie
create table if not exists chemo_toxicities (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  cycle_id uuid not null references chemo_cycles(id) on delete cascade,
  case_id uuid not null references cancer_cases(id) on delete cascade,
  term text not null,
  grade int not null check (grade between 1 and 5),
  action text,
  febrile_neutropenia boolean not null default false,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  recorded_at timestamptz not null default now()
);
select apply_tenant_policies('chemo_toxicities', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on chemo_toxicities from authenticated;

create table if not exists chemo_cumulative_limits (dci text primary key, max_per_m2 numeric not null, unit text not null, note text);
insert into chemo_cumulative_limits values
  ('doxorubicine', 450, 'mg/m²', 'Cardiotoxicité : échographie cardiaque (FEVG) avant et pendant le traitement'),
  ('épirubicine', 900, 'mg/m²', 'Cardiotoxicité'), ('daunorubicine', 550, 'mg/m²', 'Cardiotoxicité'),
  ('bléomycine', 400, 'U', 'Fibrose pulmonaire : épreuves fonctionnelles respiratoires'), ('cisplatine', 600, 'mg/m²', 'Ototoxicité et néphrotoxicité cumulatives')
on conflict do nothing;
grant select on chemo_cumulative_limits to authenticated;
alter table chemo_cycles add column if not exists toxicity_override text;

create or replace function chemo_toxicity(p_cycle uuid, p_term text, p_grade int, p_action text, p_fn boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cy chemo_cycles; c cancer_cases;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into cy from chemo_cycles where id = p_cycle and clinic_id = current_clinic_id();
  if cy.id is null then raise exception 'Cycle introuvable'; end if;
  select * into c from cancer_cases where id = cy.case_id;
  if coalesce(trim(p_term), '') = '' then raise exception 'Précisez la toxicité (terme CTCAE)'; end if;
  if p_grade >= 3 and coalesce(trim(p_action), '') = '' then raise exception 'Toxicité de grade ≥ 3 : précisez la conduite tenue'; end if;
  insert into chemo_toxicities(clinic_id, cycle_id, case_id, term, grade, action, febrile_neutropenia) values (cy.clinic_id, cy.id, cy.case_id, trim(p_term), p_grade, nullif(trim(p_action), ''), coalesce(p_fn, false));
  if coalesce(p_fn, false) then
    perform notify_staff(cy.clinic_id, array['medecin']::staff_role[], 'critical', 'Neutropénie fébrile', 'Urgence : hémocultures et antibiothérapie à large spectre dans l''heure.', '/oncologie/' || cy.case_id, c.patient_id);
  elsif p_grade >= 3 then
    perform notify_staff(cy.clinic_id, array['medecin']::staff_role[], 'warn', 'Chimiothérapie : toxicité de grade ' || p_grade, trim(p_term) || ' : adapter le cycle suivant.', '/oncologie/' || cy.case_id, c.patient_id);
  end if;
end $$;

-- garde-fous du cycle : toxicité grave antérieure, doses cumulées
create or replace function chemo_cycles_lot114() returns trigger language plpgsql security definer set search_path = public as $$
declare g int; d jsonb; lim chemo_cumulative_limits; cum numeric;
begin
  if new.status in ('prescrit') then
    select max(t.grade) into g from chemo_toxicities t join chemo_cycles x on x.id = t.cycle_id
      where t.case_id = new.case_id and x.id <> new.id and x.cycle_no < new.cycle_no;
    if g >= 3 and coalesce(new.reduction_pct, 0) = 0 and coalesce(trim(new.toxicity_override), '') = '' then
      raise exception 'Toxicité de grade % au cycle précédent : réduisez la dose ou justifiez le maintien de la dose pleine', g;
    end if;
    for d in select * from jsonb_array_elements(coalesce(new.doses, '[]')) loop
      select * into lim from chemo_cumulative_limits where dci = lower(d ->> 'dci');
      if lim.dci is not null and new.bsa > 0 then
        select coalesce(sum((e ->> 'dose_mg')::numeric / nullif(x.bsa, 0)), 0) into cum
          from chemo_cycles x, jsonb_array_elements(x.doses) e
          where x.case_id = new.case_id and x.id <> new.id and x.status in ('valide_pharmacie', 'administre') and lower(e ->> 'dci') = lim.dci;
        cum := cum + (d ->> 'dose_mg')::numeric / new.bsa;
        if cum > lim.max_per_m2 then
          raise exception '% : dose cumulée % % au-delà du maximum de % % (%)', d ->> 'dci', round(cum), lim.unit, lim.max_per_m2, lim.unit, lim.note;
        end if;
      end if;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists chemo_cycles_lot114 on chemo_cycles;
create trigger chemo_cycles_lot114 before insert or update on chemo_cycles for each row execute function chemo_cycles_lot114();

create or replace function prescribe_cycle(p_case uuid, p_protocol uuid, p_cycle int, p_date date, p_weight numeric, p_height numeric, p_reduction int, p_neutro numeric, p_platelets int, p_note text, p_override text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('gravity.tox_override', coalesce(trim(p_override), ''), true);
  return prescribe_cycle(p_case, p_protocol, p_cycle, p_date, p_weight, p_height, p_reduction, p_neutro, p_platelets, p_note);
end $$;

create or replace function chemo_cycles_override() returns trigger language plpgsql as $$
begin
  new.toxicity_override := coalesce(new.toxicity_override, nullif(current_setting('gravity.tox_override', true), ''));
  return new;
end $$;
drop trigger if exists chemo_cycles_a_override on chemo_cycles;
create trigger chemo_cycles_a_override before insert or update on chemo_cycles for each row execute function chemo_cycles_override();

create or replace function onco_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (select * from cancer_cases where clinic_id = current_clinic_id() and diagnosed_on between p_from and p_to),
  f as (select c.id, c.diagnosed_on, (select min(held_on) from tumor_boards b where b.case_id = c.id) as rcp,
               (select min(planned_on) from chemo_cycles y where y.case_id = c.id and y.status = 'administre') as first_tx from c),
  y as (select * from chemo_cycles where clinic_id = current_clinic_id() and planned_on between p_from and p_to),
  t as (select t.* from chemo_toxicities t join y on y.id = t.cycle_id)
  select jsonb_build_object(
    'cases', (select count(*) from c),
    'with_rcp', (select count(*) from f where rcp is not null),
    'rcp_before_tx', (select count(*) from f where first_tx is not null and rcp <= first_tx),
    'treated', (select count(*) from f where first_tx is not null),
    'dx_to_tx_median', (select percentile_cont(0.5) within group (order by first_tx - diagnosed_on) from f where first_tx is not null),
    'within_30', (select count(*) from f where first_tx is not null and first_tx - diagnosed_on <= 30),
    'cycles', (select count(*) from y),
    'delayed', (select count(*) from y where status = 'reporte'),
    'reduced', (select count(*) from y where reduction_pct > 0),
    'tox3', (select count(distinct cycle_id) from t where grade >= 3),
    'fn', (select count(*) from t where febrile_neutropenia),
    'tox_deaths', (select count(*) from t where grade = 5))
$$;

-- ================================================================ santé mentale : C-SSRS, isolement et contention
alter table mh_assessments drop constraint if exists mh_assessments_tool_check;
alter table mh_assessments add constraint mh_assessments_tool_check check (tool in ('phq9', 'gad7', 'cssrs'));
alter table mh_assessments add column if not exists risk_level text check (risk_level in ('faible', 'modere', 'eleve'));

create or replace function record_cssrs(p_patient uuid, p_answers boolean[], p_measures text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare lvl text; v uuid; s int;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if coalesce(array_length(p_answers, 1), 0) <> 6 then raise exception 'Répondez aux 6 questions du dépistage'; end if;
  -- C-SSRS (version dépistage) : 1 désir de mort, 2 idées suicidaires, 3 méthode, 4 intention, 5 plan, 6 comportement suicidaire (3 derniers mois)
  lvl := case when p_answers[4] or p_answers[5] or p_answers[6] then 'eleve' when p_answers[3] then 'modere' when p_answers[1] or p_answers[2] then 'faible' else null end;
  if lvl = 'eleve' and coalesce(length(trim(p_measures)), 0) < 10 then
    raise exception 'Risque suicidaire élevé : décrivez les mesures immédiates (surveillance constante, retrait des moyens létaux, avis psychiatrique)'; end if;
  if lvl = 'modere' and coalesce(length(trim(p_measures)), 0) < 5 then raise exception 'Risque modéré : précisez le plan de sécurité'; end if;
  select count(*) into s from unnest(p_answers) x where x;
  insert into mh_assessments(clinic_id, patient_id, tool, items, score, severity, suicide_risk, safety_plan, risk_level)
    values (current_clinic_id(), p_patient, 'cssrs', (select array_agg(case when x then 1 else 0 end) from unnest(p_answers) x), s, coalesce(lvl, 'aucun'), lvl is not null, nullif(trim(p_measures), ''), lvl)
    returning id into v;
  perform log_access(p_patient, 'sante_mentale', v::text);
  if lvl = 'eleve' then
    perform notify_staff(current_clinic_id(), array['medecin']::staff_role[], 'critical', 'Risque suicidaire ÉLEVÉ', 'Évaluation psychiatrique immédiate, surveillance constante.', '/sante-mentale', p_patient);
  end if;
  return jsonb_build_object('id', v, 'level', coalesce(lvl, 'aucun'));
end $$;

create table if not exists mh_restraints (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null check (kind in ('isolement', 'contention')),
  reason text not null,
  alternatives text not null,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  renewals int not null default 0,
  prescribed_by uuid references profiles(id) on delete set null default auth.uid(),
  ended_at timestamptz, end_note text
);
create table if not exists mh_restraint_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  restraint_id uuid not null references mh_restraints(id) on delete cascade,
  checked_at timestamptz not null default now(),
  observations text not null,
  needs_met boolean not null,
  by_user uuid references profiles(id) on delete set null default auth.uid()
);
select apply_tenant_policies('mh_restraints', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('mh_restraint_checks', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on mh_restraints, mh_restraint_checks from authenticated;

create or replace function mh_restraint_start(p_patient uuid, p_kind text, p_reason text, p_alternatives text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Mesure d''isolement ou de contention : décision médicale obligatoire'; end if;
  if p_kind not in ('isolement', 'contention') then raise exception 'Mesure inconnue'; end if;
  if coalesce(length(trim(p_reason)), 0) < 15 then raise exception 'Motivez la décision (danger imminent pour le patient ou autrui)'; end if;
  if coalesce(length(trim(p_alternatives)), 0) < 10 then raise exception 'Dernier recours : décrivez les alternatives tentées (apaisement, entretien, traitement)'; end if;
  if exists (select 1 from mh_restraints where patient_id = p_patient and kind = p_kind and ended_at is null) then raise exception 'Mesure déjà en cours'; end if;
  insert into mh_restraints(clinic_id, patient_id, kind, reason, alternatives, expires_at)
    values (current_clinic_id(), p_patient, p_kind, trim(p_reason), trim(p_alternatives), now() + case p_kind when 'isolement' then interval '12 hours' else interval '6 hours' end)
    returning id into v;
  return v;
end $$;

create or replace function mh_restraint_check(p_id uuid, p_obs text, p_needs boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r mh_restraints;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into r from mh_restraints where id = p_id and clinic_id = current_clinic_id() and ended_at is null;
  if r.id is null then raise exception 'Mesure introuvable ou levée'; end if;
  if coalesce(trim(p_obs), '') = '' then raise exception 'Décrivez l''état du patient (constantes, comportement, peau sous les liens)'; end if;
  insert into mh_restraint_checks(clinic_id, restraint_id, observations, needs_met) values (r.clinic_id, r.id, trim(p_obs), coalesce(p_needs, false));
end $$;

create or replace function mh_restraint_renew(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r mh_restraints;
begin
  if not has_role('admin', 'medecin') then raise exception 'Renouvellement par un médecin après examen'; end if;
  select * into r from mh_restraints where id = p_id and clinic_id = current_clinic_id() and ended_at is null;
  if r.id is null then raise exception 'Mesure introuvable ou levée'; end if;
  if coalesce(length(trim(p_reason)), 0) < 15 then raise exception 'Motivez le renouvellement après réévaluation'; end if;
  update mh_restraints set expires_at = now() + case r.kind when 'isolement' then interval '12 hours' else interval '6 hours' end, renewals = renewals + 1,
    reason = reason || E'\n[renouvellement ' || to_char(now(), 'DD/MM HH24:MI') || '] ' || trim(p_reason) where id = r.id;
  if (r.kind = 'isolement' and now() - r.started_at > interval '48 hours') or (r.kind = 'contention' and now() - r.started_at > interval '24 hours') then
    perform notify_staff(r.clinic_id, array['admin', 'direction']::staff_role[], 'warn', 'Mesure prolongée : information de l''autorité de contrôle',
      initcap(r.kind) || ' au-delà de ' || case r.kind when 'isolement' then '48 h' else '24 h' end || ' : le juge ou l''autorité de tutelle doit être informé.', '/sante-mentale/contention', r.patient_id);
  end if;
end $$;

create or replace function mh_restraint_end(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  update mh_restraints set ended_at = now(), end_note = nullif(trim(p_note), '') where id = p_id and clinic_id = current_clinic_id() and ended_at is null;
  if not found then raise exception 'Mesure introuvable ou déjà levée'; end if;
end $$;

-- relances : surveillance non faite depuis 2 h, mesure expirée non renouvelée
create or replace function mh_escalate() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select m.*, (select max(checked_at) from mh_restraint_checks c where c.restraint_id = m.id) as last_check from mh_restraints m
           where m.clinic_id = current_clinic_id() and m.ended_at is null loop
    if coalesce(r.last_check, r.started_at) < now() - interval '2 hours' then
      perform notify_staff(r.clinic_id, array['infirmier']::staff_role[], 'critical', 'Contention / isolement : surveillance en retard', 'Dernière surveillance il y a plus de 2 h.', '/sante-mentale/contention', r.patient_id);
      n := n + 1;
    end if;
    if r.expires_at < now() then
      perform notify_staff(r.clinic_id, array['medecin']::staff_role[], 'critical', 'Contention / isolement : décision expirée', 'Lever la mesure ou la renouveler après examen médical.', '/sante-mentale/contention', r.patient_id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ================================================================ rééducation
create table if not exists rehab_goals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  plan_id uuid not null references rehab_plans(id) on delete cascade,
  domain text not null check (domain in ('fonction', 'activite', 'participation', 'environnement')),
  goal text not null,
  measure text not null,
  baseline text, target text not null,
  due_on date not null,
  status text not null default 'en_cours' check (status in ('en_cours', 'atteint', 'partiel', 'non_atteint', 'abandonne')),
  result text, reviewed_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists rehab_measures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  plan_id uuid not null references rehab_plans(id) on delete cascade,
  scale text not null check (scale in ('tug', 'tm6', 'eva', 'mrc', 'berg')),
  value numeric not null,
  measured_at timestamptz not null default now(),
  by_user uuid references profiles(id) on delete set null default auth.uid()
);
select apply_tenant_policies('rehab_goals', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('rehab_measures', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on rehab_goals, rehab_measures from authenticated;

create or replace function rehab_goal_add(p_plan uuid, p_domain text, p_goal text, p_measure text, p_baseline text, p_target text, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de rééducation'; end if;
  if not exists (select 1 from rehab_plans where id = p_plan and clinic_id = current_clinic_id()) then raise exception 'Projet de rééducation introuvable'; end if;
  if coalesce(trim(p_goal), '') = '' or coalesce(trim(p_measure), '') = '' or coalesce(trim(p_target), '') = '' then
    raise exception 'Objectif SMART : précisez l''objectif, l''indicateur mesuré et la cible chiffrée'; end if;
  if p_due is null or p_due <= current_date then raise exception 'Fixez une échéance future'; end if;
  insert into rehab_goals(clinic_id, plan_id, domain, goal, measure, baseline, target, due_on) values (current_clinic_id(), p_plan, p_domain, trim(p_goal), trim(p_measure), nullif(trim(p_baseline), ''), trim(p_target), p_due)
    returning id into v;
  return v;
end $$;

create or replace function rehab_goal_review(p_goal uuid, p_status text, p_result text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de rééducation'; end if;
  if p_status not in ('atteint', 'partiel', 'non_atteint', 'abandonne') then raise exception 'Statut inconnu'; end if;
  if coalesce(trim(p_result), '') = '' then raise exception 'Indiquez la valeur obtenue'; end if;
  update rehab_goals set status = p_status, result = trim(p_result), reviewed_at = now() where id = p_goal and clinic_id = current_clinic_id();
  if not found then raise exception 'Objectif introuvable'; end if;
end $$;

create or replace function rehab_measure(p_plan uuid, p_scale text, p_value numeric) returns void
language plpgsql security definer set search_path = public as $$
declare pl rehab_plans;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de rééducation'; end if;
  select * into pl from rehab_plans where id = p_plan and clinic_id = current_clinic_id();
  if pl.id is null then raise exception 'Projet introuvable'; end if;
  if p_value is null or p_value < 0 then raise exception 'Valeur invalide'; end if;
  if p_scale = 'eva' and p_value > 10 then raise exception 'EVA de 0 à 10'; end if;
  if p_scale = 'mrc' and p_value > 5 then raise exception 'Score MRC de 0 à 5'; end if;
  if p_scale = 'berg' and p_value > 56 then raise exception 'Échelle de Berg de 0 à 56'; end if;
  insert into rehab_measures(clinic_id, plan_id, scale, value) values (pl.clinic_id, pl.id, p_scale, p_value);
  if (p_scale = 'tug' and p_value > 13.5) or (p_scale = 'berg' and p_value < 45) then
    perform notify_staff(pl.clinic_id, array['infirmier']::staff_role[], 'warn', 'Rééducation : risque de chute élevé',
      case when p_scale = 'tug' then 'Timed Up and Go ' || p_value || ' s (> 13,5 s)' else 'Berg ' || p_value || ' (< 45)' end || ' : mesures de prévention des chutes.', '/reeducation/' || pl.id, pl.patient_id);
  end if;
end $$;

create or replace function mh_rehab_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cssrs', (select count(*) from mh_assessments where clinic_id = current_clinic_id() and tool = 'cssrs' and assessed_at >= p_from and assessed_at < p_to + 1),
    'cssrs_high', (select count(*) from mh_assessments where clinic_id = current_clinic_id() and tool = 'cssrs' and risk_level = 'eleve' and assessed_at >= p_from and assessed_at < p_to + 1),
    'restraints', (select count(*) from mh_restraints where clinic_id = current_clinic_id() and started_at >= p_from and started_at < p_to + 1),
    'restraint_hours', (select round(coalesce(sum(extract(epoch from coalesce(ended_at, now()) - started_at) / 3600), 0)::numeric, 1) from mh_restraints where clinic_id = current_clinic_id() and started_at >= p_from and started_at < p_to + 1),
    'goals', (select count(*) from rehab_goals where clinic_id = current_clinic_id() and due_on between p_from and p_to + 90),
    'goals_met', (select count(*) from rehab_goals where clinic_id = current_clinic_id() and status = 'atteint' and reviewed_at >= p_from),
    'goals_reviewed', (select count(*) from rehab_goals where clinic_id = current_clinic_id() and status <> 'en_cours' and reviewed_at >= p_from),
    'fall_risk', (select count(*) from rehab_measures where clinic_id = current_clinic_id() and ((scale = 'tug' and value > 13.5) or (scale = 'berg' and value < 45)) and measured_at >= p_from))
$$;

-- ================================================================ droits
grant select on chemo_toxicities, mh_restraints, mh_restraint_checks, rehab_goals, rehab_measures to authenticated;
grant all on chemo_toxicities, mh_restraints, mh_restraint_checks, rehab_goals, rehab_measures, chemo_cumulative_limits to service_role;
do $$ declare t text; begin
  foreach t in array array['chemo_toxicities', 'mh_restraints', 'mh_restraint_checks', 'rehab_goals', 'rehab_measures'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function chemo_toxicity(uuid, text, int, text, boolean), prescribe_cycle(uuid, uuid, int, date, numeric, numeric, int, numeric, int, text, text), onco_indicators(date, date), record_cssrs(uuid, boolean[], text),
  mh_restraint_start(uuid, text, text, text), mh_restraint_check(uuid, text, boolean), mh_restraint_renew(uuid, text), mh_restraint_end(uuid, text), mh_escalate(),
  rehab_goal_add(uuid, text, text, text, text, text, date), rehab_goal_review(uuid, text, text), rehab_measure(uuid, text, numeric), mh_rehab_indicators(date, date) from public, anon;
grant execute on function chemo_toxicity(uuid, text, int, text, boolean), prescribe_cycle(uuid, uuid, int, date, numeric, numeric, int, numeric, int, text, text), onco_indicators(date, date), record_cssrs(uuid, boolean[], text),
  mh_restraint_start(uuid, text, text, text), mh_restraint_check(uuid, text, boolean), mh_restraint_renew(uuid, text), mh_restraint_end(uuid, text), mh_escalate(),
  rehab_goal_add(uuid, text, text, text, text, text, date), rehab_goal_review(uuid, text, text), rehab_measure(uuid, text, numeric), mh_rehab_indicators(date, date) to authenticated, service_role;
