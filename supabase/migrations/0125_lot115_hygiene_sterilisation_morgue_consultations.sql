-- Lot 115 : prévention des infections (composantes essentielles de l'OMS), stérilisation, chambre mortuaire, consultations.
--  * Bactéries multirésistantes : détection automatique depuis l'antibiogramme (SARM, BLSE, entérobactéries productrices
--    de carbapénémase, ERV, Acinetobacter résistant à l'imipénème), précautions complémentaires (contact, gouttelettes,
--    air) avec alerte du service et de l'équipe d'hygiène ; détection des cas groupés (≥ 3 en 14 jours dans un service).
--  * Infections associées aux soins liées aux dispositifs (bactériémie sur cathéter central, infection urinaire sur sonde,
--    pneumopathie sous ventilation) : déclaration (critère des 48 h) et taux pour 1 000 jours-dispositif.
--  * Stérilisation : rappel d'un cycle (indicateur biologique non conforme après libération) avec liste des patients
--    exposés et alerte ; chambre mortuaire : risque infectieux et contrôle d'identité à deux ; consultations : délais
--    d'attente, absences aux rendez-vous ; indicateurs.

-- ================================================================ précautions complémentaires et BMR
create table if not exists isolation_precautions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  organism text not null,
  mdro text check (mdro in ('sarm', 'blse', 'epc', 'erv', 'abri', 'clostridioides', 'tuberculose', 'autre')),
  kind text not null check (kind in ('contact', 'gouttelettes', 'air', 'contact_renforce')),
  source text not null default 'manuel' check (source in ('manuel', 'laboratoire')),
  isolate_id uuid references micro_isolates(id) on delete set null,
  ward_kind text,
  started_at timestamptz not null default now(),
  started_by uuid references profiles(id) on delete set null default auth.uid(),
  ended_at timestamptz, end_reason text
);
create unique index if not exists isolation_precautions_open on isolation_precautions(patient_id, mdro) where ended_at is null;
select apply_tenant_policies('isolation_precautions', array['admin', 'medecin', 'infirmier', 'qualite']::staff_role[]);
revoke insert, update, delete on isolation_precautions from authenticated;

