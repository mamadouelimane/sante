-- Lot 107 : imagerie et IRM.
--  * Questionnaire de sécurité IRM (manuel ACR 2024) : un implant à risque ou inconnu bloque l'examen tant qu'un
--    radiologue n'a pas décidé.
--  * Produits de contraste : fonction rénale récente (DFG CKD-EPI 2021 depuis la créatinine du laboratoire), allergie,
--    metformine ; produit, dose et lot tracés ; réaction ajoutée aux allergies du patient.
--  * Protocole fixé par le radiologue (scanner, IRM) avant le rendez-vous ; planification par appareil.
--  * Comptes rendus structurés (BI-RADS, TI-RADS, PI-RADS, LI-RADS, Lung-RADS, O-RADS) et suivi des recommandations.
--  * Résultat critique en boucle fermée ; registre des doses (CTDIvol, PDL, PDS) comparées aux niveaux de référence ;
--    double lecture et revue par les pairs (score RADPEER).

-- ---------------------------------------------------------------- catalogue, appareils
alter table imaging_exams add column if not exists contrast text not null default 'aucun';
alter table imaging_exams drop constraint if exists imaging_exams_contrast_check;
alter table imaging_exams add constraint imaging_exams_contrast_check check (contrast in ('aucun', 'iode', 'gadolinium', 'gadolinium_possible'));
alter table imaging_exams add column if not exists duration_min int not null default 15 check (duration_min between 5 and 240);
update imaging_exams set contrast = 'iode' where contrast = 'aucun' and name ~* 'avec injection|angio|uroscanner';
update imaging_exams set contrast = 'gadolinium_possible' where contrast = 'aucun' and modality = 'irm';
update imaging_exams set duration_min = case modality when 'irm' then 30 when 'scanner' then 15 when 'echographie' then 20 when 'mammographie' then 15 else 10 end where duration_min = 15;

create table if not exists imaging_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null,
  modality text not null,
  room text,
  opens time not null default '08:00', closes time not null default '18:00',
  active boolean not null default true,
  unique (clinic_id, name)
);
select apply_tenant_policies('imaging_devices', array['admin', 'imagerie']::staff_role[]);

alter table imaging_orders add column if not exists device_id uuid references imaging_devices(id) on delete set null;
alter table imaging_orders add column if not exists duration_min int;
alter table imaging_orders add column if not exists protocol text;
alter table imaging_orders add column if not exists protocoled_by uuid references profiles(id) on delete set null;
alter table imaging_orders add column if not exists protocoled_at timestamptz;
alter table imaging_orders add column if not exists contrast_used boolean not null default false;
alter table imaging_orders add column if not exists contrast_product text;
alter table imaging_orders add column if not exists contrast_dose text;
alter table imaging_orders add column if not exists contrast_lot text;
alter table imaging_orders add column if not exists egfr numeric;
alter table imaging_orders add column if not exists egfr_on date;
alter table imaging_orders add column if not exists contrast_override text;
alter table imaging_orders add column if not exists contrast_reaction text;
alter table imaging_orders add column if not exists ctdivol numeric;
alter table imaging_orders add column if not exists dlp numeric;
alter table imaging_orders add column if not exists dap numeric;
alter table imaging_orders add column if not exists rads_system text;
alter table imaging_orders add column if not exists rads_category text;
alter table imaging_orders add column if not exists recommendation text;
alter table imaging_orders add column if not exists followup_months int check (followup_months between 0 and 60);

-- ---------------------------------------------------------------- DFG (CKD-EPI 2021, sans coefficient ethnique) depuis la dernière créatinine
create or replace function egfr_latest(p_patient uuid) returns table(egfr numeric, measured_on date)
language sql stable security definer set search_path = public as $$
  with c as (
    select v.value_num as scr, v.recorded_at from lab_result_values v
    where v.patient_id = p_patient and v.parameter ilike 'créatinine%' and v.value_num is not null and v.status in ('valide_bio', 'auto')
    order by v.recorded_at desc limit 1),
  p as (select sex, birth_date from patients where id = p_patient)
  select round(142 * power(least(scr / 88.4 / k, 1), a) * power(greatest(scr / 88.4 / k, 1), -1.2) * power(0.9938, extract(year from age(c.recorded_at, p.birth_date))) * f)::numeric,
         c.recorded_at::date
  from c, p, lateral (select case when p.sex = 'F' then 0.7 else 0.9 end as k, case when p.sex = 'F' then -0.241 else -0.302 end as a, case when p.sex = 'F' then 1.012 else 1 end as f) x
  where p.birth_date is not null
