-- Lot 109 : sécurité des soins dans tous les services.
--  * Administration au lit avec double scan (bracelet puis boîte GS1) : mauvais médicament ou boîte périmée bloqués,
--    écart d'horaire justifié.
--  * Escalade tracée et chronométrée des scores d'alerte (NEWS2 adulte, PEWS enfant, MEOWS obstétrical) : délai de réponse
--    mesuré, relance automatique des alertes en retard.
--  * Évaluations standardisées (Braden, Morse, MUST, Padua) qui ajoutent les soins de prévention au plan de soins.
--  * Bilan entrées-sorties, dispositifs invasifs (date de pose, contrôle quotidien de la nécessité), appels SBAR,
--    charge en soins par patient.

-- ---------------------------------------------------------------- 1. double scan
alter table med_admins add column if not exists box_scanned boolean not null default false;
alter table med_admins add column if not exists box_gtin text;
alter table med_admins add column if not exists box_lot text;
alter table med_admins add column if not exists box_expiry date;
alter table med_admins add column if not exists timing_minutes int;      -- écart à l'heure prévue (minutes, signé)

create or replace function med_admins_check() returns trigger language plpgsql security definer set search_path = public as $$
declare g text;
begin
  if new.status = 'donne' and not new.scanned and coalesce(trim(new.note), '') = '' then
    raise exception 'Bracelet non scanné : indiquez pourquoi (bracelet absent, lecteur en panne…)';
  end if;
  if new.status in ('refuse','non_donne','reporte') and coalesce(trim(new.note), '') = '' then
    raise exception 'Indiquez le motif';
  end if;
  if new.status = 'donne' then
    select d.gtin into g from prescription_items i join drugs d on d.id = i.drug_id where i.id = new.prescription_item_id;
    if new.box_gtin is not null and g is not null and new.box_gtin <> g then
      raise exception 'MAUVAIS MÉDICAMENT : la boîte scannée ne correspond pas à la prescription. Ne pas administrer.';
    end if;
    if new.box_expiry is not null and new.box_expiry < current_date then
      raise exception 'Boîte périmée (%) : prenez une autre boîte', to_char(new.box_expiry, 'DD/MM/YYYY');
    end if;
    if g is not null and not new.box_scanned and coalesce(trim(new.note), '') = '' then
      raise exception 'Scannez la boîte du médicament (code GS1) ou justifiez';
    end if;
    if new.slot_at is not null then
      new.timing_minutes := round(extract(epoch from (coalesce(new.at, now()) - new.slot_at)) / 60);
      if abs(new.timing_minutes) > 60 and coalesce(trim(new.note), '') = '' then
        raise exception 'Administration à plus d''une heure de l''horaire prévu : indiquez la raison';
      end if;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- 2. scores d'alerte et escalade
alter table vitals add column if not exists pews_behaviour int check (pews_behaviour between 0 and 3);
alter table vitals add column if not exists pews_cardio int check (pews_cardio between 0 and 3);
alter table vitals add column if not exists pews_resp int check (pews_resp between 0 and 3);
alter table vitals add column if not exists pews_extra int check (pews_extra between 0 and 4);   -- nébulisations (+2), vomissements post-opératoires (+2)
alter table vitals add column if not exists pews int;

