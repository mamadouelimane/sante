-- Lot 106 : laboratoire au niveau ISO 15189:2022.
--  * Suivi de chaque tube (code-barres unique) : prélevé, reçu, analysé, conservé, détruit ; non-conformités et nouveau prélèvement.
--  * Résultats paramètre par paramètre : valeurs de référence selon l'âge, le sexe et la grossesse, drapeaux, valeurs critiques,
--    comparaison avec le résultat précédent (delta check, CLSI EP33).
--  * Validation technique puis biologique ; validation automatique paramétrable (CLSI AUTO10/AUTO15), désactivée par défaut.
--  * Valeurs critiques en boucle fermée : appel tracé (personne prévenue, relecture), relance au-delà de 30 minutes.
--  * Examens ajoutés sur un tube déjà reçu et examens réflexes ; délais de rendu mesurés ; anatomie pathologique ;
--    évaluations externes de la qualité et habilitations du personnel.

-- ---------------------------------------------------------------- catalogue
alter table lab_tests add column if not exists tube text not null default 'sec';
alter table lab_tests drop constraint if exists lab_tests_tube_check;
alter table lab_tests add constraint lab_tests_tube_check check (tube in ('sec', 'edta', 'citrate', 'heparine', 'fluorure', 'urine', 'selles', 'lcr', 'ecouvillon', 'sang_total', 'autre'));
alter table lab_tests add column if not exists tat_target_min int not null default 240 check (tat_target_min between 10 and 20160);
alter table lab_tests add column if not exists autoverify boolean not null default false;
alter table lab_tests add column if not exists autoverify_by uuid references profiles(id) on delete set null;
alter table lab_tests add column if not exists autoverify_at timestamptz;
update lab_tests set tube = case
  when name ~* 'NFS|numération|hémogramme|groupe|goutte|TDR|HbA1c|plaquettes' then 'edta'
  when name ~* 'TP|TCA|INR|fibrinog|coagul|D-dim' then 'citrate'
  when name ~* 'glyc' then 'fluorure'
  when name ~* 'ECBU|urine|protéinurie' then 'urine'
  when name ~* 'selles|KOP|coproc' then 'selles'
  when name ~* 'LCR|ponction lombaire' then 'lcr'
  else tube end
where tube = 'sec';
update lab_tests set tat_target_min = 60 where name ~* 'TDR|goutte|groupe' and tat_target_min = 240;

alter table lab_orders add column if not exists urgency text not null default 'routine';
alter table lab_orders drop constraint if exists lab_orders_urgency_check;
alter table lab_orders add constraint lab_orders_urgency_check check (urgency in ('routine', 'urgent'));
alter table lab_orders add column if not exists pregnant boolean not null default false;