$$;

-- ---------------------------------------------------------------- 1. sécurité IRM
create table if not exists mri_screenings (
  order_id uuid primary key references imaging_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  items jsonb not null,                           -- question → oui / non / ne_sait_pas
  implant_details text,
  weight_kg numeric,
  risk boolean not null default false,            -- au moins un élément à risque ou inconnu
  result text not null check (result in ('apte', 'a_valider', 'apte_sous_conditions', 'contre_indication')),
  decided_by uuid references profiles(id) on delete set null, decided_at timestamptz, decision_note text,
  patient_signed boolean not null default false,
  screened_by uuid references profiles(id) on delete set null default auth.uid(),
  screened_at timestamptz not null default now()
);
select apply_tenant_policies('mri_screenings', array['admin', 'imagerie', 'medecin', 'infirmier']::staff_role[]);

create or replace function mri_screen(p_order uuid, p_items jsonb, p_details text, p_weight numeric, p_signed boolean) returns text
language plpgsql security definer set search_path = public as $$
declare o imaging_orders; risky boolean; res text;
  hard text[] := array['stimulateur', 'defibrillateur', 'implant_cochleaire', 'neurostimulateur', 'clip_anevrisme', 'metal_oeil', 'pompe', 'eclats_metalliques', 'valve_cardiaque', 'stent_recent', 'autre_implant'];