create or replace function precaution_open(p_patient uuid, p_organism text, p_mdro text, p_kind text, p_source text, p_isolate uuid, p_ward text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; n int; pt patients;
begin
  select * into pt from patients where id = p_patient;
  insert into isolation_precautions(clinic_id, patient_id, organism, mdro, kind, source, isolate_id, ward_kind)
    values (pt.clinic_id, p_patient, p_organism, p_mdro, p_kind, p_source, p_isolate, p_ward)
    on conflict do nothing returning id into v;
  if v is null then return null; end if;
  perform notify_staff(pt.clinic_id, array['infirmier', 'medecin', 'qualite']::staff_role[], 'warn',
    'Précautions ' || replace(p_kind, '_', ' ') || ' : ' || coalesce(upper(p_mdro), p_organism),
    pt.first_name || ' ' || pt.last_name || ' : chambre seule, tablier et gants, matériel dédié, signalement au transfert.', '/hygiene/precautions', p_patient);
  -- cas groupés : au moins 3 patients porteurs du même micro-organisme dans le même service en 14 jours
  select count(distinct patient_id) into n from isolation_precautions
    where clinic_id = pt.clinic_id and coalesce(mdro, organism) = coalesce(p_mdro, p_organism) and coalesce(ward_kind, '') = coalesce(p_ward, '') and started_at > now() - interval '14 days';
  if n >= 3 then
    perform notify_staff(pt.clinic_id, array['qualite', 'admin', 'direction']::staff_role[], 'critical', 'Suspicion de cas groupés',
      n || ' patients porteurs de ' || coalesce(upper(p_mdro), p_organism) || ' en 14 jours' || coalesce(' (' || p_ward || ')', '') || ' : investigation, renforcement des précautions, dépistage des contacts.', '/hygiene/precautions', null);
  end if;
  return v;
end $$;

create or replace function precaution_manual(p_patient uuid, p_organism text, p_mdro text, p_kind text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'qualite') then raise exception 'Réservé aux soignants et à l''équipe d''hygiène'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if coalesce(trim(p_organism), '') = '' then raise exception 'Précisez le micro-organisme ou la maladie (grippe, rougeole, tuberculose…)'; end if;
  v := precaution_open(p_patient, trim(p_organism), nullif(p_mdro, ''), p_kind, 'manuel', null, null);
  if v is null then raise exception 'Précautions déjà en cours pour ce patient et ce micro-organisme'; end if;
  return v;
end $$;

create or replace function precaution_end(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pr isolation_precautions;
begin
  if not has_role('admin', 'medecin', 'qualite') then raise exception 'Levée des précautions : décision médicale ou de l''équipe d''hygiène'; end if;
  select * into pr from isolation_precautions where id = p_id and clinic_id = current_clinic_id() and ended_at is null;
  if pr.id is null then raise exception 'Précautions introuvables ou levées'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Motif de levée obligatoire (sortie, prélèvements de contrôle négatifs, fin de contagiosité)'; end if;
  if pr.mdro in ('epc', 'erv') and p_reason !~* 'sortie|décès|transfert|deces' then
    raise exception 'BHRe (EPC, ERV) : les précautions sont maintenues pendant tout le séjour (statut de porteur conservé)';
  end if;
  update isolation_precautions set ended_at = now(), end_reason = trim(p_reason) where id = pr.id;
end $$;

-- antibiogramme → BMR
create or replace function micro_susceptibility_mdro() returns trigger language plpgsql security definer set search_path = public as $$
declare i micro_isolates; o text; m text; k text := 'contact';
begin
  if new.result <> 'R' then return null; end if;
  select * into i from micro_isolates where id = new.isolate_id;
  o := lower(i.organism);
  m := case
    when o ~ 'aureus' and new.antibiotic ~* 'oxacilline|méticilline|meticilline|céfoxitine|cefoxitine' then 'sarm'
    when o ~ 'enterococcus' and new.antibiotic ~* 'vancomycine' then 'erv'
    when o ~ 'acinetobacter' and new.antibiotic ~* 'imip|mérop|merop' then 'abri'
    when o ~ 'escherichia|klebsiella|enterobacter|proteus|serratia|citrobacter|salmonella' and new.antibiotic ~* 'imip|mérop|merop|ertap' then 'epc'
    when o ~ 'escherichia|klebsiella|enterobacter|proteus|serratia|citrobacter' and new.antibiotic ~* 'céfotaxime|cefotaxime|ceftriaxone|ceftazidime|céftazidime' then 'blse'
  end;
  if m is null then return null; end if;
  if m in ('epc', 'erv') then k := 'contact_renforce'; end if;
  -- une EPC remplace une BLSE déjà signalée
  perform precaution_open(i.patient_id, i.organism, m, k, 'laboratoire', i.id, i.ward_kind);
  return null;
end $$;
drop trigger if exists micro_susceptibility_mdro on micro_susceptibility;
create trigger micro_susceptibility_mdro after insert on micro_susceptibility for each row execute function micro_susceptibility_mdro();

-- ================================================================ infections associées aux soins
create table if not exists hai_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid not null references admissions(id) on delete cascade,
  kind text not null check (kind in ('bacteriemie_cvc', 'infection_urinaire_sonde', 'pneumopathie_ventilation', 'site_operatoire', 'clostridioides', 'autre')),
  onset_on date not null,
  organism text,
  device_id uuid references invasive_devices(id) on delete set null,
  criteria text not null,
  declared_by uuid references profiles(id) on delete set null default auth.uid(),
  declared_at timestamptz not null default now()
);
select apply_tenant_policies('hai_cases', array['admin', 'medecin', 'qualite']::staff_role[]);
revoke insert, update, delete on hai_cases from authenticated;

create or replace function hai_declare(p_admission uuid, p_kind text, p_onset date, p_organism text, p_device uuid, p_criteria text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a admissions; d invasive_devices; v uuid;
begin
  if not has_role('admin', 'medecin', 'qualite') then raise exception 'Déclaration réservée au médecin ou à l''équipe d''hygiène'; end if;
  select * into a from admissions where id = p_admission and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Séjour introuvable'; end if;
  if p_onset is null or p_onset > current_date then raise exception 'Date de début des signes invalide'; end if;
  if p_onset < (a.admitted_at + interval '48 hours')::date then raise exception 'Infection apparue dans les 48 h de l''admission : non associée aux soins (sauf infection du site opératoire)'; end if;
  if coalesce(length(trim(p_criteria)), 0) < 10 then raise exception 'Décrivez les critères de définition (signes, prélèvements)'; end if;
  if p_kind in ('bacteriemie_cvc', 'infection_urinaire_sonde', 'pneumopathie_ventilation') then
    if p_device is null then raise exception 'Infection liée à un dispositif : désignez le dispositif en place'; end if;
    select * into d from invasive_devices where id = p_device and admission_id = a.id;
    if d.id is null then raise exception 'Dispositif introuvable pour ce séjour'; end if;
    if d.inserted_at > p_onset - interval '2 days' then raise exception 'Le dispositif doit être en place depuis plus de 2 jours avant l''infection'; end if;
  end if;
  insert into hai_cases(clinic_id, patient_id, admission_id, kind, onset_on, organism, device_id, criteria)
    values (a.clinic_id, a.patient_id, a.id, p_kind, p_onset, nullif(trim(p_organism), ''), p_device, trim(p_criteria)) returning id into v;
  perform notify_staff(a.clinic_id, array['qualite']::staff_role[], 'warn', 'Infection associée aux soins déclarée', replace(p_kind, '_', ' ') || coalesce(' à ' || p_organism, ''), '/hygiene/infections', a.patient_id);
  return v;
end $$;

-- ================================================================ stérilisation : rappel de cycle
alter table steril_cycles add column if not exists recalled_at timestamptz;
alter table steril_cycles add column if not exists recall_reason text;

create or replace function steril_recall(p_cycle uuid, p_reason text) returns int
language plpgsql security definer set search_path = public as $$
declare c steril_cycles; u record; n int := 0;
begin
  perform steril_guard();
  select * into c from steril_cycles where id = p_cycle and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Cycle introuvable'; end if;
  if c.status <> 'libere' or c.recalled_at is not null then raise exception 'Seul un cycle libéré, non encore rappelé, peut être rappelé'; end if;
  if coalesce(length(trim(p_reason)), 0) < 10 then raise exception 'Motif du rappel obligatoire (indicateur biologique positif, défaut de l''autoclave…)'; end if;
  update steril_cycles set recalled_at = now(), recall_reason = trim(p_reason), biological = false where id = c.id;
  update steril_sets set status = 'sale' where last_cycle_id = c.id and status = 'sterile';
  for u in select distinct su.patient_id, p.first_name, p.last_name from steril_uses su join patients p on p.id = su.patient_id where su.cycle_id = c.id and su.patient_id is not null loop
    perform notify_staff(c.clinic_id, array['medecin', 'qualite']::staff_role[], 'critical', 'Stérilisation : patient exposé à un cycle rappelé',
      u.first_name || ' ' || u.last_name || ' : surveillance infectieuse, information du patient. Cycle n° ' || c.number, '/sterilisation/rappel/' || c.id, u.patient_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ================================================================ chambre mortuaire
alter table mortuary_stays add column if not exists infectious text;
alter table mortuary_stays add column if not exists identity_checked_by uuid references profiles(id) on delete set null;

create or replace function morgue_check(p_stay uuid, p_infectious text, p_checker uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Droits insuffisants'; end if;
  if p_checker is null or p_checker = auth.uid() then raise exception 'Le contrôle d''identité du défunt se fait à deux : désignez un second agent'; end if;
  update mortuary_stays set infectious = nullif(trim(p_infectious), ''), identity_checked_by = p_checker where id = p_stay and clinic_id = current_clinic_id() and released_at is null;
  if not found then raise exception 'Séjour introuvable ou corps déjà rendu'; end if;
end $$;

create or replace function mortuary_release_lot115() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.released_at is not null and old.released_at is null and new.identity_checked_by is null then
    raise exception 'Restitution impossible : contrôle d''identité du défunt à deux non tracé';
  end if;
  return new;
end $$;
drop trigger if exists mortuary_release_lot115 on mortuary_stays;
create trigger mortuary_release_lot115 before update on mortuary_stays for each row execute function mortuary_release_lot115();

-- ================================================================ indicateurs
create or replace function ipc_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with dev as (select kind, greatest(0, extract(epoch from least(coalesce(removed_at, now()), (p_to + 1)::timestamptz) - greatest(inserted_at, p_from::timestamptz)) / 86400) as days
               from invasive_devices where clinic_id = current_clinic_id() and inserted_at < p_to + 1 and coalesce(removed_at, now()) > p_from),
  h as (select * from hai_cases where clinic_id = current_clinic_id() and onset_on between p_from and p_to),
  hh as (select o.* from hand_hygiene_obs o where o.clinic_id = current_clinic_id() and o.observed_at >= p_from and o.observed_at < p_to + 1),
  sc as (select * from steril_cycles where clinic_id = current_clinic_id() and started_at >= p_from and started_at < p_to + 1)
  select jsonb_build_object(
    'precautions_active', (select count(*) from isolation_precautions where clinic_id = current_clinic_id() and ended_at is null),
    'mdro_new', (select count(*) from isolation_precautions where clinic_id = current_clinic_id() and mdro is not null and started_at >= p_from and started_at < p_to + 1),
    'mdro_by', (select coalesce(jsonb_object_agg(mdro, n), '{}') from (select mdro, count(*) n from isolation_precautions where clinic_id = current_clinic_id() and mdro is not null and started_at >= p_from and started_at < p_to + 1 group by 1) x),
    'cvc_days', (select round(coalesce(sum(days), 0)) from dev where kind = 'cvc'),
    'urinary_days', (select round(coalesce(sum(days), 0)) from dev where kind = 'sonde_urinaire'),
    'vent_days', (select count(*) from icu_days where clinic_id = current_clinic_id() and ventilated and day between p_from and p_to),
    'clabsi', (select count(*) from h where kind = 'bacteriemie_cvc'),
    'cauti', (select count(*) from h where kind = 'infection_urinaire_sonde'),
    'vap', (select count(*) from h where kind = 'pneumopathie_ventilation'),
    'hai', (select count(*) from h),
    'hh_obs', (select count(*) from hh),
    'hh_ok', (select count(*) from hh where action <> 'aucune'),
    'steril_cycles', (select count(*) from sc),
    'steril_rejected', (select count(*) from sc where status = 'rejete'),
    'steril_recalled', (select count(*) from sc where recalled_at is not null))
$$;

create or replace function opd_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (select * from opd_visits where clinic_id = current_clinic_id() and visit_date between p_from and p_to),
  a as (select * from appointments where clinic_id = current_clinic_id() and start_at >= p_from and start_at < p_to + 1)
  select jsonb_build_object(
    'visits', (select count(*) from v where status <> 'annulee'),
    'wait_median', (select percentile_cont(0.5) within group (order by extract(epoch from started_at - created_at) / 60) from v where started_at is not null),
    'wait_over_60', (select count(*) from v where started_at is not null and started_at - created_at > interval '60 minutes'),
    'seen', (select count(*) from v where started_at is not null),
    'duration_median', (select percentile_cont(0.5) within group (order by extract(epoch from ended_at - started_at) / 60) from v where ended_at is not null and started_at is not null),
    'appointments', (select count(*) from a where status <> 'annule'),
    'no_show', (select count(*) from a where status = 'absent'),
    'lead_median_days', (select percentile_cont(0.5) within group (order by extract(epoch from start_at - created_at) / 86400) from a where status <> 'annule'))
$$;

-- ================================================================ droits
grant select on isolation_precautions, hai_cases to authenticated;
grant all on isolation_precautions, hai_cases to service_role;
do $$ declare t text; begin
  foreach t in array array['isolation_precautions', 'hai_cases'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function precaution_open(uuid, text, text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function precaution_manual(uuid, text, text, text), precaution_end(uuid, text), hai_declare(uuid, text, date, text, uuid, text), steril_recall(uuid, text),
  morgue_check(uuid, text, uuid), ipc_indicators(date, date), opd_indicators(date, date) from public, anon;
grant execute on function precaution_manual(uuid, text, text, text), precaution_end(uuid, text), hai_declare(uuid, text, date, text, uuid, text), steril_recall(uuid, text),
  morgue_check(uuid, text, uuid), ipc_indicators(date, date), opd_indicators(date, date) to authenticated, service_role;