-- ---------------------------------------------------------------- 1. tubes
create sequence if not exists lab_specimen_seq start 100001;
create table if not exists lab_specimens (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references lab_orders(id) on delete cascade,
  barcode text not null unique default ('S' || nextval('lab_specimen_seq')),
  tube text not null,
  items uuid[] not null default '{}',
  status text not null default 'a_prelever' check (status in ('a_prelever', 'preleve', 'recu', 'rejete', 'analyse', 'conserve', 'detruit')),
  collected_at timestamptz, collected_by uuid references profiles(id) on delete set null,
  received_at timestamptz, received_by uuid references profiles(id) on delete set null,
  analysed_at timestamptz,
  stored_at timestamptz, storage_location text,
  destroyed_at timestamptz,
  rejection_reason text check (rejection_reason in ('hemolyse', 'coagule', 'mal_identifie', 'volume_insuffisant', 'tube_inadapte', 'delai_depasse', 'non_recu', 'autre')),
  rejection_note text, rejected_at timestamptz, rejected_by uuid references profiles(id) on delete set null,
  replaces uuid references lab_specimens(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists lab_specimens_order on lab_specimens(order_id);
select apply_tenant_policies('lab_specimens', array['admin', 'labo', 'infirmier', 'medecin']::staff_role[]);

-- un tube par type de tube et par demande, créé à l'ajout de chaque examen
create or replace function lab_items_specimen() returns trigger language plpgsql security definer set search_path = public as $$
declare t text; s uuid;
begin
  select coalesce(lt.tube, 'sec') into t from lab_tests lt where lt.id = new.test_id;
  t := coalesce(t, 'sec');
  select id into s from lab_specimens where order_id = new.order_id and tube = t and status in ('a_prelever', 'preleve', 'recu') order by created_at limit 1;
  if s is null then
    insert into lab_specimens(clinic_id, order_id, tube, items) values (new.clinic_id, new.order_id, t, array[new.id]);
  else
    update lab_specimens set items = array_append(items, new.id) where id = s;
  end if;
  return new;
end $$;
drop trigger if exists lab_items_specimen_trg on lab_order_items;
create trigger lab_items_specimen_trg after insert on lab_order_items for each row execute function lab_items_specimen();

create or replace function lab_specimen_step(p_specimen uuid, p_step text, p_reason text default null, p_note text default null, p_location text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare s lab_specimens; o lab_orders; v uuid;
begin
  if not has_role('admin', 'labo', 'infirmier', 'medecin') then raise exception 'Réservé aux soignants et au laboratoire'; end if;
  select * into s from lab_specimens where id = p_specimen and clinic_id = current_clinic_id();
  if s.id is null then raise exception 'Tube introuvable'; end if;
  select * into o from lab_orders where id = s.order_id;
  case p_step
    when 'preleve' then
      if s.status <> 'a_prelever' then raise exception 'Tube déjà prélevé'; end if;
      update lab_specimens set status = 'preleve', collected_at = now(), collected_by = auth.uid() where id = s.id;
      update lab_orders set status = 'prelevee' where id = s.order_id and status = 'demandee';
    when 'recu' then
      if not has_role('admin', 'labo') then raise exception 'Réception réservée au laboratoire'; end if;
      if s.status = 'recu' then raise exception 'Tube déjà réceptionné'; end if;
      if s.status not in ('a_prelever', 'preleve') then raise exception 'Tube non réceptionnable (%)', s.status; end if;
      update lab_specimens set status = 'recu', received_at = now(), received_by = auth.uid(), collected_at = coalesce(collected_at, now()) where id = s.id;
      update lab_orders set status = 'prelevee' where id = s.order_id and status = 'demandee';
    when 'rejete' then
      if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
      if p_reason is null then raise exception 'Indiquez le motif de non-conformité'; end if;
      if s.status in ('rejete', 'detruit') then raise exception 'Tube déjà rejeté ou détruit'; end if;
      update lab_specimens set status = 'rejete', rejection_reason = p_reason, rejection_note = nullif(trim(p_note), ''), rejected_at = now(), rejected_by = auth.uid() where id = s.id;
      -- nouveau prélèvement demandé
      insert into lab_specimens(clinic_id, order_id, tube, items, replaces) values (s.clinic_id, s.order_id, s.tube, s.items, s.id) returning id into v;
      perform notify_staff(s.clinic_id, array['infirmier', 'medecin']::staff_role[], 'warn', 'Tube refusé par le laboratoire',
        'Nouveau prélèvement nécessaire (' || replace(p_reason, '_', ' ') || ') : ' || (select string_agg(test_name, ', ') from lab_order_items where id = any(s.items)),
        '/labo/' || s.order_id, o.patient_id);
      return v;
    when 'conserve' then
      if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
      update lab_specimens set status = 'conserve', stored_at = now(), storage_location = nullif(trim(p_location), ''), analysed_at = coalesce(analysed_at, now()) where id = s.id and status in ('recu', 'analyse');
    when 'detruit' then
      if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
      update lab_specimens set status = 'detruit', destroyed_at = now() where id = s.id and status in ('recu', 'analyse', 'conserve');
    else raise exception 'Étape inconnue';
  end case;
  return s.id;
end $$;

-- ---------------------------------------------------------------- 2. valeurs de référence et résultats structurés
create table if not exists lab_reference_ranges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  test_id uuid not null references lab_tests(id) on delete cascade,
  parameter text not null,
  sex text check (sex in ('M', 'F')),
  age_min_days int not null default 0,
  age_max_days int not null default 54750,
  pregnant boolean,
  low numeric, high numeric, crit_low numeric, crit_high numeric
);
select apply_tenant_policies('lab_reference_ranges', array['admin', 'labo']::staff_role[]);

create table if not exists lab_delta_rules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  parameter text not null,
  max_abs numeric, max_pct numeric,
  window_days int not null default 7,
  unique (clinic_id, parameter)
);
select apply_tenant_policies('lab_delta_rules', array['admin', 'labo']::staff_role[]);

create table if not exists lab_result_values (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references lab_orders(id) on delete cascade,
  item_id uuid not null references lab_order_items(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  test_id uuid references lab_tests(id) on delete set null,
  parameter text not null,
  value_text text not null,
  value_num numeric,
  unit text,
  ref_low numeric, ref_high numeric,
  flag text check (flag in ('N', 'L', 'H', 'LL', 'HH')),
  critical boolean not null default false,
  delta_prev numeric, delta_flag boolean not null default false,
  status text not null default 'saisi' check (status in ('saisi', 'valide_tech', 'valide_bio', 'auto')),
  tech_by uuid references profiles(id) on delete set null, tech_at timestamptz,
  bio_by uuid references profiles(id) on delete set null, bio_at timestamptz,
  recorded_at timestamptz not null default now(),
  unique (item_id, parameter)
);
create index if not exists lab_result_values_patient on lab_result_values(patient_id, parameter, recorded_at desc);
select apply_tenant_policies('lab_result_values', array['admin', 'labo']::staff_role[]);

create table if not exists lab_reflex_rules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  test_id uuid not null references lab_tests(id) on delete cascade,
  parameter text not null,
  operator text not null check (operator in ('>', '<', '=')),
  threshold text not null,
  reflex_test_id uuid not null references lab_tests(id) on delete cascade,
  note text
);
select apply_tenant_policies('lab_reflex_rules', array['admin', 'labo']::staff_role[]);

create table if not exists lab_critical_calls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references lab_orders(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  detail text not null,
  detected_at timestamptz not null default now(),
  called_at timestamptz, called_by uuid references profiles(id) on delete set null,
  recipient text, recipient_role text, read_back boolean, note text,
  escalated_at timestamptz,
  status text not null default 'a_appeler' check (status in ('a_appeler', 'appele', 'injoignable'))
);
select apply_tenant_policies('lab_critical_calls', array['admin', 'labo']::staff_role[]);

-- structure les résultats d'une demande (JSON saisi ou reçu des automates) paramètre par paramètre
-- p_mode : 'save' (enregistrement, validation automatique possible), 'tech' (validation technique), 'bio' (validation biologique)
create or replace function lab_structure(p_order uuid, p_mode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o lab_orders; pt patients; r lab_results; it record; p jsonb; val text; vnum numeric; lo numeric; hi numeric; clo numeric; chi numeric; rr lab_reference_ranges;
  age_d int; prev numeric; dr lab_delta_rules; dflag boolean; fl text; crit boolean; reflexes text[] := '{}'; rf record; auto_ok boolean := true; n int := 0;
  crit_list text[] := '{}';
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  select * into o from lab_orders where id = p_order and clinic_id = current_clinic_id();
  if o.id is null then raise exception 'Demande introuvable'; end if;
  select * into pt from patients where id = o.patient_id;
  select * into r from lab_results where order_id = o.id;
  if r.order_id is null then return jsonb_build_object('values', 0); end if;
  age_d := case when pt.birth_date is null then 365 * 30 else (current_date - pt.birth_date) end;
  for it in select i.id, i.test_id, i.test_name, i.parameters, lt.autoverify from lab_order_items i left join lab_tests lt on lt.id = i.test_id where i.order_id = o.id loop
    if not coalesce(it.autoverify, false) then auto_ok := false; end if;
    for p in select * from jsonb_array_elements(case when jsonb_typeof(it.parameters) = 'array' and jsonb_array_length(it.parameters) > 0 then it.parameters else '[{"name":"Résultat"}]'::jsonb end) loop
      val := r.results -> it.id::text ->> (p->>'name');
      if val is null or trim(val) = '' then auto_ok := false; continue; end if;
      vnum := case when replace(trim(val), ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$' then replace(trim(val), ',', '.')::numeric end;
      lo := (p->>'min')::numeric; hi := (p->>'max')::numeric; clo := (p->>'crit_min')::numeric; chi := (p->>'crit_max')::numeric;
      select * into rr from lab_reference_ranges x where x.test_id = it.test_id and x.parameter = p->>'name'
        and (x.sex is null or x.sex = pt.sex) and age_d between x.age_min_days and x.age_max_days and (x.pregnant is null or x.pregnant = o.pregnant)
        order by (x.sex is not null)::int + (x.pregnant is not null)::int desc, (x.age_max_days - x.age_min_days) limit 1;
      if rr.id is not null then lo := coalesce(rr.low, lo); hi := coalesce(rr.high, hi); clo := coalesce(rr.crit_low, clo); chi := coalesce(rr.crit_high, chi); end if;
      fl := case when vnum is null then null when clo is not null and vnum < clo then 'LL' when chi is not null and vnum > chi then 'HH'
                 when lo is not null and vnum < lo then 'L' when hi is not null and vnum > hi then 'H' when lo is not null or hi is not null then 'N' end;
      crit := coalesce(fl in ('LL', 'HH'), false);
      -- delta check : dernier résultat validé du même paramètre chez ce patient
      dflag := false; prev := null;
      select * into dr from lab_delta_rules where clinic_id = o.clinic_id and parameter = p->>'name';
      if vnum is not null then
        select value_num into prev from lab_result_values v where v.patient_id = pt.id and v.parameter = p->>'name' and v.order_id <> o.id and v.value_num is not null
          and v.status in ('valide_bio', 'auto') and v.recorded_at > now() - make_interval(days => coalesce(dr.window_days, 7)) order by v.recorded_at desc limit 1;
        if prev is not null and dr.id is not null then
          dflag := (dr.max_abs is not null and abs(vnum - prev) > dr.max_abs) or (dr.max_pct is not null and prev <> 0 and abs(vnum - prev) / abs(prev) * 100 > dr.max_pct);
        end if;
      end if;
      if fl in ('L', 'H', 'LL', 'HH') or dflag or (vnum is null and (lo is not null or hi is not null)) then auto_ok := false; end if;
      insert into lab_result_values(clinic_id, order_id, item_id, patient_id, test_id, parameter, value_text, value_num, unit, ref_low, ref_high, flag, critical, delta_prev, delta_flag)
        values (o.clinic_id, o.id, it.id, pt.id, it.test_id, p->>'name', trim(val), vnum, p->>'unit', lo, hi, fl, crit, prev, dflag)
        on conflict (item_id, parameter) do update set value_text = excluded.value_text, value_num = excluded.value_num, unit = excluded.unit, ref_low = excluded.ref_low,
          ref_high = excluded.ref_high, flag = excluded.flag, critical = excluded.critical, delta_prev = excluded.delta_prev, delta_flag = excluded.delta_flag, recorded_at = now();
      if crit then crit_list := crit_list || (it.test_name || ' — ' || (p->>'name') || ' : ' || trim(val) || coalesce(' ' || (p->>'unit'), '')); end if;
      n := n + 1;
      -- examens réflexes
      for rf in select x.*, t2.name as reflex_name, t2.price as reflex_price, t2.parameters as reflex_params from lab_reflex_rules x join lab_tests t2 on t2.id = x.reflex_test_id
                where x.test_id = it.test_id and x.parameter = p->>'name' loop
        if ((rf.operator = '>' and vnum is not null and vnum > rf.threshold::numeric) or (rf.operator = '<' and vnum is not null and vnum < rf.threshold::numeric)
            or (rf.operator = '=' and lower(trim(val)) like lower(rf.threshold) || '%'))
           and not exists (select 1 from lab_order_items where order_id = o.id and test_id = rf.reflex_test_id) then
          insert into lab_order_items(clinic_id, order_id, test_id, test_name, price, parameters) values (o.clinic_id, o.id, rf.reflex_test_id, rf.reflex_name, rf.reflex_price, rf.reflex_params);
          reflexes := reflexes || rf.reflex_name;
          auto_ok := false;
        end if;
      end loop;
    end loop;
  end loop;
  if cardinality(reflexes) > 0 and o.status = 'validee' then update lab_orders set status = 'resultats' where id = o.id; end if;
  if p_mode = 'tech' then
    update lab_result_values set status = 'valide_tech', tech_by = auth.uid(), tech_at = now() where order_id = o.id and status = 'saisi';
  elsif p_mode = 'bio' then
    update lab_result_values set status = 'valide_bio', bio_by = auth.uid(), bio_at = now(), tech_by = coalesce(tech_by, auth.uid()), tech_at = coalesce(tech_at, now()) where order_id = o.id;
    update lab_specimens set status = 'analyse', analysed_at = coalesce(analysed_at, now()) where order_id = o.id and status = 'recu';
  elsif p_mode = 'save' and auto_ok and n > 0 and cardinality(crit_list) = 0 and not exists (
      select 1 from lab_specimens where order_id = o.id and status in ('a_prelever', 'rejete') and not exists (select 1 from lab_specimens s2 where s2.replaces = lab_specimens.id and s2.status not in ('a_prelever', 'rejete'))) then
    -- validation automatique : toutes les valeurs normales, sans écart avec l'antérieur, examens autorisés par le biologiste
    update lab_result_values set status = 'auto', bio_at = now() where order_id = o.id;
    update lab_results set validated_at = now(), validated_by = null,
      comment = trim(coalesce(comment, '') || E'\n[Validation automatique selon les règles du laboratoire (valeurs normales, sans écart avec l''antérieur)]') where order_id = o.id;
    update lab_orders set status = 'validee' where id = o.id;
    update lab_specimens set status = 'analyse', analysed_at = coalesce(analysed_at, now()) where order_id = o.id and status = 'recu';
    return jsonb_build_object('values', n, 'auto', true, 'reflexes', to_jsonb(reflexes));
  end if;
  if p_mode = 'bio' and cardinality(crit_list) > 0 then
    insert into lab_critical_calls(clinic_id, order_id, patient_id, detail)
      select o.clinic_id, o.id, o.patient_id, array_to_string(crit_list, ' ; ')
      where not exists (select 1 from lab_critical_calls where order_id = o.id and status = 'a_appeler');
  end if;
  return jsonb_build_object('values', n, 'auto', false, 'reflexes', to_jsonb(reflexes), 'critical', to_jsonb(crit_list));
end $$;

create or replace function lab_critical_call(p_call uuid, p_status text, p_recipient text, p_role text, p_read_back boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  if p_status = 'appele' and (coalesce(trim(p_recipient), '') = '' or not coalesce(p_read_back, false)) then
    raise exception 'Notez la personne prévenue et confirmez qu''elle a relu le résultat'; end if;
  if p_status = 'injoignable' and coalesce(trim(p_note), '') = '' then raise exception 'Indiquez les tentatives d''appel'; end if;
  update lab_critical_calls set status = p_status, called_at = now(), called_by = auth.uid(), recipient = nullif(trim(p_recipient), ''), recipient_role = nullif(trim(p_role), ''),
    read_back = p_read_back, note = nullif(trim(p_note), '')
  where id = p_call and clinic_id = current_clinic_id() and status = 'a_appeler';
  if not found then raise exception 'Appel introuvable ou déjà tracé'; end if;
  if p_status = 'injoignable' then
    perform notify_staff(current_clinic_id(), array['medecin']::staff_role[], 'critical', 'Valeur critique : prescripteur injoignable',
      (select detail from lab_critical_calls where id = p_call), '/labo/' || (select order_id from lab_critical_calls where id = p_call), (select patient_id from lab_critical_calls where id = p_call));
  end if;
end $$;

-- relance : valeur critique non transmise après 30 minutes → médecins (garde)
create or replace function lab_escalate_critical() returns int
language plpgsql security definer set search_path = public as $$
declare c lab_critical_calls; n int := 0;
begin
  for c in select * from lab_critical_calls where clinic_id = current_clinic_id() and status = 'a_appeler' and escalated_at is null and detected_at < now() - interval '30 minutes' loop
    update lab_critical_calls set escalated_at = now() where id = c.id;
    perform notify_staff(c.clinic_id, array['medecin', 'admin']::staff_role[], 'critical', 'Valeur critique non transmise', c.detail, '/labo/' || c.order_id, c.patient_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- examen ajouté sur un tube déjà reçu (moins de 24 h) ou nouveau tube
create or replace function lab_add_test(p_order uuid, p_test uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o lab_orders; t lab_tests; s lab_specimens;
begin
  if not has_role('admin', 'labo', 'medecin') then raise exception 'Réservé au laboratoire et aux médecins'; end if;
  select * into o from lab_orders where id = p_order and clinic_id = current_clinic_id();
  select * into t from lab_tests where id = p_test and clinic_id = current_clinic_id();
  if o.id is null or t.id is null then raise exception 'Demande ou examen introuvable'; end if;
  if o.status = 'annulee' then raise exception 'Demande annulée'; end if;
  if exists (select 1 from lab_order_items where order_id = o.id and test_id = t.id) then raise exception 'Examen déjà demandé'; end if;
  select * into s from lab_specimens where order_id = o.id and tube = t.tube and status in ('recu', 'analyse', 'conserve') and received_at > now() - interval '24 hours' order by received_at desc limit 1;
  insert into lab_order_items(clinic_id, order_id, test_id, test_name, price, parameters) values (o.clinic_id, o.id, t.id, t.name, t.price, t.parameters);
  if o.status = 'validee' then update lab_orders set status = 'resultats' where id = o.id; end if;
  if s.id is not null then
    -- le déclencheur a créé un tube à prélever : on rattache l'examen au tube déjà reçu
    delete from lab_specimens where order_id = o.id and tube = t.tube and status = 'a_prelever' and cardinality(items) = 1
      and items[1] = (select id from lab_order_items where order_id = o.id and test_id = t.id);
    update lab_specimens set items = array_append(items, (select id from lab_order_items where order_id = o.id and test_id = t.id)) where id = s.id;
    return 'meme_tube';
  end if;
  return 'nouveau_tube';
end $$;

-- activation de la validation automatique par le biologiste (examen par examen)
create or replace function lab_set_autoverify(p_test uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  update lab_tests set autoverify = p_on, autoverify_by = auth.uid(), autoverify_at = now() where id = p_test and clinic_id = current_clinic_id();
  if not found then raise exception 'Examen introuvable'; end if;
end $$;
revoke all on function lab_set_autoverify(uuid, boolean) from public, anon;
grant execute on function lab_set_autoverify(uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------- 3. anatomie pathologique
create table if not exists pathology_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text,
  patient_id uuid not null references patients(id) on delete cascade,
  requested_by uuid references profiles(id) on delete set null,
  specimen_type text not null check (specimen_type in ('biopsie', 'piece_operatoire', 'cytologie', 'frottis', 'autre')),
  site text not null,
  clinical_info text,
  received_at timestamptz not null default now(),
  macroscopy text, blocks int check (blocks between 0 and 500), slides int check (slides between 0 and 2000), block_labels text,
  microscopy text, conclusion text,
  malignant boolean,
  tnm_t text, tnm_n text, tnm_m text, grade text, margins text check (margins in ('saines', 'atteintes', 'non_evaluables')),
  icdo text,
  status text not null default 'recu' check (status in ('recu', 'macroscopie', 'microscopie', 'valide')),
  validated_by uuid references profiles(id) on delete set null, validated_at timestamptz,
  reader uuid references profiles(id) on delete set null,
  second_reader uuid references profiles(id) on delete set null, second_agree boolean, second_note text,
  created_by uuid references profiles(id) on delete set null default auth.uid()
);
select apply_tenant_policies('pathology_cases', array['admin', 'labo', 'medecin']::staff_role[]);
create or replace function pathology_number() returns trigger language plpgsql as $$
begin
  if new.number is null then
    new.number := 'ACP-' || to_char(now(), 'YYYY') || '-' || lpad((select count(*) + 1 from pathology_cases where clinic_id = new.clinic_id and number like 'ACP-' || to_char(now(), 'YYYY') || '-%')::text, 5, '0');
  end if;
  return new;
end $$;
drop trigger if exists pathology_number_trg on pathology_cases;
create trigger pathology_number_trg before insert on pathology_cases for each row execute function pathology_number();

alter table pathology_cases add column if not exists reader uuid references profiles(id) on delete set null;
create or replace function pathology_validate(p_case uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c pathology_cases;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  select * into c from pathology_cases where id = p_case and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Dossier introuvable'; end if;
  if coalesce(trim(c.macroscopy), '') = '' or coalesce(trim(c.microscopy), '') = '' or coalesce(trim(c.conclusion), '') = '' then
    raise exception 'Macroscopie, microscopie et conclusion sont obligatoires'; end if;
  if c.malignant and (c.tnm_t is null or c.margins is null) then raise exception 'Tumeur maligne : renseignez au moins le pT et les marges'; end if;
  if c.malignant and not coalesce(c.second_agree, false) then raise exception 'Tumeur maligne : une double lecture concordante est requise avant validation'; end if;
  update pathology_cases set status = 'valide', validated_by = auth.uid(), validated_at = now() where id = c.id;
  if c.requested_by is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (c.clinic_id, c.requested_by, case when c.malignant then 'warn' else 'info' end, 'Compte rendu d''anatomie pathologique', c.number || ' : ' || left(c.conclusion, 150), '/labo/anapath/' || c.id, c.patient_id);
  end if;
end $$;

-- ---------------------------------------------------------------- 4. qualité : évaluations externes et habilitations
create table if not exists lab_eqa (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  scheme text not null,                         -- organisateur du programme (OMS, EQAS, réseau national…)
  test_id uuid references lab_tests(id) on delete set null,
  sample text not null,
  received_on date not null default current_date,
  result text, target text, z_score numeric,
  acceptable boolean,
  corrective_action text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists lab_competencies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  profile_id uuid not null references profiles(id) on delete cascade,
  area text not null,                           -- poste ou examen habilité
  assessed_on date not null default current_date,
  valid_until date not null,
  assessor uuid references profiles(id) on delete set null default auth.uid(),
  note text
);
select apply_tenant_policies('lab_eqa', array['admin', 'labo']::staff_role[]);
select apply_tenant_policies('lab_competencies', array['admin', 'labo']::staff_role[]);

create or replace function lab_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with o as (select * from lab_orders where clinic_id = current_clinic_id() and created_at >= p_from and created_at < p_to + 1),
  sp as (select s.* from lab_specimens s join o on o.id = s.order_id),
  tat as (select o.id, o.urgency, extract(epoch from (r.validated_at - coalesce((select min(collected_at) from lab_specimens s where s.order_id = o.id), o.created_at))) / 60 as minutes,
                 (select max(lt.tat_target_min) from lab_order_items i join lab_tests lt on lt.id = i.test_id where i.order_id = o.id) as target
          from o join lab_results r on r.order_id = o.id where r.validated_at is not null),
  cc as (select * from lab_critical_calls where clinic_id = current_clinic_id() and detected_at >= p_from and detected_at < p_to + 1)
  select jsonb_build_object(
    'orders', (select count(*) from o),
    'validated', (select count(*) from tat),
    'specimens', (select count(*) from sp),
    'rejected', (select count(*) from sp where status = 'rejete'),
    'rejections', (select coalesce(jsonb_object_agg(rejection_reason, n), '{}') from (select rejection_reason, count(*) n from sp where status = 'rejete' group by 1) x),
    'tat_median', (select percentile_cont(0.5) within group (order by minutes) from tat),
    'tat_on_time', (select count(*) from tat where minutes <= coalesce(target, 240) * case when urgency = 'urgent' then 0.25 else 1 end),
    'auto', (select count(distinct order_id) from lab_result_values v join o on o.id = v.order_id where v.status = 'auto'),
    'critical', (select count(*) from cc),
    'critical_on_time', (select count(*) from cc where called_at is not null and called_at <= detected_at + interval '30 minutes'),
    'critical_pending', (select count(*) from lab_critical_calls where clinic_id = current_clinic_id() and status = 'a_appeler'),
    'delta', (select count(*) from lab_result_values v join o on o.id = v.order_id where v.delta_flag),
    'qc_rejected', (select count(*) from lab_qc_runs where clinic_id = current_clinic_id() and run_at >= p_from and run_at < p_to + 1 and status = 'rejete'),
    'qc_runs', (select count(*) from lab_qc_runs where clinic_id = current_clinic_id() and run_at >= p_from and run_at < p_to + 1),
    'eqa', (select count(*) from lab_eqa where clinic_id = current_clinic_id() and received_on between p_from and p_to),
    'eqa_ok', (select count(*) from lab_eqa where clinic_id = current_clinic_id() and received_on between p_from and p_to and acceptable),
    'competencies_expired', (select count(*) from lab_competencies where clinic_id = current_clinic_id() and valid_until < current_date))
$$;

-- ---------------------------------------------------------------- droits
grant select, insert, update, delete on lab_specimens, lab_reference_ranges, lab_delta_rules, lab_result_values, lab_reflex_rules, lab_critical_calls, pathology_cases, lab_eqa, lab_competencies to authenticated;
grant all on lab_specimens, lab_reference_ranges, lab_delta_rules, lab_result_values, lab_reflex_rules, lab_critical_calls, pathology_cases, lab_eqa, lab_competencies to service_role;
grant usage on sequence lab_specimen_seq to authenticated, service_role;
revoke insert, update, delete on lab_result_values, lab_critical_calls from authenticated;
do $$ declare t text; begin
  foreach t in array array['lab_specimens', 'lab_reference_ranges', 'lab_delta_rules', 'lab_result_values', 'lab_reflex_rules', 'lab_critical_calls', 'pathology_cases', 'lab_eqa', 'lab_competencies'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function lab_specimen_step(uuid, text, text, text, text), lab_structure(uuid, text), lab_critical_call(uuid, text, text, text, boolean, text),
  lab_escalate_critical(), lab_add_test(uuid, uuid), pathology_validate(uuid), lab_indicators(date, date) from public, anon;
grant execute on function lab_specimen_step(uuid, text, text, text, text), lab_structure(uuid, text), lab_critical_call(uuid, text, text, text, boolean, text),
  lab_escalate_critical(), lab_add_test(uuid, uuid), pathology_validate(uuid), lab_indicators(date, date) to authenticated, service_role;

-- ---------------------------------------------------------------- reprise et données de démonstration
-- tubes des demandes encore ouvertes
insert into lab_specimens(clinic_id, order_id, tube, items, status, collected_at)
  select o.clinic_id, o.id, coalesce(lt.tube, 'sec'), array_agg(i.id), case when o.status = 'demandee' then 'a_prelever' else 'recu' end,
         case when o.status = 'demandee' then null else o.created_at end
  from lab_orders o join lab_order_items i on i.order_id = o.id left join lab_tests lt on lt.id = i.test_id
  where o.status in ('demandee', 'prelevee', 'resultats') and not exists (select 1 from lab_specimens s where s.order_id = o.id)
  group by o.clinic_id, o.id, coalesce(lt.tube, 'sec'), o.status, o.created_at;
update lab_specimens set received_at = collected_at where status = 'recu' and received_at is null;

-- règles de delta check usuelles (limites issues de la variation biologique ; à adapter par le biologiste)
insert into lab_delta_rules(clinic_id, parameter, max_abs, max_pct, window_days)
  select c.id, x.p, x.a, x.pct, 7 from clinics c, (values ('Hémoglobine', 2.0, null::numeric), ('Plaquettes', null, 50), ('Globules blancs', null, 100), ('Créatinine', null, 50),
    ('Potassium', 1.0, null), ('Sodium', 8, null), ('Glycémie', null, 100), ('ASAT', null, 200), ('ALAT', null, 200)) as x(p, a, pct)
  on conflict do nothing;

-- valeurs de référence selon l'âge et le sexe (exemples OMS pour l'hémoglobine) et réflexe du paludisme
do $$ declare c uuid; nfs uuid; gly uuid; tdr uuid; ge uuid;
begin
  for c in select id from clinics loop
    select id into nfs from lab_tests where clinic_id = c and name ilike 'Numération formule sanguine%' limit 1;
    if nfs is not null and not exists (select 1 from lab_reference_ranges where test_id = nfs) then
      insert into lab_reference_ranges(clinic_id, test_id, parameter, sex, age_min_days, age_max_days, pregnant, low, high, crit_low) values
        (c, nfs, 'Hémoglobine', 'M', 5475, 54750, null, 13, 17, 7), (c, nfs, 'Hémoglobine', 'F', 5475, 54750, false, 12, 16, 7),
        (c, nfs, 'Hémoglobine', 'F', 5475, 54750, true, 11, 14, 7), (c, nfs, 'Hémoglobine', null, 180, 1825, null, 11, 14, 6),
        (c, nfs, 'Hémoglobine', null, 1826, 5474, null, 11.5, 15.5, 6), (c, nfs, 'Plaquettes', null, 0, 54750, null, 150, 400, 20);
    end if;
    select id into tdr from lab_tests where clinic_id = c and name ilike 'TDR paludisme%' limit 1;
    select id into ge from lab_tests where clinic_id = c and name ilike 'Goutte épaisse%' limit 1;
    if tdr is not null and ge is not null and not exists (select 1 from lab_reflex_rules where test_id = tdr) then
      insert into lab_reflex_rules(clinic_id, test_id, parameter, operator, threshold, reflex_test_id, note)
        values (c, tdr, 'Résultat', '=', 'Positi', ge, 'TDR positif : goutte épaisse pour la densité parasitaire');
    end if;
  end loop;
end $$;

-- résultats validés des 90 derniers jours repris paramètre par paramètre (base du delta check)
insert into lab_result_values(clinic_id, order_id, item_id, patient_id, test_id, parameter, value_text, value_num, unit, ref_low, ref_high, flag, status, bio_at, recorded_at)
  select o.clinic_id, o.id, i.id, o.patient_id, i.test_id, p->>'name', trim(r.results -> i.id::text ->> (p->>'name')), x.v, p->>'unit', (p->>'min')::numeric, (p->>'max')::numeric,
    case when x.v is null then null when (p->>'min') is not null and x.v < (p->>'min')::numeric then 'L' when (p->>'max') is not null and x.v > (p->>'max')::numeric then 'H'
         when (p->>'min') is not null or (p->>'max') is not null then 'N' end,
    'valide_bio', r.validated_at, r.validated_at
  from lab_orders o join lab_results r on r.order_id = o.id join lab_order_items i on i.order_id = o.id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(i.parameters) = 'array' and jsonb_array_length(i.parameters) > 0 then i.parameters else '[{"name":"Résultat"}]'::jsonb end) p
    cross join lateral (select case when replace(trim(r.results -> i.id::text ->> (p->>'name')), ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
                                    then replace(trim(r.results -> i.id::text ->> (p->>'name')), ',', '.')::numeric end as v) x
  where o.status = 'validee' and r.validated_at > now() - interval '90 days' and coalesce(trim(r.results -> i.id::text ->> (p->>'name')), '') <> ''
  on conflict (item_id, parameter) do nothing;