begin
  if not has_role('admin', 'imagerie', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe d''imagerie'; end if;
  select * into o from imaging_orders where id = p_order and clinic_id = current_clinic_id();
  if o.id is null or o.modality <> 'irm' then raise exception 'Questionnaire réservé aux examens d''IRM'; end if;
  if o.status in ('realisee', 'validee', 'annulee') then raise exception 'Examen déjà réalisé ou annulé'; end if;
  if not p_signed then raise exception 'Le questionnaire doit être relu et signé par le patient (ou son représentant)'; end if;
  if exists (select 1 from jsonb_each_text(p_items) j where j.value not in ('oui', 'non', 'ne_sait_pas')) or (select count(*) from jsonb_each(p_items)) < 10 then
    raise exception 'Répondez à toutes les questions'; end if;
  risky := exists (select 1 from jsonb_each_text(p_items) j where j.key = any(hard) and j.value in ('oui', 'ne_sait_pas'));
  if risky and coalesce(trim(p_details), '') = '' then raise exception 'Implant présent ou inconnu : précisez le type, la marque et la date de pose'; end if;
  res := case when risky then 'a_valider' else 'apte' end;
  insert into mri_screenings(clinic_id, order_id, items, implant_details, weight_kg, risk, result, patient_signed)
    values (o.clinic_id, o.id, p_items, nullif(trim(p_details), ''), p_weight, risky, res, true)
    on conflict (order_id) do update set items = excluded.items, implant_details = excluded.implant_details, weight_kg = excluded.weight_kg, risk = excluded.risk,
      result = excluded.result, decided_by = null, decided_at = null, decision_note = null, patient_signed = true, screened_by = auth.uid(), screened_at = now();
  if risky then
    perform notify_staff(o.clinic_id, array['medecin']::staff_role[], 'warn', 'IRM : avis du radiologue requis', o.exam_name || ' : implant à risque ou inconnu déclaré.', '/imagerie/' || o.id, o.patient_id);
  end if;
  return res;
end $$;

create or replace function mri_decide(p_order uuid, p_result text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Décision réservée au radiologue'; end if;
  if p_result not in ('apte', 'apte_sous_conditions', 'contre_indication') then raise exception 'Décision inconnue'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Motivez la décision (conditions d''examen : champ magnétique, SAR, programmation du dispositif…)'; end if;
  update mri_screenings set result = p_result, decided_by = auth.uid(), decided_at = now(), decision_note = trim(p_note)
  where order_id = p_order and clinic_id = current_clinic_id();
  if not found then raise exception 'Questionnaire non rempli'; end if;
end $$;

-- ---------------------------------------------------------------- 2. résultats critiques en boucle fermée, suivis, relectures
create table if not exists imaging_critical_calls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references imaging_orders(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  detail text not null,
  detected_at timestamptz not null default now(),
  called_at timestamptz, called_by uuid references profiles(id) on delete set null,
  recipient text, read_back boolean, note text, escalated_at timestamptz,
  status text not null default 'a_appeler' check (status in ('a_appeler', 'appele', 'injoignable'))
);
create table if not exists imaging_followups (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references imaging_orders(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  recommendation text not null,
  due_on date not null,
  status text not null default 'a_programmer' check (status in ('a_programmer', 'programme', 'fait', 'non_necessaire')),
  linked_order_id uuid references imaging_orders(id) on delete set null,
  note text,
  relanced_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists imaging_peer_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references imaging_orders(id) on delete cascade,
  reviewer uuid not null references profiles(id) on delete cascade default auth.uid(),
  score text not null check (score in ('1', '2a', '2b', '3a', '3b', '4a', '4b')),   -- RADPEER (b = cliniquement significatif)
  comment text,
  reviewed_at timestamptz not null default now(),
  unique (order_id, reviewer)
);
create table if not exists imaging_drl (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  exam_pattern text not null,
  metric text not null check (metric in ('ctdivol', 'dlp', 'dap')),
  value numeric not null,
  unit text not null,
  source text,
  unique (clinic_id, exam_pattern, metric)
);
select apply_tenant_policies('imaging_critical_calls', array['admin', 'imagerie', 'medecin']::staff_role[]);
select apply_tenant_policies('imaging_followups', array['admin', 'imagerie', 'medecin']::staff_role[]);
select apply_tenant_policies('imaging_peer_reviews', array['admin', 'medecin']::staff_role[]);
select apply_tenant_policies('imaging_drl', array['admin', 'imagerie']::staff_role[]);

-- garde-fous supplémentaires de la demande d'imagerie
create or replace function imaging_orders_safety() returns trigger language plpgsql security definer set search_path = public as $$
declare scr mri_screenings; ex imaging_exams; pt patients; g record; clash int;
begin
  select * into ex from imaging_exams where id = new.exam_id;
  if tg_op = 'INSERT' then
    new.duration_min := coalesce(new.duration_min, ex.duration_min, 15);
    return new;
  end if;
  -- protocole du radiologue avant le rendez-vous en scanner et IRM
  if new.status = 'planifiee' and old.status = 'demandee' and new.modality in ('scanner', 'irm') and coalesce(trim(new.protocol), '') = '' then
    raise exception 'Scanner ou IRM : le radiologue doit fixer le protocole avant le rendez-vous';
  end if;
  -- un appareil ne fait qu'un examen à la fois
  if new.status = 'planifiee' and new.device_id is not null and new.scheduled_at is not null then
    select count(*) into clash from imaging_orders x where x.device_id = new.device_id and x.id <> new.id and x.status in ('planifiee')
      and tstzrange(x.scheduled_at, x.scheduled_at + make_interval(mins => coalesce(x.duration_min, 15))) && tstzrange(new.scheduled_at, new.scheduled_at + make_interval(mins => coalesce(new.duration_min, 15)));
    if clash > 0 then raise exception 'L''appareil est déjà réservé sur ce créneau'; end if;
  end if;
  if new.status in ('realisee', 'validee') and old.status in ('demandee', 'planifiee') then
    if new.modality = 'irm' then
      select * into scr from mri_screenings where order_id = new.id;
      if scr.order_id is null then raise exception 'IRM : le questionnaire de sécurité doit être rempli et signé avant l''examen'; end if;
      if scr.result = 'a_valider' then raise exception 'IRM : implant à risque ou inconnu, décision du radiologue requise avant l''examen'; end if;
      if scr.result = 'contre_indication' then raise exception 'IRM contre-indiquée par le radiologue : examen impossible'; end if;
    end if;
    if new.contrast_used then
      if coalesce(trim(new.contrast_product), '') = '' or coalesce(trim(new.contrast_dose), '') = '' or coalesce(trim(new.contrast_lot), '') = '' then
        raise exception 'Produit de contraste : indiquez le produit, la dose et le numéro de lot'; end if;
      select * into g from egfr_latest(new.patient_id);
      new.egfr := g.egfr; new.egfr_on := g.measured_on;
      if (g.egfr is null or g.measured_on < current_date - 90) and new.urgency <> 'urgente' and coalesce(trim(new.contrast_override), '') = '' then
        raise exception 'Produit de contraste : pas de créatinine de moins de 3 mois. Demandez-la ou justifiez (urgence, absence de facteur de risque)';
      end if;
      if g.egfr < 30 and coalesce(trim(new.contrast_override), '') = '' then
        raise exception 'DFG % ml/min/1,73 m² (< 30) : injection à discuter avec le radiologue (justification obligatoire)', g.egfr;
      end if;
      select * into pt from patients where id = new.patient_id;
      if exists (select 1 from unnest(coalesce(pt.allergies, '{}')) a where a ~* 'iod|contraste|gadolin') and coalesce(trim(new.contrast_override), '') = '' then
        raise exception 'Allergie connue aux produits de contraste : prémédication et justification obligatoires';
      end if;
    end if;
    -- texte de dose déduit des valeurs structurées
    if coalesce(trim(new.dose), '') = '' and (new.dlp is not null or new.dap is not null) then
      new.dose := concat_ws(' · ', case when new.ctdivol is not null then 'CTDIvol ' || replace(new.ctdivol::text, '.', ',') || ' mGy' end,
                            case when new.dlp is not null then 'PDL ' || replace(new.dlp::text, '.', ',') || ' mGy·cm' end,
                            case when new.dap is not null then 'PDS ' || replace(new.dap::text, '.', ',') || ' Gy·cm²' end);
    end if;
  end if;
  if new.status = 'validee' and old.status <> 'validee' and new.rads_system is not null and coalesce(trim(new.rads_category), '') = '' then
    raise exception 'Classification % : choisissez la catégorie', new.rads_system;
  end if;
  if new.status = 'validee' and old.status <> 'validee' and new.followup_months is not null and coalesce(trim(new.recommendation), '') = '' then
    raise exception 'Suivi proposé : rédigez la recommandation au prescripteur';
  end if;
  -- réaction au produit de contraste : ajoutée aux allergies du patient
  if new.contrast_reaction is not null and old.contrast_reaction is null then
    update patients set allergies = array_append(coalesce(allergies, '{}'), 'Produit de contraste ' || coalesce(new.contrast_product, '') || ' (réaction ' || to_char(now(), 'DD/MM/YYYY') || ')')
      where id = new.patient_id;
  end if;
  return new;
end $$;
drop trigger if exists imaging_orders_safety_trg on imaging_orders;
drop trigger if exists imaging_orders_a_safety on imaging_orders;
-- nommé « a_… » pour passer avant imaging_orders_before (qui exige la dose en texte)
create trigger imaging_orders_a_safety before insert or update on imaging_orders for each row execute function imaging_orders_safety();

create or replace function imaging_orders_safety_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'validee' and old.status <> 'validee' and new.critical then
    insert into imaging_critical_calls(clinic_id, order_id, patient_id, detail) values (new.clinic_id, new.id, new.patient_id, new.exam_name || ' : ' || left(coalesce(new.conclusion, ''), 300));
  end if;
  -- recommandation de suivi : inscrite au registre, relancée à l'échéance
  if new.status = 'validee' and old.status <> 'validee' and new.followup_months is not null and coalesce(trim(new.recommendation), '') <> '' then
    insert into imaging_followups(clinic_id, order_id, patient_id, recommendation, due_on)
      values (new.clinic_id, new.id, new.patient_id, trim(new.recommendation), (current_date + make_interval(months => new.followup_months))::date);
  end if;
  return null;
end $$;
drop trigger if exists imaging_orders_safety_after_trg on imaging_orders;
create trigger imaging_orders_safety_after_trg after update on imaging_orders for each row execute function imaging_orders_safety_after();

create or replace function imaging_critical_call(p_call uuid, p_status text, p_recipient text, p_read_back boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'imagerie') then raise exception 'Réservé à l''imagerie'; end if;
  if p_status = 'appele' and (coalesce(trim(p_recipient), '') = '' or not coalesce(p_read_back, false)) then
    raise exception 'Notez la personne prévenue et confirmez qu''elle a reformulé le résultat'; end if;
  if p_status = 'injoignable' and coalesce(trim(p_note), '') = '' then raise exception 'Indiquez les tentatives d''appel'; end if;
  update imaging_critical_calls set status = p_status, called_at = now(), called_by = auth.uid(), recipient = nullif(trim(p_recipient), ''), read_back = p_read_back, note = nullif(trim(p_note), '')
  where id = p_call and clinic_id = current_clinic_id() and status = 'a_appeler';
  if not found then raise exception 'Appel introuvable ou déjà tracé'; end if;
  if p_status = 'injoignable' then
    perform notify_staff(current_clinic_id(), array['medecin']::staff_role[], 'critical', 'Imagerie : résultat critique, prescripteur injoignable',
      (select detail from imaging_critical_calls where id = p_call), '/imagerie/' || (select order_id from imaging_critical_calls where id = p_call), (select patient_id from imaging_critical_calls where id = p_call));
  end if;
end $$;

-- relances : résultat critique non transmis après 60 min ; recommandation de suivi non programmée à échéance
create or replace function imaging_relances() returns int
language plpgsql security definer set search_path = public as $$
declare c record; n int := 0;
begin
  for c in select * from imaging_critical_calls where clinic_id = current_clinic_id() and status = 'a_appeler' and escalated_at is null and detected_at < now() - interval '60 minutes' loop
    update imaging_critical_calls set escalated_at = now() where id = c.id;
    perform notify_staff(c.clinic_id, array['medecin', 'admin']::staff_role[], 'critical', 'Imagerie : résultat critique non transmis', c.detail, '/imagerie/' || c.order_id, c.patient_id);
    n := n + 1;
  end loop;
  for c in select f.*, o.requested_by from imaging_followups f join imaging_orders o on o.id = f.order_id
           where f.clinic_id = current_clinic_id() and f.status = 'a_programmer' and f.due_on <= current_date and (f.relanced_at is null or f.relanced_at < now() - interval '7 days') loop
    update imaging_followups set relanced_at = now() where id = c.id;
    if c.requested_by is not null then
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
        values (c.clinic_id, c.requested_by, 'warn', 'Suivi d''imagerie à programmer', c.recommendation, '/imagerie/suivis', c.patient_id);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function imaging_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with o as (select * from imaging_orders where clinic_id = current_clinic_id() and created_at >= p_from and created_at < p_to + 1),
  d as (select o.*, (select r.value from imaging_drl r where r.clinic_id = o.clinic_id and o.exam_name ilike r.exam_pattern and r.metric = 'dlp' limit 1) as drl_dlp,
               (select r.value from imaging_drl r where r.clinic_id = o.clinic_id and o.exam_name ilike r.exam_pattern and r.metric = 'dap' limit 1) as drl_dap from o)
  select jsonb_build_object(
    'orders', (select count(*) from o),
    'validated', (select count(*) from o where status = 'validee'),
    'wait_median_days', (select percentile_cont(0.5) within group (order by extract(epoch from (performed_at - created_at)) / 86400) from o where performed_at is not null),
    'report_median_h', (select percentile_cont(0.5) within group (order by extract(epoch from (validated_at - performed_at)) / 3600) from o where validated_at is not null and performed_at is not null),
    'mri', (select count(*) from o where modality = 'irm' and status in ('realisee', 'validee')),
    'mri_screened', (select count(*) from o join mri_screenings s on s.order_id = o.id where o.modality = 'irm' and o.status in ('realisee', 'validee')),
    'contrast', (select count(*) from o where contrast_used),
    'contrast_egfr', (select count(*) from o where contrast_used and egfr is not null),
    'reactions', (select count(*) from o where contrast_reaction is not null),
    'dose_recorded', (select count(*) from o where ionizing and (dlp is not null or dap is not null)),
    'ionizing', (select count(*) from o where ionizing and status in ('realisee', 'validee')),
    'above_drl', (select count(*) from d where (dlp is not null and drl_dlp is not null and dlp > drl_dlp) or (dap is not null and drl_dap is not null and dap > drl_dap)),
    'critical', (select count(*) from imaging_critical_calls c join o on o.id = c.order_id),
    'critical_on_time', (select count(*) from imaging_critical_calls c join o on o.id = c.order_id where c.called_at is not null and c.called_at <= c.detected_at + interval '60 minutes'),
    'followups_due', (select count(*) from imaging_followups where clinic_id = current_clinic_id() and status = 'a_programmer' and due_on <= current_date),
    'followups_done', (select count(*) from imaging_followups f join o on o.id = f.order_id where f.status in ('programme', 'fait')),
    'followups', (select count(*) from imaging_followups f join o on o.id = f.order_id),
    'peer', (select count(*) from imaging_peer_reviews r join o on o.id = r.order_id),
    'peer_agree', (select count(*) from imaging_peer_reviews r join o on o.id = r.order_id where r.score in ('1', '2a')),
    'peer_major', (select count(*) from imaging_peer_reviews r join o on o.id = r.order_id where r.score in ('3b', '4b')))
$$;

-- ---------------------------------------------------------------- droits
grant select, insert, update, delete on imaging_devices, mri_screenings, imaging_critical_calls, imaging_followups, imaging_peer_reviews, imaging_drl to authenticated;
grant all on imaging_devices, mri_screenings, imaging_critical_calls, imaging_followups, imaging_peer_reviews, imaging_drl to service_role;
revoke insert, update, delete on mri_screenings, imaging_critical_calls from authenticated;
do $$ declare t text; begin
  foreach t in array array['imaging_devices', 'mri_screenings', 'imaging_critical_calls', 'imaging_followups', 'imaging_peer_reviews', 'imaging_drl'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function egfr_latest(uuid), mri_screen(uuid, jsonb, text, numeric, boolean), mri_decide(uuid, text, text), imaging_critical_call(uuid, text, text, boolean, text),
  imaging_relances(), imaging_indicators(date, date) from public, anon;
grant execute on function egfr_latest(uuid), mri_screen(uuid, jsonb, text, numeric, boolean), mri_decide(uuid, text, text), imaging_critical_call(uuid, text, text, boolean, text),
  imaging_relances(), imaging_indicators(date, date) to authenticated, service_role;

-- ---------------------------------------------------------------- données de démonstration : appareils et niveaux de référence
insert into imaging_devices(clinic_id, name, modality, room)
  select c.id, x.n, x.m, x.r from clinics c, (values ('Table de radiologie 1', 'radiographie', 'Salle 1'), ('Échographe 1', 'echographie', 'Box 2'),
    ('Scanner 16 barrettes', 'scanner', 'Salle scanner'), ('IRM 1,5 T', 'irm', 'Salle IRM (zone IV)'), ('Mammographe', 'mammographie', 'Salle 3')) as x(n, m, r)
  on conflict do nothing;
-- niveaux de référence diagnostiques indicatifs (valeurs européennes usuelles, à remplacer par les niveaux nationaux)
insert into imaging_drl(clinic_id, exam_pattern, metric, value, unit, source)
  select c.id, x.p, x.m, x.v, x.u, 'NRD européens indicatifs (EUCLID 2021, Radiation Protection 180) : à adapter' from clinics c, (values
    ('Scanner cérébral%', 'dlp', 1000::numeric, 'mGy·cm'), ('Scanner cérébral%', 'ctdivol', 60, 'mGy'), ('Scanner thoracique%', 'dlp', 400, 'mGy·cm'), ('Scanner thoracique%', 'ctdivol', 10, 'mGy'),
    ('Scanner abdomino-pelvien%', 'dlp', 800, 'mGy·cm'), ('Scanner abdomino-pelvien%', 'ctdivol', 15, 'mGy'),
    ('Radiographie du thorax%', 'dap', 0.15, 'Gy·cm²'), ('Radiographie du bassin%', 'dap', 2.5, 'Gy·cm²'), ('Radiographie du rachis lombaire%', 'dap', 3, 'Gy·cm²'), ('Abdomen sans préparation%', 'dap', 2.5, 'Gy·cm²')) as x(p, m, v, u)
  on conflict do nothing;
