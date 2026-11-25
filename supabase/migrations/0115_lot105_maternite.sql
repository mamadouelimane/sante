-- Lot 105 : maternité et néonatologie au niveau des recommandations OMS.
--  * Guide de soins du travail OMS 2020 (LCG) : phase active à 5 cm, durées limites à chaque centimètre, soins de soutien,
--    position fœtale, décélérations, décision partagée. Le partogramme classique reste disponible.
--  * Liste de contrôle OMS pour un accouchement sûr (4 moments clés).
--  * Hémorragie du post-partum (E-MOTIVE) : perte sanguine mesurée au sac gradué, déclenchement automatique, gestes chronométrés.
--  * Score d'alerte obstétrical (MEOWS) pour la grossesse et le post-partum.
--  * Classification de Robson (10 groupes) et second avis pour les césariennes programmées.
--  * Déclenchement du travail (score de Bishop), suites de couches (calendrier OMS), surveillance néonatale
--    (poids, bilirubine, méthode kangourou), revue des décès maternels et périnatals.

-- ---------------------------------------------------------------- notifications d'équipe
create or replace function notify_staff(p_clinic uuid, p_roles staff_role[], p_level text, p_title text, p_body text, p_link text, p_patient uuid, p_dept uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; u uuid;
begin
  for u in select id from profiles where clinic_id = p_clinic and active
             and (role = any(p_roles) or coalesce(extra_roles, '{}') && p_roles)
             and (p_dept is null or department_id is null or department_id = p_dept) loop
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id) values (p_clinic, u, p_level, p_title, p_body, p_link, p_patient);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function notify_staff(uuid, staff_role[], text, text, text, text, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- 1. Guide de soins du travail
alter table labour_records add column if not exists tool text not null default 'partogramme';
alter table labour_records drop constraint if exists labour_records_tool_check;
alter table labour_records add constraint labour_records_tool_check check (tool in ('partogramme', 'lcg'));
alter table labour_records add column if not exists companion_name text;

alter table labour_obs add column if not exists companion boolean;
alter table labour_obs add column if not exists pain_relief boolean;
alter table labour_obs add column if not exists oral_fluid boolean;
alter table labour_obs add column if not exists posture text;
alter table labour_obs add column if not exists fhr_decel text;
alter table labour_obs add column if not exists meconium int;
alter table labour_obs add column if not exists fetal_position text;
alter table labour_obs add column if not exists caput int;
alter table labour_obs add column if not exists assessment text;
alter table labour_obs add column if not exists plan text;
alter table labour_obs drop constraint if exists labour_obs_lcg_check;
alter table labour_obs add constraint labour_obs_lcg_check check (
  (posture is null or posture in ('mobile', 'couchee'))
  and (fhr_decel is null or fhr_decel in ('N', 'E', 'L', 'V'))
  and (meconium is null or meconium between 1 and 3)
  and (fetal_position is null or fetal_position in ('OA', 'OP', 'OT'))
  and (caput is null or caput between 0 and 3));
alter table labour_obs drop constraint if exists labour_obs_check;
alter table labour_obs add constraint labour_obs_check check (fhr is not null or cervix_cm is not null or contractions_10min is not null or maternal_pulse is not null
  or bp_sys is not null or temp is not null or liquor is not null or companion is not null or pain_relief is not null or oral_fluid is not null
  or posture is not null or assessment is not null or plan is not null);

drop function if exists open_labour(uuid, timestamptz, timestamptz);
create or replace function open_labour(p_pregnancy uuid, p_started timestamptz, p_membranes timestamptz, p_tool text default 'lcg', p_companion text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; g pregnancies; v_adm uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  if coalesce(p_tool, 'lcg') not in ('lcg', 'partogramme') then raise exception 'Outil de suivi inconnu'; end if;
  select * into g from pregnancies where id = p_pregnancy and clinic_id = current_clinic_id();
  if g.id is null then raise exception 'Grossesse introuvable'; end if;
  if g.status <> 'en_cours' then raise exception 'La grossesse n''est plus en cours'; end if;
  if p_started > now() + interval '5 minutes' then raise exception 'L''heure de début ne peut pas être dans le futur'; end if;
  if exists (select 1 from labour_records where pregnancy_id = g.id and status = 'en_cours') then raise exception 'Un suivi du travail est déjà ouvert pour cette grossesse'; end if;
  select id into v_adm from admissions where patient_id = g.patient_id and status = 'en_cours' order by admitted_at desc limit 1;
  insert into labour_records(clinic_id, pregnancy_id, admission_id, started_at, membranes_ruptured_at, tool, companion_name)
    values (g.clinic_id, g.id, v_adm, p_started, p_membranes, coalesce(p_tool, 'lcg'), nullif(trim(p_companion), '')) returning id into v;
  return v;
end $$;

-- observation du guide de soins du travail : un objet JSON (toutes les clés facultatives)
create or replace function add_lcg_obs(p_record uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare r labour_records; v uuid; last_cervix numeric; v_at timestamptz := coalesce((p->>'observed_at')::timestamptz, now());
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into r from labour_records where id = p_record and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Suivi du travail introuvable'; end if;
  if r.status <> 'en_cours' then raise exception 'Suivi du travail clos'; end if;
  if v_at < r.started_at - interval '1 minute' or v_at > now() + interval '5 minutes' then raise exception 'Heure d''observation hors du suivi'; end if;
  select cervix_cm into last_cervix from labour_obs where record_id = r.id and cervix_cm is not null and observed_at <= v_at order by observed_at desc limit 1;
  if (p->>'cervix_cm') is not null and last_cervix is not null and (p->>'cervix_cm')::numeric < last_cervix - 1 then
    raise exception 'Dilatation inférieure à la précédente (% cm) : vérifiez la saisie', last_cervix; end if;
  if ((p->>'bp_sys') is null) <> ((p->>'bp_dia') is null) then raise exception 'Saisissez la tension complète (systolique et diastolique)'; end if;
  insert into labour_obs(clinic_id, record_id, observed_at, fhr, fhr_decel, liquor, meconium, fetal_position, caput, moulding, cervix_cm, descent_fifths,
                         contractions_10min, contraction_secs, oxytocin_drops, maternal_pulse, bp_sys, bp_dia, temp, urine_protein, urine_acetone,
                         companion, pain_relief, oral_fluid, posture, drugs, assessment, plan, note)
  values (r.clinic_id, r.id, v_at, (p->>'fhr')::int, p->>'fhr_decel', p->>'liquor', (p->>'meconium')::int, p->>'fetal_position', (p->>'caput')::int, (p->>'moulding')::int,
          (p->>'cervix_cm')::numeric, (p->>'descent_fifths')::int, (p->>'contractions_10min')::int, (p->>'contraction_secs')::int, (p->>'oxytocin_drops')::int,
          (p->>'maternal_pulse')::int, (p->>'bp_sys')::int, (p->>'bp_dia')::int, (p->>'temp')::numeric, p->>'urine_protein', p->>'urine_acetone',
          (p->>'companion')::boolean, (p->>'pain_relief')::boolean, (p->>'oral_fluid')::boolean, p->>'posture', nullif(trim(p->>'drugs'), ''),
          nullif(trim(p->>'assessment'), ''), nullif(trim(p->>'plan'), ''), nullif(trim(p->>'note'), ''))
  returning id into v;
  return v;
end $$;

-- ---------------------------------------------------------------- 2. Liste de contrôle OMS pour un accouchement sûr
create table if not exists birth_checklists (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  pause text not null check (pause in ('admission', 'avant_expulsion', 'apres_naissance', 'avant_sortie')),
  items jsonb not null default '{}',          -- clé de l'item → true (fait) / false (non fait) ; les items sont décrits dans src/lib/maternity-safety.ts
  missing int not null default 0,              -- items non faits
  note text,
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  done_at timestamptz not null default now(),
  unique (pregnancy_id, pause)
);
select apply_tenant_policies('birth_checklists', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- ---------------------------------------------------------------- 3. Hémorragie du post-partum (E-MOTIVE)
alter table deliveries add column if not exists labour_onset text not null default 'spontane';
alter table deliveries add column if not exists presentation text not null default 'cephalique';
alter table deliveries drop constraint if exists deliveries_onset_check;
alter table deliveries add constraint deliveries_onset_check check (labour_onset in ('spontane', 'declenche', 'cesarienne_avant_travail')
  and presentation in ('cephalique', 'siege', 'transverse'));
alter table pregnancies add column if not exists previous_cs int not null default 0 check (previous_cs between 0 and 10);

create table if not exists pph_measures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  delivery_id uuid not null references deliveries(id) on delete cascade,
  measured_at timestamptz not null default now(),
  minutes int not null check (minutes between 0 and 1440),    -- minutes après la naissance (15, 30, 60…)
  volume_ml int not null check (volume_ml between 0 and 10000),
  signs text[] not null default '{}',                          -- signes d'alerte : pouls > 100, TA < 90, pâleur, malaise
  measured_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists pph_measures_delivery on pph_measures(delivery_id, measured_at);
create table if not exists pph_bundles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  delivery_id uuid not null unique references deliveries(id) on delete cascade,
  triggered_at timestamptz not null default now(),
  trigger_volume int not null,
  trigger_reason text not null,
  massage_at timestamptz, oxytocic_at timestamptz, txa_at timestamptz, iv_at timestamptz, exam_at timestamptz, escalated_at timestamptz,
  oxytocic_drug text, exam_finding text, escalation text,         -- escalade : transfusion, bloc, ballon, transfert…
  status text not null default 'en_cours' check (status in ('en_cours', 'controlee', 'escaladee', 'transferee', 'deces')),
  closed_at timestamptz, outcome_note text,
  final_loss_ml int
);
select apply_tenant_policies('pph_measures', array['admin', 'medecin', 'infirmier']::staff_role[]);
select apply_tenant_policies('pph_bundles', array['admin', 'medecin', 'infirmier']::staff_role[]);

create or replace function pph_measure(p_delivery uuid, p_minutes int, p_volume int, p_signs text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare d deliveries; g pregnancies; b uuid; why text;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into d from deliveries where id = p_delivery and clinic_id = current_clinic_id();
  if d.id is null then raise exception 'Accouchement introuvable'; end if;
  if p_volume is null or p_volume < 0 then raise exception 'Indiquez le volume lu sur le sac collecteur'; end if;
  if exists (select 1 from pph_measures where delivery_id = d.id and volume_ml > p_volume + 50) then
    raise exception 'Le volume du sac ne peut pas diminuer : saisissez le volume cumulé'; end if;
  insert into pph_measures(clinic_id, delivery_id, minutes, volume_ml, signs) values (d.clinic_id, d.id, p_minutes, p_volume, coalesce(p_signs, '{}'));
  update deliveries set blood_loss_ml = greatest(coalesce(blood_loss_ml, 0), p_volume) where id = d.id;
  update pph_bundles set final_loss_ml = greatest(coalesce(final_loss_ml, 0), p_volume) where delivery_id = d.id;
  -- critères OMS 2023 : ≥ 500 ml, ou ≥ 300 ml avec un signe clinique anormal
  if p_volume >= 500 then why := 'Perte sanguine ≥ 500 ml';
  elsif p_volume >= 300 and cardinality(coalesce(p_signs, '{}')) > 0 then why := 'Perte sanguine ≥ 300 ml avec ' || array_to_string(p_signs, ', ');
  end if;
  if why is not null and not exists (select 1 from pph_bundles where delivery_id = d.id) then
    insert into pph_bundles(clinic_id, delivery_id, trigger_volume, trigger_reason, final_loss_ml) values (d.clinic_id, d.id, p_volume, why, p_volume) returning id into b;
    select * into g from pregnancies where id = d.pregnancy_id;
    perform notify_staff(d.clinic_id, array['medecin', 'infirmier']::staff_role[], 'critical', 'Hémorragie du post-partum',
      why || ' : protocole MOTIVE déclenché.', '/maternite/' || d.pregnancy_id || '/accouchement', g.patient_id);
  end if;
  return (select id from pph_bundles where delivery_id = d.id);
end $$;

create or replace function pph_step(p_bundle uuid, p_step text, p_detail text) returns void
language plpgsql security definer set search_path = public as $$
declare b pph_bundles;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into b from pph_bundles where id = p_bundle and clinic_id = current_clinic_id();
  if b.id is null then raise exception 'Protocole introuvable'; end if;
  if b.status <> 'en_cours' then raise exception 'Protocole clos'; end if;
  case p_step
    when 'massage' then update pph_bundles set massage_at = coalesce(massage_at, now()) where id = b.id;
    when 'oxytocic' then
      if coalesce(trim(p_detail), '') = '' then raise exception 'Précisez l''ocytocique et la dose'; end if;
      update pph_bundles set oxytocic_at = coalesce(oxytocic_at, now()), oxytocic_drug = trim(p_detail) where id = b.id;
    when 'txa' then update pph_bundles set txa_at = coalesce(txa_at, now()) where id = b.id;
    when 'iv' then update pph_bundles set iv_at = coalesce(iv_at, now()) where id = b.id;
    when 'exam' then
      if coalesce(trim(p_detail), '') = '' then raise exception 'Indiquez le résultat de l''examen (atonie, déchirure, rétention…)'; end if;
      update pph_bundles set exam_at = coalesce(exam_at, now()), exam_finding = trim(p_detail) where id = b.id;
    when 'escalade' then
      if coalesce(trim(p_detail), '') = '' then raise exception 'Indiquez l''escalade (transfusion, bloc, ballon intra-utérin, transfert)'; end if;
      update pph_bundles set escalated_at = coalesce(escalated_at, now()), escalation = trim(p_detail) where id = b.id;
    else raise exception 'Étape inconnue';
  end case;
end $$;

create or replace function pph_close(p_bundle uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare b pph_bundles;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into b from pph_bundles where id = p_bundle and clinic_id = current_clinic_id();
  if b.id is null or b.status <> 'en_cours' then raise exception 'Protocole introuvable ou déjà clos'; end if;
  if p_status not in ('controlee', 'escaladee', 'transferee', 'deces') then raise exception 'Issue inconnue'; end if;
  if p_status = 'controlee' and (b.massage_at is null or b.oxytocic_at is null or b.txa_at is null or b.iv_at is null or b.exam_at is null) then
    raise exception 'Les 5 gestes du protocole doivent être tracés avant de clore (massage, ocytocique, acide tranexamique, perfusion, examen)'; end if;
  if p_status in ('escaladee', 'transferee') and b.escalated_at is null then raise exception 'Tracez d''abord l''escalade'; end if;
  update pph_bundles set status = p_status, closed_at = now(), outcome_note = nullif(trim(p_note), '') where id = b.id;
end $$;

-- ---------------------------------------------------------------- 4. Score d'alerte obstétrical (MEOWS)
create table if not exists maternal_obs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  observed_at timestamptz not null default now(),
  rr int check (rr between 0 and 80), spo2 int check (spo2 between 50 and 100), temp numeric check (temp between 30 and 44),
  sys int check (sys between 40 and 300), dia int check (dia between 20 and 200), hr int check (hr between 20 and 250),
  consciousness text check (consciousness in ('A', 'V', 'P', 'U')), pain int check (pain between 0 and 10),
  lochia text check (lochia in ('normales', 'abondantes', 'malodorantes')), proteinuria text check (proteinuria in ('neg', 'traces', '+', '++', '+++')),
  reds int not null default 0, yellows int not null default 0, trigger boolean not null default false,
  note text,
  observed_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists maternal_obs_preg on maternal_obs(pregnancy_id, observed_at);
select apply_tenant_policies('maternal_obs', array['admin', 'medecin', 'infirmier']::staff_role[]);

-- MEOWS (Royal College of Obstetricians, version la plus répandue) : seuils rouges et jaunes par paramètre ;
-- 1 rouge ou 2 jaunes = appel du médecin.
create or replace function meows_score(o maternal_obs) returns int[]
language sql immutable as $$
  select array[
    (case when o.temp < 35 or o.temp >= 38 then 1 else 0 end) + (case when o.sys < 90 or o.sys >= 160 then 1 else 0 end)
    + (case when o.dia >= 100 then 1 else 0 end) + (case when o.hr < 40 or o.hr >= 120 then 1 else 0 end)
    + (case when o.rr < 10 or o.rr > 30 then 1 else 0 end) + (case when o.spo2 < 95 then 1 else 0 end)
    + (case when o.consciousness in ('P', 'U') then 1 else 0 end),
    (case when o.temp >= 35 and o.temp < 36 or o.temp >= 37.5 and o.temp < 38 then 1 else 0 end)
    + (case when o.sys >= 90 and o.sys < 100 or o.sys >= 150 and o.sys < 160 then 1 else 0 end)
    + (case when o.dia >= 90 and o.dia < 100 then 1 else 0 end) + (case when o.hr >= 40 and o.hr < 50 or o.hr >= 100 and o.hr < 120 then 1 else 0 end)
    + (case when o.rr >= 21 and o.rr <= 30 then 1 else 0 end) + (case when o.consciousness = 'V' then 1 else 0 end)
    + (case when o.pain >= 7 then 1 else 0 end) + (case when o.lochia in ('abondantes', 'malodorantes') then 1 else 0 end)
    + (case when o.proteinuria in ('++', '+++') then 1 else 0 end)]
$$;
create or replace function maternal_obs_before() returns trigger language plpgsql security definer set search_path = public as $$
declare s int[] := meows_score(new); g pregnancies;
begin
  new.reds := s[1]; new.yellows := s[2]; new.trigger := s[1] >= 1 or s[2] >= 2;
  if tg_op = 'INSERT' and new.trigger then
    select * into g from pregnancies where id = new.pregnancy_id;
    perform notify_staff(new.clinic_id, array['medecin']::staff_role[], 'critical', 'Alerte obstétricale (MEOWS)',
      s[1] || ' signe(s) rouge(s), ' || s[2] || ' jaune(s) : examen médical demandé.', '/maternite/' || new.pregnancy_id || '/suites', g.patient_id);
  end if;
  return new;
end $$;
drop trigger if exists maternal_obs_before_trg on maternal_obs;
create trigger maternal_obs_before_trg before insert or update on maternal_obs for each row execute function maternal_obs_before();

-- ---------------------------------------------------------------- 5. Robson, césariennes et déclenchement
create table if not exists cs_decisions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  category text not null check (category in ('programmee', 'urgente')),
  indication text not null check (length(indication) between 3 and 500),
  decided_by uuid references profiles(id) on delete set null default auth.uid(),
  decided_at timestamptz not null default now(),
  second_by uuid references profiles(id) on delete set null,
  second_at timestamptz,
  second_agree boolean,
  second_note text,
  status text not null default 'active' check (status in ('active', 'annulee'))
);
select apply_tenant_policies('cs_decisions', array['admin', 'medecin']::staff_role[]);

create or replace function cs_second_opinion(p_decision uuid, p_agree boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare c cs_decisions;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  select * into c from cs_decisions where id = p_decision and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Décision introuvable'; end if;
  if c.decided_by = auth.uid() then raise exception 'Le second avis doit venir d''un autre médecin'; end if;
  if c.second_at is not null then raise exception 'Le second avis a déjà été donné'; end if;
  if not p_agree and coalesce(trim(p_note), '') = '' then raise exception 'Motivez le désaccord'; end if;
  update cs_decisions set second_by = auth.uid(), second_at = now(), second_agree = p_agree, second_note = nullif(trim(p_note), '') where id = c.id;
end $$;

-- une césarienne avant travail doit reposer sur une décision : urgente, ou programmée avec un second avis favorable (OMS 2018)
create or replace function deliveries_cs_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.mode = 'cesarienne' and new.labour_onset = 'cesarienne_avant_travail' and not exists (
      select 1 from cs_decisions where pregnancy_id = new.pregnancy_id and status = 'active'
        and (category = 'urgente' or (category = 'programmee' and second_agree))) then
    raise exception 'Césarienne avant travail : enregistrez la décision (urgente) ou le second avis favorable (programmée)';
  end if;
  if new.mode <> 'cesarienne' and new.labour_onset = 'cesarienne_avant_travail' then raise exception 'Début « césarienne avant travail » incompatible avec une naissance par voie basse'; end if;
  return new;
end $$;
drop trigger if exists deliveries_cs_guard_trg on deliveries;
create trigger deliveries_cs_guard_trg before insert or update on deliveries for each row execute function deliveries_cs_guard();

-- groupe de Robson d'un accouchement (1 à 10)
create or replace function robson_group(p_delivery uuid) returns int
language sql stable security definer set search_path = public as $$
  with x as (
    select d.labour_onset, d.presentation, d.ga_weeks, g.para, g.previous_cs,
      (select count(*) from newborns n where n.delivery_id = d.id) as fetuses
    from deliveries d join pregnancies g on g.id = d.pregnancy_id where d.id = p_delivery)
  select case
    when fetuses > 1 then 8
    when presentation = 'transverse' then 9
    when presentation = 'siege' and para = 0 then 6
    when presentation = 'siege' then 7
    when coalesce(ga_weeks, 40) < 37 then 10
    when previous_cs > 0 then 5
    when para = 0 and labour_onset = 'spontane' then 1
    when para = 0 then 2
    when labour_onset = 'spontane' then 3
    else 4 end
  from x
$$;

create or replace function robson_report(p_from date, p_to date)
returns table(grp int, women bigint, cs bigint)
language sql stable security definer set search_path = public as $$
  select robson_group(d.id), count(*), count(*) filter (where d.mode = 'cesarienne')
  from deliveries d where d.clinic_id = current_clinic_id() and d.delivered_at >= p_from and d.delivered_at < p_to + 1
  group by 1 order by 1
$$;

create table if not exists inductions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  indication text not null check (length(indication) between 3 and 300),
  dilation int not null check (dilation between 0 and 3),          -- sous-scores de Bishop (0 à 3, consistance et position 0 à 2)
  effacement int not null check (effacement between 0 and 3),
  station int not null check (station between 0 and 3),
  consistency int not null check (consistency between 0 and 2),
  position int not null check (position between 0 and 2),
  bishop int generated always as (dilation + effacement + station + consistency + position) stored,
  method text not null check (method in ('misoprostol', 'ocytocine', 'sonde_foley', 'amniotomie', 'dinoprostone')),
  started_at timestamptz not null default now(),
  outcome text check (outcome in ('voie_basse', 'cesarienne', 'echec', 'en_cours')) default 'en_cours',
  decided_by uuid references profiles(id) on delete set null default auth.uid()
);
select apply_tenant_policies('inductions', array['admin', 'medecin']::staff_role[]);

-- ---------------------------------------------------------------- 6. Suites de couches et néonatologie
create table if not exists postnatal_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  contact text not null check (contact in ('h24', 'j3', 'j7_14', 's6')),
  visit_date date not null default current_date,
  bleeding text check (bleeding in ('normal', 'abondant', 'aucun')),
  sys int, dia int, temp numeric,
  uterus text check (uterus in ('involue', 'mou', 'douloureux')),
  perineum text, breasts text,
  epds int check (epds between 0 and 30),                       -- échelle d'Édimbourg (dépression post-natale)
  breastfeeding text check (breastfeeding in ('exclusif', 'mixte', 'artificiel')),
  contraception text,
  danger_signs text[] not null default '{}',
  notes text,
  seen_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (pregnancy_id, contact)
);
select apply_tenant_policies('postnatal_visits', array['admin', 'medecin', 'infirmier']::staff_role[]);

create table if not exists newborn_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  newborn_id uuid not null references newborns(id) on delete cascade,
  checked_at timestamptz not null default now(),
  contact text check (contact in ('h24', 'j3', 'j7_14', 's6', 'neonat')),
  weight_g int check (weight_g between 300 and 8000),
  length_cm numeric check (length_cm between 20 and 70),
  head_cm numeric check (head_cm between 15 and 50),
  temp numeric check (temp between 30 and 43),
  bilirubin int check (bilirubin between 0 and 900),             -- bilirubine totale (µmol/l)
  feeding text check (feeding in ('sein_exclusif', 'mixte', 'lait_artificiel', 'sonde', 'perfusion')),
  kangaroo_hours numeric check (kangaroo_hours between 0 and 24),
  cord text check (cord in ('propre', 'suintant', 'infecte')),
  danger_signs text[] not null default '{}',
  note text,
  checked_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists newborn_checks_nb on newborn_checks(newborn_id, checked_at);
select apply_tenant_policies('newborn_checks', array['admin', 'medecin', 'infirmier']::staff_role[]);
alter table newborns add column if not exists neonatal_unit boolean not null default false;
alter table newborns add column if not exists unit_admitted_at timestamptz;
alter table newborns add column if not exists unit_discharged_at timestamptz;
alter table newborns add column if not exists unit_reason text;

-- ---------------------------------------------------------------- 7. Revue des décès maternels et périnatals
create table if not exists mortality_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('deces_maternel', 'deces_neonatal', 'mort_ne')),
  pregnancy_id uuid references pregnancies(id) on delete set null,
  newborn_id uuid references newborns(id) on delete set null,
  death_id uuid references death_certificates(id) on delete set null,
  event_at timestamptz not null,
  status text not null default 'a_revoir' check (status in ('a_revoir', 'revue')),
  reviewed_on date,
  participants text,
  cause text,
  delay1 boolean, delay2 boolean, delay3 boolean,                -- retard à décider, à atteindre, à recevoir des soins adaptés
  delays_note text,
  avoidable text check (avoidable in ('evitable', 'peut_etre', 'non')),
  actions text,
  reviewed_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists mortality_reviews_nb on mortality_reviews(newborn_id) where newborn_id is not null;
create unique index if not exists mortality_reviews_death on mortality_reviews(death_id) where death_id is not null;
select apply_tenant_policies('mortality_reviews', array['admin', 'medecin', 'direction', 'qualite']::staff_role[]);

create or replace function newborns_review() returns trigger language plpgsql security definer set search_path = public as $$
declare d deliveries;
begin
  if not new.alive then
    select * into d from deliveries where id = new.delivery_id;
    insert into mortality_reviews(clinic_id, kind, pregnancy_id, newborn_id, event_at)
      values (new.clinic_id, 'mort_ne', d.pregnancy_id, new.id, d.delivered_at) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists newborns_review_trg on newborns;
create trigger newborns_review_trg after insert on newborns for each row execute function newborns_review();

create or replace function deaths_review() returns trigger language plpgsql security definer set search_path = public as $$
declare nb newborns; bd date; g uuid;
begin
  select birth_date into bd from patients where id = new.patient_id;
  if new.pregnancy in ('enceinte', 'moins_42j') then
    select id into g from pregnancies where patient_id = new.patient_id order by created_at desc limit 1;
    insert into mortality_reviews(clinic_id, kind, pregnancy_id, death_id, event_at) values (new.clinic_id, 'deces_maternel', g, new.id, new.died_at) on conflict do nothing;
  elsif bd is not null and new.died_at::date - bd <= 28 then
    select * into nb from newborns where patient_id = new.patient_id;
    insert into mortality_reviews(clinic_id, kind, pregnancy_id, newborn_id, death_id, event_at)
      values (new.clinic_id, 'deces_neonatal', (select pregnancy_id from deliveries where id = nb.delivery_id), nb.id, new.id, new.died_at) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists deaths_review_trg on death_certificates;
create trigger deaths_review_trg after insert on death_certificates for each row execute function deaths_review();

create or replace function mortality_review_save(p_review uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'direction', 'qualite') then raise exception 'Réservé au comité de revue'; end if;
  if coalesce(trim(p->>'cause'), '') = '' or coalesce(trim(p->>'actions'), '') = '' or (p->>'avoidable') is null then
    raise exception 'Indiquez la cause, le caractère évitable et les actions correctrices'; end if;
  update mortality_reviews set status = 'revue', reviewed_on = coalesce((p->>'reviewed_on')::date, current_date), participants = nullif(trim(p->>'participants'), ''),
    cause = trim(p->>'cause'), delay1 = coalesce((p->>'delay1')::boolean, false), delay2 = coalesce((p->>'delay2')::boolean, false), delay3 = coalesce((p->>'delay3')::boolean, false),
    delays_note = nullif(trim(p->>'delays_note'), ''), avoidable = p->>'avoidable', actions = trim(p->>'actions'), reviewed_by = auth.uid()
  where id = p_review and clinic_id = current_clinic_id();
  if not found then raise exception 'Revue introuvable'; end if;
end $$;

-- ---------------------------------------------------------------- indicateurs
create or replace function maternity_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select * from deliveries where clinic_id = current_clinic_id() and delivered_at >= p_from and delivered_at < p_to + 1),
  b as (select pb.* from pph_bundles pb join d on d.id = pb.delivery_id)
  select jsonb_build_object(
    'deliveries', (select count(*) from d),
    'cs', (select count(*) from d where mode = 'cesarienne'),
    'measured', (select count(*) from d where exists (select 1 from pph_measures m where m.delivery_id = d.id)),
    'pph', (select count(*) from b),
    'pph_complete', (select count(*) from b where massage_at is not null and oxytocic_at is not null and txa_at is not null and iv_at is not null and exam_at is not null),
    'pph_median_min', (select percentile_cont(0.5) within group (order by extract(epoch from (greatest(massage_at, oxytocic_at, txa_at, iv_at, exam_at) - triggered_at)) / 60)
                        from b where massage_at is not null and oxytocic_at is not null and txa_at is not null and iv_at is not null and exam_at is not null),
    'severe', (select count(*) from d where blood_loss_ml >= 1000),
    'checklist_full', (select count(*) from d where (select count(*) from birth_checklists c where c.pregnancy_id = d.pregnancy_id) = 4),
    'lcg', (select count(*) from labour_records r where r.clinic_id = current_clinic_id() and r.tool = 'lcg' and r.started_at >= p_from and r.started_at < p_to + 1),
    'reviews_due', (select count(*) from mortality_reviews where clinic_id = current_clinic_id() and status = 'a_revoir'),
    'reviews_done', (select count(*) from mortality_reviews where clinic_id = current_clinic_id() and status = 'revue' and reviewed_on between p_from and p_to))
$$;

-- ---------------------------------------------------------------- droits
grant select, insert, update, delete on birth_checklists, pph_measures, pph_bundles, maternal_obs, cs_decisions, inductions, postnatal_visits, newborn_checks, mortality_reviews to authenticated;
grant all on birth_checklists, pph_measures, pph_bundles, maternal_obs, cs_decisions, inductions, postnatal_visits, newborn_checks, mortality_reviews to service_role;
revoke insert, update, delete on pph_bundles, mortality_reviews from authenticated;
do $$ declare t text; begin
  foreach t in array array['birth_checklists', 'pph_measures', 'pph_bundles', 'maternal_obs', 'cs_decisions', 'inductions', 'postnatal_visits', 'newborn_checks', 'mortality_reviews'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function open_labour(uuid, timestamptz, timestamptz, text, text), add_lcg_obs(uuid, jsonb), pph_measure(uuid, int, int, text[]), pph_step(uuid, text, text),
  pph_close(uuid, text, text), cs_second_opinion(uuid, boolean, text), robson_group(uuid), robson_report(date, date), mortality_review_save(uuid, jsonb),
  maternity_indicators(date, date) from public, anon;
grant execute on function open_labour(uuid, timestamptz, timestamptz, text, text), add_lcg_obs(uuid, jsonb), pph_measure(uuid, int, int, text[]), pph_step(uuid, text, text),
  pph_close(uuid, text, text), cs_second_opinion(uuid, boolean, text), robson_group(uuid), robson_report(date, date), mortality_review_save(uuid, jsonb),
  maternity_indicators(date, date) to authenticated, service_role;

-- ---------------------------------------------------------------- données de démonstration : un accouchement compliqué d'HPP, une revue de mort-né
do $$ declare c uuid; g pregnancies; d uuid; b uuid; nb uuid;
begin
  for c in select id from clinics loop
    select * into g from pregnancies where clinic_id = c and status = 'accouchee' order by created_at limit 1;
    if g.id is null then continue; end if;
    select id into d from deliveries where pregnancy_id = g.id;
    if d is null or exists (select 1 from pph_measures where delivery_id = d) then continue; end if;
    insert into pph_measures(clinic_id, delivery_id, measured_at, minutes, volume_ml, signs, measured_by)
      select c, d, delivered_at + interval '15 minutes', 15, 250, '{}', null from deliveries where id = d;
    insert into pph_measures(clinic_id, delivery_id, measured_at, minutes, volume_ml, signs, measured_by)
      select c, d, delivered_at + interval '30 minutes', 30, 550, '{pouls > 100}', null from deliveries where id = d;
    insert into pph_bundles(clinic_id, delivery_id, triggered_at, trigger_volume, trigger_reason, massage_at, oxytocic_at, txa_at, iv_at, exam_at, oxytocic_drug, exam_finding,
                            status, closed_at, outcome_note, final_loss_ml)
      select c, d, delivered_at + interval '30 minutes', 550, 'Perte sanguine ≥ 500 ml', delivered_at + interval '32 minutes', delivered_at + interval '33 minutes',
             delivered_at + interval '36 minutes', delivered_at + interval '35 minutes', delivered_at + interval '40 minutes', 'Ocytocine 10 UI IV lente', 'Atonie utérine',
             'controlee', delivered_at + interval '90 minutes', 'Saignement contrôlé, utérus tonique', 650 from deliveries where id = d;
    update deliveries set blood_loss_ml = greatest(coalesce(blood_loss_ml, 0), 650) where id = d;
    insert into birth_checklists(clinic_id, pregnancy_id, pause, items, missing, done_by, done_at)
      select c, g.id, x, '{}'::jsonb, 0, null, delivered_at from deliveries, unnest(array['admission', 'avant_expulsion', 'apres_naissance']) x where id = d on conflict do nothing;
  end loop;
end $$;

-- revues à ouvrir pour les mort-nés et décès maternels déjà enregistrés
insert into mortality_reviews(clinic_id, kind, pregnancy_id, newborn_id, event_at)
  select n.clinic_id, 'mort_ne', d.pregnancy_id, n.id, d.delivered_at from newborns n join deliveries d on d.id = n.delivery_id where not n.alive
  on conflict do nothing;
insert into mortality_reviews(clinic_id, kind, pregnancy_id, death_id, event_at)
  select dc.clinic_id, 'deces_maternel', (select id from pregnancies g where g.patient_id = dc.patient_id order by created_at desc limit 1), dc.id, dc.died_at
  from death_certificates dc where dc.pregnancy in ('enceinte', 'moins_42j') on conflict do nothing;
