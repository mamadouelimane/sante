-- Lot 110 : urgences et SAMU.
--  * Filières temps-dépendantes chronométrées : sepsis (paquet de la 1re heure, Surviving Sepsis Campaign 2021),
--    AVC (imagerie ≤ 25 min, thrombolyse ≤ 60 min et ≤ 4 h 30 du début), syndrome coronarien (ECG ≤ 10 min,
--    fibrinolyse ≤ 30 min), traumatisé grave (acide tranexamique ≤ 3 h), enfant (signes d'urgence OMS-ETAT).
--  * Verrous : antibiotique après hémocultures (ou justification), thrombolyse impossible sans imagerie, glycémie,
--    NIHSS ni au-delà de 4 h 30, acide tranexamique refusé au-delà de 3 h.
--  * Pré-alerte SAMU : la filière s'ouvre à l'arrivée de l'ambulance.
--  * Saturation (indice type NEDOCS simplifié), attente d'un lit (« boarding »), retours en moins de 72 h, délais cibles
--    de réévaluation par niveau de tri, indicateurs (règle des 4 heures, parti sans soins…).

alter table er_visits add column if not exists decision_at timestamptz;
alter table er_visits add column if not exists revisit_72h boolean not null default false;

create or replace function er_visits_lot110() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.revisit_72h := exists (select 1 from er_visits x where x.patient_id = new.patient_id and x.status = 'sorti' and x.left_at > now() - interval '72 hours');
  elsif new.status = 'sorti' and old.status <> 'sorti' and new.orientation = 'hospitalisation' and new.decision_at is null then
    new.decision_at := now();
  end if;
  return new;
end $$;
drop trigger if exists er_visits_lot110 on er_visits;
create trigger er_visits_lot110 before insert or update on er_visits for each row execute function er_visits_lot110();

-- ---------------------------------------------------------------- filières
create table if not exists er_pathways (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  er_visit_id uuid not null references er_visits(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null check (kind in ('sepsis', 'avc', 'sca', 'trauma', 'etat')),
  activated_at timestamptz not null default now(),
  activated_by uuid references profiles(id) on delete set null default auth.uid(),
  onset_at timestamptz,                         -- début des symptômes / heure de l'accident
  steps jsonb not null default '{}',            -- étape → { at, by, value, note }
  status text not null default 'actif' check (status in ('actif', 'clos')),
  outcome text,
  closed_at timestamptz,
  escalated jsonb not null default '{}',
  source text not null default 'urgences' check (source in ('urgences', 'samu')),
  unique (er_visit_id, kind)
);
select apply_tenant_policies('er_pathways', array['admin', 'medecin', 'infirmier']::staff_role[]);
revoke insert, update, delete on er_pathways from authenticated;

alter table emergency_calls add column if not exists prealert text check (prealert is null or prealert in ('sepsis', 'avc', 'sca', 'trauma', 'etat'));
alter table emergency_calls add column if not exists onset_at timestamptz;

create or replace function er_pathway_activate(p_er uuid, p_kind text, p_onset timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare v er_visits; v_id uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe soignante'; end if;
  select * into v from er_visits where id = p_er and clinic_id = current_clinic_id();
  if v.id is null or v.status = 'sorti' then raise exception 'Passage aux urgences introuvable ou clos'; end if;
  if p_kind in ('avc', 'sca', 'trauma') and p_onset is null then raise exception 'Heure de début des symptômes (ou de l''accident) obligatoire : elle conditionne les traitements'; end if;
  if p_onset > now() then raise exception 'Heure de début dans le futur'; end if;
  insert into er_pathways(clinic_id, er_visit_id, patient_id, kind, onset_at) values (v.clinic_id, v.id, v.patient_id, p_kind, p_onset)
    on conflict (er_visit_id, kind) do nothing returning er_pathways.id into v_id;
  if v_id is null then raise exception 'Filière déjà activée pour ce passage'; end if;
  if v.triage > 2 and p_kind in ('sepsis', 'avc', 'sca', 'trauma') then update er_visits set triage = 2 where id = v.id; end if;
  perform notify_staff(v.clinic_id, array['medecin']::staff_role[], 'critical', 'Urgences : filière ' || upper(p_kind) || ' activée',
    'Chronomètre lancé.', '/urgences/' || v.id, v.patient_id);
  return v_id;
end $$;

-- étape d'une filière : horodatage + garde-fous cliniques
create or replace function er_pathway_step(p_pathway uuid, p_step text, p_value text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare w er_pathways; s jsonb; v_num numeric; mins numeric;
  allowed jsonb := '{"sepsis":["lactate","hemocultures","antibiotiques","remplissage","vasopresseurs","lactate_controle"],
    "avc":["glycemie","imagerie","nihss","thrombolyse","avis_neuro","thrombectomie"],
    "sca":["ecg","troponine","aspirine","avis_cardio","fibrinolyse","angioplastie"],
    "trauma":["abcde","fast","acide_tranexamique","transfusion","scanner","bloc"],
    "etat":["signes_urgence","glycemie","oxygene","bolus","antibiotique","transfert"]}';
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe soignante'; end if;
  select * into w from er_pathways where id = p_pathway and clinic_id = current_clinic_id() for update;
  if w.id is null or w.status <> 'actif' then raise exception 'Filière introuvable ou close'; end if;
  if not (allowed -> w.kind) ? p_step then raise exception 'Étape inconnue pour cette filière'; end if;
  if w.steps ? p_step then raise exception 'Étape déjà tracée'; end if;
  s := w.steps;
  v_num := case when p_value ~ '^\s*[0-9]+([.,][0-9]+)?\s*$' then replace(trim(p_value), ',', '.')::numeric end;
  mins := extract(epoch from (now() - w.onset_at)) / 60;
  -- valeurs obligatoires
  if p_step in ('lactate', 'lactate_controle', 'glycemie', 'nihss') and v_num is null then raise exception 'Saisissez la valeur mesurée'; end if;
  if p_step = 'nihss' and (v_num < 0 or v_num > 42) then raise exception 'NIHSS entre 0 et 42'; end if;
  if p_step = 'remplissage' and coalesce(trim(p_value), '') = '' then raise exception 'Indiquez le volume perfusé (30 ml/kg recommandés si hypotension ou lactate ≥ 4)'; end if;
  if p_step = 'antibiotiques' and coalesce(trim(p_value), '') = '' then raise exception 'Indiquez l''antibiotique administré'; end if;
  -- sepsis : hémocultures avant l'antibiotique, sauf justification
  if p_step = 'antibiotiques' and not s ? 'hemocultures' and coalesce(trim(p_note), '') = '' then
    raise exception 'Prélevez les hémocultures avant l''antibiotique, ou justifiez (prélèvement impossible sans retarder le traitement)';
  end if;
  if p_step = 'vasopresseurs' and not s ? 'remplissage' then raise exception 'Vasopresseurs : tracez d''abord le remplissage vasculaire'; end if;
  -- AVC : thrombolyse
  if p_step = 'thrombolyse' then
    if not (s ? 'imagerie' and s ? 'glycemie' and s ? 'nihss') then raise exception 'Thrombolyse : imagerie cérébrale, glycémie et NIHSS obligatoires avant'; end if;
    if mins > 270 then raise exception 'Thrombolyse impossible : plus de 4 h 30 depuis le début des symptômes (discuter une thrombectomie)'; end if;
    if replace(s -> 'glycemie' ->> 'value', ',', '.')::numeric < 0.5 then raise exception 'Glycémie < 0,5 g/l : corriger l''hypoglycémie, cause possible du déficit'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'Thrombolyse : confirmez l''absence de contre-indication (hémorragie à l''imagerie, TA > 185/110, anticoagulant, chirurgie récente)'; end if;
  end if;
  -- SCA : fibrinolyse
  if p_step = 'fibrinolyse' then
    if not s ? 'ecg' then raise exception 'Fibrinolyse : ECG obligatoire (sus-décalage du segment ST)'; end if;
    if mins > 720 then raise exception 'Fibrinolyse non indiquée au-delà de 12 h du début de la douleur'; end if;
    if coalesce(trim(p_note), '') = '' then raise exception 'Fibrinolyse : confirmez l''absence de contre-indication et l''impossibilité d''une angioplastie dans les 120 min'; end if;
  end if;
  -- traumatisé : acide tranexamique dans les 3 heures (CRASH-2)
  if p_step = 'acide_tranexamique' and mins > 180 then raise exception 'Acide tranexamique non recommandé au-delà de 3 h après le traumatisme (CRASH-2)'; end if;
  if p_step = 'signes_urgence' and coalesce(trim(p_value), '') = '' then raise exception 'Indiquez les signes d''urgence présents (ou « aucun »)'; end if;
  s := s || jsonb_build_object(p_step, jsonb_build_object('at', now(), 'by', auth.uid(), 'value', nullif(trim(p_value), ''), 'note', nullif(trim(p_note), '')));
  update er_pathways set steps = s where id = w.id;
  -- lactate ≥ 4 : alerte (choc septique probable)
  if p_step in ('lactate', 'lactate_controle') and v_num >= 4 then
    perform notify_staff(w.clinic_id, array['medecin']::staff_role[], 'critical', 'Sepsis : lactate ≥ 4 mmol/l', 'Remplissage 30 ml/kg, avis de réanimation.', '/urgences/' || w.er_visit_id, w.patient_id);
  end if;
end $$;

create or replace function er_pathway_close(p_pathway uuid, p_outcome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Clôture réservée au médecin'; end if;
  if coalesce(trim(p_outcome), '') = '' then raise exception 'Indiquez le devenir (orientation, traitement retenu)'; end if;
  update er_pathways set status = 'clos', closed_at = now(), outcome = trim(p_outcome) where id = p_pathway and clinic_id = current_clinic_id() and status = 'actif';
  if not found then raise exception 'Filière introuvable ou déjà close'; end if;
end $$;

-- relances : étape-clé non faite dans le délai cible
create or replace function er_escalate() returns int
language plpgsql security definer set search_path = public as $$
declare w record; n int := 0;
begin
  for w in select p.*, t.step, t.lim, t.label from er_pathways p
      join (values ('sepsis', 'antibiotiques', 60, 'antibiotique non administré'), ('sepsis', 'lactate', 60, 'lactate non dosé'),
                   ('avc', 'imagerie', 25, 'imagerie cérébrale non faite'), ('sca', 'ecg', 10, 'ECG non fait'),
                   ('trauma', 'abcde', 15, 'bilan ABCDE non tracé'), ('etat', 'signes_urgence', 5, 'signes d''urgence non évalués')) t(kind, step, lim, label)
        on t.kind = p.kind
      where p.clinic_id = current_clinic_id() and p.status = 'actif' and not p.steps ? t.step and not p.escalated ? t.step
        and p.activated_at < now() - make_interval(mins => t.lim) loop
    update er_pathways set escalated = escalated || jsonb_build_object(w.step, now()) where id = w.id;
    perform notify_staff(w.clinic_id, array['medecin', 'infirmier']::staff_role[], 'critical', 'Urgences : délai dépassé (' || upper(w.kind) || ')',
      initcap(w.label) || ' après ' || w.lim || ' min.', '/urgences/' || w.er_visit_id, w.patient_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- pré-alerte SAMU : la filière s'ouvre à l'arrivée, chronomètre au début des symptômes
create or replace function emergency_calls_prealert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.er_visit_id is not null and old.er_visit_id is null and new.prealert is not null then
    insert into er_pathways(clinic_id, er_visit_id, patient_id, kind, onset_at, activated_at, activated_by, source)
      select new.clinic_id, v.id, v.patient_id, new.prealert, new.onset_at, now(), auth.uid(), 'samu' from er_visits v where v.id = new.er_visit_id
      on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists emergency_calls_prealert on emergency_calls;
create trigger emergency_calls_prealert after update on emergency_calls for each row execute function emergency_calls_prealert();

create or replace function samu_prealert(p_call uuid, p_kind text, p_onset timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform samu_guard();
  if p_kind is not null and p_kind not in ('sepsis', 'avc', 'sca', 'trauma', 'etat') then raise exception 'Filière inconnue'; end if;
  update emergency_calls set prealert = p_kind, onset_at = p_onset where id = p_call and clinic_id = current_clinic_id() and status not in ('arrive', 'clos', 'annule');
  if not found then raise exception 'Appel introuvable ou clos'; end if;
  if p_kind is not null then
    perform notify_staff(current_clinic_id(), array['medecin', 'infirmier']::staff_role[], 'warn', 'SAMU : pré-alerte ' || upper(p_kind),
      'Patient en route : préparez l''accueil.', '/samu/appel/' || p_call, null);
  end if;
end $$;

-- ---------------------------------------------------------------- saturation et indicateurs
create or replace function er_saturation() returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select * from er_visits where clinic_id = current_clinic_id() and status <> 'sorti'),
  beds as (select count(*) as n from beds b join wards w on w.id = b.ward_id where w.clinic_id = current_clinic_id() and w.kind = 'urgences'),
  x as (select (select count(*) from a) as present, (select count(*) from a where status = 'attente') as waiting,
               (select count(*) from a where decision_at is not null) as boarding, (select count(*) from a where triage <= 2) as critical,
               coalesce((select max(extract(epoch from now() - arrived_at) / 3600) from a where status = 'attente'), 0) as longest_wait_h,
               greatest((select n from beds), 1) as beds)
  select jsonb_build_object('present', present, 'waiting', waiting, 'boarding', boarding, 'critical', critical,
    'longest_wait_h', round(longest_wait_h::numeric, 1), 'beds', beds,
    'index', round((100 * present / beds + 30 * critical + 20 * boarding + 6 * longest_wait_h)::numeric),
    'level', case when 100 * present / beds + 30 * critical + 20 * boarding + 6 * longest_wait_h >= 180 then 'saturation'
                  when 100 * present / beds + 30 * critical + 20 * boarding + 6 * longest_wait_h >= 100 then 'tension' else 'normal' end)
  from x
$$;

create or replace function er_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (select * from er_visits where clinic_id = current_clinic_id() and arrived_at >= p_from and arrived_at < p_to + 1),
  p as (select pw.*, pw.activated_at as t0 from er_pathways pw join v on v.id = pw.er_visit_id),
  st as (select p.kind, k.key as step, extract(epoch from ((k.value ->> 'at')::timestamptz - p.t0)) / 60 as mins from p, jsonb_each(p.steps) k)
  select jsonb_build_object(
    'visits', (select count(*) from v),
    'left', (select count(*) from v where status = 'sorti'),
    'los_median_h', (select percentile_cont(0.5) within group (order by extract(epoch from left_at - arrived_at) / 3600) from v where left_at is not null),
    'within_4h', (select count(*) from v where left_at is not null and left_at <= arrived_at + interval '4 hours'),
    'door_to_doctor_median', (select percentile_cont(0.5) within group (order by extract(epoch from seen_at - arrived_at) / 60) from v where seen_at is not null),
    'lwbs', (select count(*) from v where orientation = 'parti_sans_soins'),
    'revisits', (select count(*) from v where revisit_72h),
    'admitted', (select count(*) from v where orientation = 'hospitalisation'),
    'boarding_median_h', (select percentile_cont(0.5) within group (order by extract(epoch from left_at - decision_at) / 3600) from v where decision_at is not null and left_at is not null),
    'sepsis', (select count(*) from p where kind = 'sepsis'),
    'sepsis_abx_1h', (select count(*) from st where kind = 'sepsis' and step = 'antibiotiques' and mins <= 60),
    'avc', (select count(*) from p where kind = 'avc'),
    'avc_imaging_median', (select percentile_cont(0.5) within group (order by mins) from st where kind = 'avc' and step = 'imagerie'),
    'avc_thrombolysis', (select count(*) from st where kind = 'avc' and step = 'thrombolyse'),
    'avc_dtn_median', (select percentile_cont(0.5) within group (order by mins) from st where kind = 'avc' and step = 'thrombolyse'),
    'sca', (select count(*) from p where kind = 'sca'),
    'sca_ecg_10', (select count(*) from st where kind = 'sca' and step = 'ecg' and mins <= 10),
    'trauma', (select count(*) from p where kind = 'trauma'),
    'trauma_txa', (select count(*) from st where kind = 'trauma' and step = 'acide_tranexamique'),
    'etat', (select count(*) from p where kind = 'etat'),
    'samu_prealert', (select count(*) from p where source = 'samu'))
$$;

grant select on er_pathways to authenticated;
grant all on er_pathways to service_role;
drop trigger if exists er_pathways_audit on er_pathways;
create trigger er_pathways_audit after insert or update or delete on er_pathways for each row execute function trg_audit();
revoke all on function er_pathway_activate(uuid, text, timestamptz), er_pathway_step(uuid, text, text, text), er_pathway_close(uuid, text), er_escalate(),
  samu_prealert(uuid, text, timestamptz), er_saturation(), er_indicators(date, date) from public, anon;
grant execute on function er_pathway_activate(uuid, text, timestamptz), er_pathway_step(uuid, text, text, text), er_pathway_close(uuid, text), er_escalate(),
  samu_prealert(uuid, text, timestamptz), er_saturation(), er_indicators(date, date) to authenticated, service_role;