create table if not exists deterioration_alerts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete cascade,
  source text not null check (source in ('news2', 'pews', 'meows')),
  score int not null,
  level text not null check (level in ('moyen', 'eleve')),
  detail text,
  triggered_at timestamptz not null default now(),
  due_at timestamptz not null,                    -- délai de réponse attendu
  acknowledged_at timestamptz, acknowledged_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz, reviewed_by uuid references profiles(id) on delete set null,
  outcome text check (outcome in ('surveillance', 'traitement', 'transfert_rea', 'equipe_urgence', 'limitation', 'autre')),
  plan text,
  relances int not null default 0, last_relance_at timestamptz,
  status text not null default 'ouverte' check (status in ('ouverte', 'prise_en_charge', 'close'))
);
create index if not exists deterioration_alerts_open on deterioration_alerts(clinic_id, status, due_at);
select apply_tenant_policies('deterioration_alerts', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- NEWS2 calculé en base (même barème que src/lib/news2.ts)
create or replace function news2_of(rr int, spo2 int, o2 boolean, sys int, hr int, cons text, temp numeric) returns int[]
language sql immutable as $$
  with p as (select array[
    case when rr is null then 0 when rr <= 8 then 3 when rr <= 11 then 1 when rr <= 20 then 0 when rr <= 24 then 2 else 3 end,
    case when spo2 is null then 0 when spo2 <= 91 then 3 when spo2 <= 93 then 2 when spo2 <= 95 then 1 else 0 end,
    case when o2 then 2 else 0 end,
    case when sys is null then 0 when sys <= 90 then 3 when sys <= 100 then 2 when sys <= 110 then 1 when sys <= 219 then 0 else 3 end,
    case when hr is null then 0 when hr <= 40 then 3 when hr <= 50 then 1 when hr <= 90 then 0 when hr <= 110 then 1 when hr <= 130 then 2 else 3 end,
    case when cons is null or cons = 'A' then 0 else 3 end,
    case when temp is null then 0 when temp <= 35 then 3 when temp <= 36 then 1 when temp <= 38 then 0 when temp <= 39 then 1 else 2 end] a)
  select array[(select sum(x) from unnest(a) x)::int, (case when 3 = any(a) then 1 else 0 end)] from p
$$;

create or replace function open_deterioration_alert(p_clinic uuid, p_patient uuid, p_admission uuid, p_source text, p_score int, p_level text, p_detail text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; dept uuid; lbl text;
begin
  -- une seule alerte ouverte par patient et par score : on la met à jour si le score s'aggrave
  select id into v from deterioration_alerts where patient_id = p_patient and source = p_source and status <> 'close' order by triggered_at desc limit 1;
  if v is not null then
    update deterioration_alerts set score = greatest(score, p_score), level = case when p_level = 'eleve' then 'eleve' else level end,
      due_at = case when p_level = 'eleve' and level <> 'eleve' then least(due_at, now() + interval '15 minutes') else due_at end, detail = coalesce(p_detail, detail)
    where id = v;
    return v;
  end if;
  insert into deterioration_alerts(clinic_id, patient_id, admission_id, source, score, level, detail, due_at)
    values (p_clinic, p_patient, p_admission, p_source, p_score, p_level, p_detail, now() + case when p_level = 'eleve' then interval '15 minutes' else interval '60 minutes' end)
    returning id into v;
  select w.department_id into dept from admissions a join wards w on w.id = a.ward_id where a.id = p_admission;
  lbl := upper(p_source) || ' ' || p_score;
  perform notify_staff(p_clinic, array['medecin']::staff_role[], 'critical',
    case when p_level = 'eleve' then 'Alerte de détérioration : appel urgent' else 'Alerte de détérioration : examen médical' end,
    lbl || ' : ' || case when p_level = 'eleve' then 'évaluation immédiate (15 min)' else 'examen médical dans l''heure' end || coalesce(' · ' || p_detail, ''),
    '/soins/alertes', p_patient, dept);
  return v;
end $$;
revoke all on function open_deterioration_alert(uuid, uuid, uuid, text, int, text, text) from public, anon, authenticated;

create or replace function vitals_before() returns trigger language plpgsql security definer set search_path = public as $$
declare s int[];
begin
  s := news2_of(new.rr, new.spo2, coalesce(new.o2, false), new.sys, new.hr, new.consciousness, new.temp);
  if new.news2 is null and (new.rr is not null or new.spo2 is not null or new.sys is not null or new.hr is not null or new.temp is not null) then new.news2 := s[1]; end if;
  if new.pews_behaviour is not null or new.pews_cardio is not null or new.pews_resp is not null then
    new.pews := coalesce(new.pews_behaviour, 0) + coalesce(new.pews_cardio, 0) + coalesce(new.pews_resp, 0) + coalesce(new.pews_extra, 0);
  end if;
  return new;
end $$;
drop trigger if exists vitals_before_trg on vitals;
create trigger vitals_before_trg before insert or update on vitals for each row execute function vitals_before();

create or replace function vitals_after() returns trigger language plpgsql security definer set search_path = public as $$
declare bd date; child boolean; s int[]; red boolean;
begin
  if new.admission_id is null then return new; end if;
  select birth_date into bd from patients where id = new.patient_id;
  child := bd is not null and age(coalesce(new.taken_at, now()), bd) < interval '16 years';
  if new.pews is not null then
    if new.pews >= 5 or greatest(new.pews_behaviour, new.pews_cardio, new.pews_resp) = 3 then
      perform open_deterioration_alert(new.clinic_id, new.patient_id, new.admission_id, 'pews', new.pews, 'eleve', null);
    elsif new.pews = 4 then
      perform open_deterioration_alert(new.clinic_id, new.patient_id, new.admission_id, 'pews', new.pews, 'moyen', null);
    end if;
  elsif not child and new.news2 is not null then
    s := news2_of(new.rr, new.spo2, coalesce(new.o2, false), new.sys, new.hr, new.consciousness, new.temp);
    red := s[2] = 1;
    if new.news2 >= 7 then perform open_deterioration_alert(new.clinic_id, new.patient_id, new.admission_id, 'news2', new.news2, 'eleve', null);
    elsif new.news2 >= 5 or red then perform open_deterioration_alert(new.clinic_id, new.patient_id, new.admission_id, 'news2', new.news2, 'moyen', case when red and new.news2 < 5 then 'un paramètre à 3' end);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists vitals_after_trg on vitals;
create trigger vitals_after_trg after insert on vitals for each row execute function vitals_after();

-- MEOWS (lot 105) : même circuit de réponse
create or replace function maternal_obs_after() returns trigger language plpgsql security definer set search_path = public as $$
declare g pregnancies; adm uuid;
begin
  if new.trigger then
    select * into g from pregnancies where id = new.pregnancy_id;
    select id into adm from admissions where patient_id = g.patient_id and status = 'en_cours' order by admitted_at desc limit 1;
    perform open_deterioration_alert(new.clinic_id, g.patient_id, adm, 'meows', new.reds * 10 + new.yellows, case when new.reds >= 1 then 'eleve' else 'moyen' end,
      new.reds || ' rouge(s), ' || new.yellows || ' jaune(s)');
  end if;
  return new;
end $$;
drop trigger if exists maternal_obs_after_trg on maternal_obs;
create trigger maternal_obs_after_trg after insert on maternal_obs for each row execute function maternal_obs_after();

create or replace function alert_acknowledge(p_alert uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  update deterioration_alerts set acknowledged_at = coalesce(acknowledged_at, now()), acknowledged_by = coalesce(acknowledged_by, auth.uid()),
    status = case when status = 'ouverte' then 'prise_en_charge' else status end
  where id = p_alert and clinic_id = current_clinic_id() and status <> 'close';
  if not found then raise exception 'Alerte introuvable ou close'; end if;
end $$;

create or replace function alert_review(p_alert uuid, p_outcome text, p_plan text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'L''examen médical est réservé aux médecins'; end if;
  if p_outcome is null then raise exception 'Indiquez la décision'; end if;
  if coalesce(trim(p_plan), '') = '' then raise exception 'Notez le plan (traitement, fréquence de surveillance, transfert…)'; end if;
  update deterioration_alerts set reviewed_at = now(), reviewed_by = auth.uid(), acknowledged_at = coalesce(acknowledged_at, now()),
    acknowledged_by = coalesce(acknowledged_by, auth.uid()), outcome = p_outcome, plan = trim(p_plan), status = 'close'
  where id = p_alert and clinic_id = current_clinic_id() and status <> 'close';
  if not found then raise exception 'Alerte introuvable ou déjà close'; end if;
end $$;

-- relance des alertes sans réponse dans le délai : médecins puis réanimation, au plus toutes les 15 minutes
create or replace function escalate_overdue() returns int
language plpgsql security definer set search_path = public as $$
declare a deterioration_alerts; n int := 0;
begin
  if current_clinic_id() is null then return 0; end if;
  for a in select * from deterioration_alerts where clinic_id = current_clinic_id() and status = 'ouverte' and due_at < now()
             and (last_relance_at is null or last_relance_at < now() - interval '15 minutes') loop
    update deterioration_alerts set relances = relances + 1, last_relance_at = now() where id = a.id;
    perform notify_staff(a.clinic_id, array['medecin', 'admin']::staff_role[], 'critical', 'Alerte sans réponse',
      upper(a.source) || ' ' || a.score || ' : aucune prise en charge depuis ' || round(extract(epoch from now() - a.triggered_at) / 60) || ' min.', '/soins/alertes', a.patient_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- 3. évaluations standardisées
create table if not exists risk_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  kind text not null check (kind in ('braden', 'morse', 'must', 'padua')),
  items jsonb not null,
  score int not null,
  level text not null check (level in ('aucun', 'faible', 'modere', 'eleve')),
  assessed_at timestamptz not null default now(),
  assessed_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists risk_assessments_adm on risk_assessments(admission_id, kind, assessed_at desc);
select apply_tenant_policies('risk_assessments', array['admin', 'medecin', 'infirmier']::staff_role[]);

create or replace function save_assessment(p_admission uuid, p_kind text, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare a admissions; s int; lvl text; v uuid; k text; val int;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into a from admissions where id = p_admission and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Séjour introuvable'; end if;
  if a.status <> 'en_cours' then raise exception 'Séjour terminé'; end if;
  s := 0;
  for k, val in select key, value::int from jsonb_each_text(p_items) loop s := s + val; end loop;
  lvl := case p_kind
    when 'braden' then case when s <= 12 then 'eleve' when s <= 14 then 'modere' when s <= 18 then 'faible' else 'aucun' end
    when 'morse' then case when s >= 45 then 'eleve' when s >= 25 then 'modere' else 'faible' end
    when 'must' then case when s >= 2 then 'eleve' when s = 1 then 'modere' else 'faible' end
    when 'padua' then case when s >= 4 then 'eleve' else 'faible' end end;
  if lvl is null then raise exception 'Évaluation inconnue'; end if;
  insert into risk_assessments(clinic_id, admission_id, kind, items, score, level) values (a.clinic_id, a.id, p_kind, p_items, s, lvl) returning id into v;
  -- soins de prévention ajoutés au plan de soins (une seule fois)
  if lvl = 'eleve' or (lvl = 'modere' and p_kind = 'braden') then
    if p_kind = 'braden' and not exists (select 1 from care_tasks where admission_id = a.id and active and label like 'Prévention des escarres%') then
      insert into care_tasks(clinic_id, admission_id, kind, label, times) values (a.clinic_id, a.id, 'retournement', 'Prévention des escarres : changement de position, contrôle des points d''appui', array['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00']);
    elsif p_kind = 'morse' and not exists (select 1 from care_tasks where admission_id = a.id and active and label like 'Prévention des chutes%') then
      insert into care_tasks(clinic_id, admission_id, kind, label, times) values (a.clinic_id, a.id, 'surveillance', 'Prévention des chutes : lit bas, barrières, sonnette à portée, chaussage', array['08:00', '14:00', '20:00']);
    elsif p_kind = 'must' and not exists (select 1 from care_tasks where admission_id = a.id and active and label like 'Suivi nutritionnel%') then
      insert into care_tasks(clinic_id, admission_id, kind, label, times) values (a.clinic_id, a.id, 'surveillance', 'Suivi nutritionnel : relevé des repas, compléments, pesée', array['12:00', '19:00']);
    elsif p_kind = 'padua' then
      perform notify_staff(a.clinic_id, array['medecin']::staff_role[], 'warn', 'Risque thromboembolique élevé', 'Score de Padua ' || s || ' : prophylaxie à envisager.',
        '/admissions/' || a.id || '/securite', a.patient_id, null);
    end if;
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- 4. bilan entrées-sorties
create table if not exists fluid_entries (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  at timestamptz not null default now(),
  direction text not null check (direction in ('entree', 'sortie')),
  kind text not null check (kind in ('perfusion', 'boisson', 'alimentation', 'transfusion', 'diurese', 'drain', 'vomissement', 'selles', 'aspiration', 'autre')),
  volume_ml int not null check (volume_ml between 1 and 10000),
  note text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists fluid_entries_adm on fluid_entries(admission_id, at);
select apply_tenant_policies('fluid_entries', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 5. dispositifs invasifs
create table if not exists invasive_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  kind text not null check (kind in ('kt_peripherique', 'cvc', 'sonde_urinaire', 'sonde_gastrique', 'drain', 'sonde_intubation', 'autre')),
  site text,
  inserted_at timestamptz not null default now(),
  inserted_by uuid references profiles(id) on delete set null default auth.uid(),
  removed_at timestamptz, removed_reason text,
  removed_by uuid references profiles(id) on delete set null
);
create table if not exists device_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  device_id uuid not null references invasive_devices(id) on delete cascade,
  checked_on date not null default current_date,
  still_needed boolean not null,
  site_ok boolean not null,
  dressing_ok boolean not null,
  note text,
  checked_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (device_id, checked_on)
);
select apply_tenant_policies('invasive_devices', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('device_checks', array['admin', 'medecin', 'infirmier']::staff_role[]);

create or replace function device_check(p_device uuid, p_needed boolean, p_site boolean, p_dressing boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare d invasive_devices;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into d from invasive_devices where id = p_device and clinic_id = current_clinic_id();
  if d.id is null or d.removed_at is not null then raise exception 'Dispositif introuvable ou déjà retiré'; end if;
  if (not p_site or not p_dressing) and coalesce(trim(p_note), '') = '' then raise exception 'Décrivez l''anomalie du site ou du pansement'; end if;
  insert into device_checks(clinic_id, device_id, still_needed, site_ok, dressing_ok, note) values (d.clinic_id, d.id, p_needed, p_site, p_dressing, nullif(trim(p_note), ''))
    on conflict (device_id, checked_on) do update set still_needed = excluded.still_needed, site_ok = excluded.site_ok, dressing_ok = excluded.dressing_ok, note = excluded.note, checked_by = auth.uid();
  if not p_needed then
    perform notify_staff(d.clinic_id, array['medecin']::staff_role[], 'warn', 'Dispositif à retirer ?', 'Dispositif jugé non nécessaire au contrôle du jour : décision de retrait.',
      '/admissions/' || d.admission_id || '/securite', (select patient_id from admissions where id = d.admission_id), null);
  end if;
end $$;

-- ---------------------------------------------------------------- 6. appels SBAR
create table if not exists sbar_calls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  to_user uuid references profiles(id) on delete set null,
  urgency text not null default 'normale' check (urgency in ('normale', 'urgente', 'immediate')),
  situation text not null check (length(situation) between 5 and 1000),
  background text not null check (length(background) between 3 and 2000),
  assessment text not null check (length(assessment) between 3 and 1000),
  recommendation text not null check (length(recommendation) between 3 and 1000),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  answered_at timestamptz, answered_by uuid references profiles(id) on delete set null, answer text
);
select apply_tenant_policies('sbar_calls', array['admin', 'medecin', 'infirmier']::staff_role[]);
create or replace function sbar_after() returns trigger language plpgsql security definer set search_path = public as $$
declare pat uuid;
begin
  select patient_id into pat from admissions where id = new.admission_id;
  if new.to_user is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (new.clinic_id, new.to_user, case when new.urgency = 'normale' then 'warn' else 'critical' end, 'Appel SBAR' || case when new.urgency <> 'normale' then ' (' || new.urgency || ')' else '' end,
              left(new.situation, 200), '/admissions/' || new.admission_id || '/securite', pat);
  end if;
  return new;
end $$;
drop trigger if exists sbar_after_trg on sbar_calls;
create trigger sbar_after_trg after insert on sbar_calls for each row execute function sbar_after();

-- ---------------------------------------------------------------- 7. charge en soins (classification des patients, 4 niveaux)
create table if not exists acuity_scores (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  scored_on date not null default current_date,
  autonomy int not null check (autonomy between 1 and 4),        -- dépendance pour les activités de la vie quotidienne
  monitoring int not null check (monitoring between 1 and 4),    -- fréquence de surveillance
  treatments int not null check (treatments between 1 and 4),    -- soins techniques, perfusions, pansements
  psycho int not null check (psycho between 1 and 4),            -- soutien, éducation, agitation
  level int generated always as (greatest(autonomy, monitoring, treatments, psycho)) stored,
  scored_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (admission_id, scored_on)
);
select apply_tenant_policies('acuity_scores', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- indicateurs
create or replace function care_safety_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with m as (select * from med_admins where clinic_id = current_clinic_id() and status = 'donne' and at >= p_from and at < p_to + 1),
  a as (select * from deterioration_alerts where clinic_id = current_clinic_id() and triggered_at >= p_from and triggered_at < p_to + 1)
  select jsonb_build_object(
    'given', (select count(*) from m),
    'bracelet', (select count(*) from m where scanned),
    'box', (select count(*) from m where box_scanned),
    'late', (select count(*) from m where abs(coalesce(timing_minutes, 0)) > 60),
    'alerts', (select count(*) from a),
    'alerts_high', (select count(*) from a where level = 'eleve'),
    'ack_on_time', (select count(*) from a where acknowledged_at is not null and acknowledged_at <= due_at),
    'median_ack_min', (select percentile_cont(0.5) within group (order by extract(epoch from acknowledged_at - triggered_at) / 60) from a where acknowledged_at is not null),
    'open_alerts', (select count(*) from deterioration_alerts where clinic_id = current_clinic_id() and status <> 'close'),
    'falls', (select count(*) from incidents where clinic_id = current_clinic_id() and category = 'chute' and occurred_at >= p_from and occurred_at < p_to + 1),
    'pressure', (select count(*) from incidents where clinic_id = current_clinic_id() and category = 'escarre' and occurred_at >= p_from and occurred_at < p_to + 1),
    'med_errors', (select count(*) from incidents where clinic_id = current_clinic_id() and category = 'medicament' and occurred_at >= p_from and occurred_at < p_to + 1),
    'devices_open', (select count(*) from invasive_devices where clinic_id = current_clinic_id() and removed_at is null),
    'device_days', (select coalesce(sum(extract(epoch from least(coalesce(removed_at, now()), p_to + 1) - greatest(inserted_at, p_from)) / 86400), 0)::int
                     from invasive_devices where clinic_id = current_clinic_id() and inserted_at < p_to + 1 and coalesce(removed_at, now()) > p_from))
$$;

-- ---------------------------------------------------------------- droits
grant select, insert, update, delete on deterioration_alerts, risk_assessments, fluid_entries, invasive_devices, device_checks, sbar_calls, acuity_scores to authenticated;
grant all on deterioration_alerts, risk_assessments, fluid_entries, invasive_devices, device_checks, sbar_calls, acuity_scores to service_role;
revoke insert, update, delete on deterioration_alerts, risk_assessments, device_checks from authenticated;
do $$ declare t text; begin
  foreach t in array array['deterioration_alerts', 'risk_assessments', 'fluid_entries', 'invasive_devices', 'device_checks', 'sbar_calls', 'acuity_scores'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function alert_acknowledge(uuid), alert_review(uuid, text, text), escalate_overdue(), save_assessment(uuid, text, jsonb),
  device_check(uuid, boolean, boolean, boolean, text), care_safety_indicators(date, date) from public, anon;
grant execute on function alert_acknowledge(uuid), alert_review(uuid, text, text), escalate_overdue(), save_assessment(uuid, text, jsonb),
  device_check(uuid, boolean, boolean, boolean, text), care_safety_indicators(date, date) to authenticated, service_role;
