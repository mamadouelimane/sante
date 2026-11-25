-- Lot 111 : circuit du médicament (pharmacie clinique).
--  * Analyse pharmaceutique des ordonnances (SFPC, ASHP) : validation ou intervention codifiée (problème, intervention,
--    réponse du prescripteur). Délivrance bloquée sans analyse pour les médicaments à haut risque à l'hôpital, les
--    stupéfiants et les antibiotiques « Réserve » de l'OMS.
--  * Doses maximales de l'adulte (contrôle unique en base, utilisé à la prescription et en défense finale).
--  * Stupéfiants : prescription limitée à 28 jours, registre (entrées, sorties, solde) et inventaire contradictoire à
--    deux signatures ; tout écart doit être expliqué et remonte à la direction.
--  * Antibiotiques : classification AWaRe en base, réévaluation obligatoire à 72 h (poursuite, désescalade, relais oral, arrêt).
--  * Indicateurs (taux d'analyse, acceptation des interventions, part « Accès » des antibiotiques, réévaluation à 72 h,
--    conciliation à l'entrée en 24 h, écarts d'inventaire des stupéfiants).

-- ---------------------------------------------------------------- référentiel
alter table drugs add column if not exists narcotic boolean not null default false;
alter table drugs add column if not exists aware text check (aware in ('acces', 'surveillance', 'reserve'));
update drugs set narcotic = true where dci ~* '^(morphine|péthidine|fentanyl|kétamine|méthadone|oxycodone|buprénorphine|hydromorphone)';
update drugs set aware = case
    when atc in ('J01CA01','J01CA04','J01CE01','J01CE02','J01CE08','J01CF02','J01CR02','J01EE01','J01GB03','J01AA02','J01XD01','J01XE01','J01DB01','J01FF01','J01BA01') then 'acces'
    when atc in ('J01XB01','J01XX08','J01DI02','J01DH51','J01XX01','J01DD52') then 'reserve'
    else 'surveillance' end
  where atc like 'J01%';
create or replace function drugs_aware() returns trigger language plpgsql as $$
begin
  new.aware := case when new.atc is null or new.atc not like 'J01%' then null
    when new.atc in ('J01CA01','J01CA04','J01CE01','J01CE02','J01CE08','J01CF02','J01CR02','J01EE01','J01GB03','J01AA02','J01XD01','J01XE01','J01DB01','J01FF01','J01BA01') then 'acces'
    when new.atc in ('J01XB01','J01XX08','J01DI02','J01DH51','J01XX01','J01DD52') then 'reserve' else 'surveillance' end;
  return new;
end $$;
drop trigger if exists drugs_aware on drugs;
create trigger drugs_aware before insert or update of atc on drugs for each row execute function drugs_aware();

create table if not exists dose_limits (
  dci text primary key,
  max_single_mg numeric,
  max_daily_mg numeric,
  note text
);
insert into dose_limits(dci, max_single_mg, max_daily_mg, note) values
  ('paracétamol', 1000, 4000, '3 g/j si insuffisance hépatique, dénutrition ou < 50 kg'),
  ('ibuprofène', 800, 2400, null), ('diclofénac', 75, 150, null), ('tramadol', 100, 400, '300 mg/j après 75 ans'),
  ('métoclopramide', 10, 30, 'Durée maximale 5 jours (EMA 2013)'), ('ciprofloxacine', 750, 1500, null), ('métronidazole', 2000, 4000, null),
  ('amoxicilline', 2000, 6000, null), ('ceftriaxone', 2000, 4000, '4 g/j dans les méningites'), ('diazépam', 20, 60, null),
  ('captopril', 50, 150, null), ('glibenclamide', 10, 15, null), ('metformine', 1000, 3000, null), ('amlodipine', 10, 10, null),
  ('oméprazole', 40, 80, null), ('fluconazole', 800, 800, null), ('quinine', 1200, 2000, 'Dose de charge 20 mg/kg (sels) une seule fois'),
  ('furosémide', 500, 1000, null), ('prednisolone', 100, 100, null), ('héparine', 10000, 40000, 'En UI : adapter à l''anti-Xa ou au TCA')
on conflict (dci) do nothing;
grant select on dose_limits to authenticated;
grant all on dose_limits to service_role;

-- dose unitaire en mg depuis le texte saisi (« 1 g », « 500 mg », « 2 cp » × dosage du médicament)
create or replace function dose_mg(p_dose text, p_strength text) returns numeric language plpgsql immutable as $$
declare m text[]; n numeric; s text[];
begin
  m := regexp_match(lower(coalesce(p_dose, '')), '([0-9]+(?:[.,][0-9]+)?)\s*(mg|g|µg|mcg)\M');
  if m is not null then
    n := replace(m[1], ',', '.')::numeric;
    return case m[2] when 'g' then n * 1000 when 'mg' then n else n / 1000 end;
  end if;
  m := regexp_match(lower(coalesce(p_dose, '')), '^\s*([0-9]+(?:[.,][0-9]+)?)\s*(cp|comprim|gél|gel|amp|sachet|cuill|ovule|suppo)?');
  s := regexp_match(lower(coalesce(p_strength, '')), '([0-9]+(?:[.,][0-9]+)?)\s*(mg|g)\M');
  if m is not null and m[2] is not null and s is not null then
    return replace(m[1], ',', '.')::numeric * replace(s[1], ',', '.')::numeric * case s[2] when 'g' then 1000 else 1 end;
  end if;
  return null;
end $$;
create or replace function freq_per_day(p_freq text) returns numeric language plpgsql immutable as $$
declare f text := lower(coalesce(p_freq, '')); m text[];
begin
  m := regexp_match(f, 'toutes les\s*([0-9]+)\s*h'); if m is not null then return 24 / m[1]::numeric; end if;
  m := regexp_match(f, '([0-9]+)\s*(x|fois|prises?)'); if m is not null then return m[1]::numeric; end if;
  m := regexp_match(f, 'x\s*([0-9]+)'); if m is not null then return m[1]::numeric; end if;
  if f ~ 'matin.*soir|soir.*matin' then return 2; end if;
  if f ~ 'matin.*midi.*soir' then return 3; end if;
  if f ~ '(une fois|1/j|par jour|le soir|le matin|au coucher)' then return 1; end if;
  return null;
end $$;

-- contrôle d'une ligne : message si la dose maximale de l'adulte est dépassée
create or replace function rx_dose_check(p_patient uuid, p_drug uuid, p_dose text, p_freq text) returns text
language plpgsql stable security definer set search_path = public as $$
declare d drugs; l dose_limits; one numeric; perday numeric; bd date;
begin
  select * into d from drugs where id = p_drug;
  select birth_date into bd from patients where id = p_patient;
  if bd is not null and bd > current_date - interval '18 years' then return null; end if;   -- enfant : posologies pédiatriques (lot 74)
  select * into l from dose_limits where dci = lower(d.dci);
  if l.dci is null then return null; end if;
  one := dose_mg(p_dose, d.strength);
  if one is null then return null; end if;
  if l.max_single_mg is not null and one > l.max_single_mg then
    return format('%s : %s mg par prise dépasse le maximum de %s mg', d.dci, round(one, 1), l.max_single_mg);
  end if;
  perday := one * freq_per_day(p_freq);
  if perday is not null and l.max_daily_mg is not null and perday > l.max_daily_mg then
    return format('%s : %s mg par jour dépasse le maximum de %s mg/j%s', d.dci, round(perday), l.max_daily_mg, coalesce(' (' || l.note || ')', ''));
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- analyse pharmaceutique
alter table prescriptions add column if not exists pharma_status text not null default 'a_analyser';
alter table prescriptions drop constraint if exists prescriptions_pharma_status_check;
alter table prescriptions add constraint prescriptions_pharma_status_check check (pharma_status in ('a_analyser', 'validee', 'avec_intervention'));
alter table prescriptions add column if not exists analysis_required boolean not null default false;
alter table prescriptions add column if not exists analysed_by uuid references profiles(id) on delete set null;
alter table prescriptions add column if not exists analysed_at timestamptz;
alter table prescriptions add column if not exists analysis_note text;
alter table prescription_items add column if not exists reassessed_at timestamptz;
alter table prescription_items add column if not exists reassessment text check (reassessment in ('poursuite', 'desescalade', 'relais_oral', 'arret', 'adaptation'));
alter table prescription_items add column if not exists reassessment_note text;
alter table prescription_items add column if not exists reassessed_by uuid references profiles(id) on delete set null;

create table if not exists pharma_interventions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  prescription_id uuid not null references prescriptions(id) on delete cascade,
  item_id uuid references prescription_items(id) on delete cascade,
  problem text not null check (problem in ('contre_indication', 'indication_non_traitee', 'sous_dosage', 'surdosage', 'non_indique', 'interaction',
    'effet_indesirable', 'voie_inappropriee', 'traitement_non_recu', 'monitorage')),
  intervention text not null check (intervention in ('ajout', 'arret', 'substitution', 'choix_voie', 'suivi_therapeutique', 'optimisation_modalites', 'adaptation_posologique')),
  detail text not null,
  status text not null default 'proposee' check (status in ('proposee', 'acceptee', 'refusee')),
  response text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  responded_by uuid references profiles(id) on delete set null,
  responded_at timestamptz
);
select apply_tenant_policies('pharma_interventions', array['admin', 'pharmacie']::staff_role[]);
revoke insert, update, delete on pharma_interventions from authenticated;

-- lignes : stupéfiants ≤ 28 jours, dose maximale (défense finale), analyse requise
create or replace function prescription_items_lot111() returns trigger language plpgsql security definer set search_path = public as $$
declare d drugs; rx prescriptions; msg text;
begin
  select * into d from drugs where id = new.drug_id;
  select * into rx from prescriptions where id = new.prescription_id;
  if tg_op = 'INSERT' then
    if d.narcotic and new.duration_days > 28 then raise exception 'Stupéfiant (%) : prescription limitée à 28 jours', d.dci; end if;
    msg := rx_dose_check(rx.patient_id, new.drug_id, new.dose, new.frequency);
    if msg is not null and rx.alerts_overridden is null then raise exception 'Dose maximale dépassée : %. Corrigez ou justifiez la prescription', msg; end if;
    if d.narcotic or d.aware = 'reserve' or (d.high_risk and rx.admission_id is not null) then
      update prescriptions set analysis_required = true where id = rx.id and not analysis_required;
    end if;
  elsif new.dispensed > old.dispensed then
    if rx.analysis_required and rx.pharma_status = 'a_analyser' then
      raise exception 'Analyse pharmaceutique requise avant la délivrance (% : %)', d.dci,
        case when d.narcotic then 'stupéfiant' when d.aware = 'reserve' then 'antibiotique de réserve' else 'médicament à haut risque' end;
    end if;
    if exists (select 1 from pharma_interventions where item_id = new.id and status = 'proposee') then
      raise exception 'Intervention pharmaceutique en attente de réponse du prescripteur pour %', d.dci;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists prescription_items_lot111 on prescription_items;
create trigger prescription_items_lot111 before insert or update on prescription_items for each row execute function prescription_items_lot111();

create or replace function pharma_validate(p_rx uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Analyse réservée au pharmacien'; end if;
  update prescriptions set pharma_status = case when exists (select 1 from pharma_interventions where prescription_id = p_rx) then 'avec_intervention' else 'validee' end,
    analysed_by = auth.uid(), analysed_at = now(), analysis_note = nullif(trim(p_note), '')
  where id = p_rx and clinic_id = current_clinic_id() and status <> 'annulee';
  if not found then raise exception 'Ordonnance introuvable ou annulée'; end if;
end $$;

create or replace function pharma_intervene(p_rx uuid, p_item uuid, p_problem text, p_intervention text, p_detail text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rx prescriptions; v_id uuid;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Intervention réservée au pharmacien'; end if;
  if coalesce(length(trim(p_detail)), 0) < 10 then raise exception 'Argumentez l''intervention (10 caractères au moins)'; end if;
  select * into rx from prescriptions where id = p_rx and clinic_id = current_clinic_id();
  if rx.id is null then raise exception 'Ordonnance introuvable'; end if;
  if p_item is not null and not exists (select 1 from prescription_items where id = p_item and prescription_id = p_rx) then raise exception 'Ligne introuvable'; end if;
  insert into pharma_interventions(clinic_id, prescription_id, item_id, problem, intervention, detail)
    values (rx.clinic_id, rx.id, p_item, p_problem, p_intervention, trim(p_detail)) returning id into v_id;
  if rx.prescriber_id is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (rx.clinic_id, rx.prescriber_id, 'warn', 'Intervention pharmaceutique', trim(p_detail), '/prescriptions/' || rx.id, rx.patient_id);
  end if;
  return v_id;
end $$;

create or replace function pharma_respond(p_int uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réponse réservée au prescripteur'; end if;
  if p_status not in ('acceptee', 'refusee') then raise exception 'Réponse inconnue'; end if;
  if p_status = 'refusee' and coalesce(trim(p_response), '') = '' then raise exception 'Expliquez pourquoi l''intervention n''est pas retenue'; end if;
  update pharma_interventions set status = p_status, response = nullif(trim(p_response), ''), responded_by = auth.uid(), responded_at = now()
    where id = p_int and clinic_id = current_clinic_id() and status = 'proposee';
  if not found then raise exception 'Intervention introuvable ou déjà traitée'; end if;
end $$;

-- ---------------------------------------------------------------- antibiotiques : réévaluation à 72 h
create or replace function abx_reassess(p_item uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réévaluation réservée au médecin'; end if;
  if p_decision not in ('poursuite', 'desescalade', 'relais_oral', 'arret', 'adaptation') then raise exception 'Décision inconnue'; end if;
  if p_decision <> 'arret' and coalesce(trim(p_note), '') = '' then raise exception 'Précisez la suite (résultats microbiologiques, molécule, durée totale prévue)'; end if;
  update prescription_items i set reassessed_at = now(), reassessment = p_decision, reassessment_note = nullif(trim(p_note), ''), reassessed_by = auth.uid()
    from drugs d where i.id = p_item and d.id = i.drug_id and d.aware is not null and i.clinic_id = current_clinic_id() and i.reassessed_at is null;
  if not found then raise exception 'Ligne d''antibiotique introuvable ou déjà réévaluée'; end if;
end $$;

-- ---------------------------------------------------------------- stupéfiants : inventaire contradictoire
create table if not exists narcotic_counts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  drug_id uuid not null references drugs(id) on delete cascade,
  expected int not null,
  counted int not null check (counted >= 0),
  discrepancy int generated always as (counted - expected) stored,
  note text,
  counted_by uuid not null references profiles(id) default auth.uid(),
  witness_id uuid not null references profiles(id),
  counted_at timestamptz not null default now()
);
select apply_tenant_policies('narcotic_counts', array['admin', 'pharmacie']::staff_role[]);
revoke insert, update, delete on narcotic_counts from authenticated;

create or replace function narcotic_count(p_drug uuid, p_counted int, p_witness uuid, p_note text) returns int
language plpgsql security definer set search_path = public as $$
declare d drugs; exp int;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select * into d from drugs where id = p_drug and clinic_id = current_clinic_id();
  if d.id is null or not d.narcotic then raise exception 'Médicament non classé stupéfiant'; end if;
  if p_witness is null or p_witness = auth.uid() then raise exception 'Le comptage des stupéfiants se fait à deux : désignez un témoin'; end if;
  if not exists (select 1 from profiles where id = p_witness and clinic_id = current_clinic_id() and active and role in ('pharmacie', 'admin', 'infirmier', 'medecin')) then
    raise exception 'Témoin introuvable'; end if;
  select coalesce(sum(quantity), 0) into exp from stock_lots where drug_id = p_drug;
  if p_counted <> exp and coalesce(trim(p_note), '') = '' then raise exception 'Écart de % : expliquez-le (casse, erreur de saisie, recherche en cours)', p_counted - exp; end if;
  insert into narcotic_counts(clinic_id, drug_id, expected, counted, note, witness_id) values (d.clinic_id, d.id, exp, p_counted, nullif(trim(p_note), ''), p_witness);
  if p_counted <> exp then
    perform notify_staff(d.clinic_id, array['admin', 'direction']::staff_role[], 'critical', 'Stupéfiants : écart d''inventaire',
      d.dci || ' : ' || (p_counted - exp) || ' unité(s). ' || trim(p_note), '/pharmacie/stupefiants', null);
  end if;
  return p_counted - exp;
end $$;

-- ---------------------------------------------------------------- indicateurs
create or replace function pharma_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with rx as (select * from prescriptions where clinic_id = current_clinic_id() and created_at >= p_from and created_at < p_to + 1 and status <> 'annulee'),
  it as (select i.*, d.aware, d.narcotic, rx.admission_id, rx.created_at as rx_at from prescription_items i join rx on rx.id = i.prescription_id join drugs d on d.id = i.drug_id),
  iv as (select pi.* from pharma_interventions pi join rx on rx.id = pi.prescription_id),
  adm as (select * from admissions where clinic_id = current_clinic_id() and admitted_at >= p_from and admitted_at < p_to + 1)
  select jsonb_build_object(
    'rx', (select count(*) from rx),
    'required', (select count(*) from rx where analysis_required),
    'analysed', (select count(*) from rx where pharma_status <> 'a_analyser'),
    'required_analysed', (select count(*) from rx where analysis_required and pharma_status <> 'a_analyser'),
    'analysis_median_h', (select percentile_cont(0.5) within group (order by extract(epoch from analysed_at - created_at) / 3600) from rx where analysed_at is not null),
    'interventions', (select count(*) from iv),
    'accepted', (select count(*) from iv where status = 'acceptee'),
    'answered', (select count(*) from iv where status <> 'proposee'),
    'by_problem', (select coalesce(jsonb_object_agg(problem, n), '{}') from (select problem, count(*) n from iv group by 1) x),
    'abx_lines', (select count(*) from it where aware is not null),
    'abx_access', (select count(*) from it where aware = 'acces'),
    'abx_reserve', (select count(*) from it where aware = 'reserve'),
    'abx_hosp', (select count(*) from it where aware is not null and admission_id is not null and rx_at < now() - interval '72 hours'),
    'abx_reassessed_72h', (select count(*) from it where aware is not null and admission_id is not null and reassessed_at is not null and reassessed_at <= rx_at + interval '96 hours'),
    'admissions', (select count(*) from adm),
    'reconciled_24h', (select count(*) from adm join med_reconciliations m on m.admission_id = adm.id and m.kind = 'entree' and m.status = 'validee' where m.validated_at <= adm.admitted_at + interval '24 hours'),
    'reconciliation_discrepancies', (select count(*) from adm join med_reconciliations m on m.admission_id = adm.id join med_reconciliation_items mi on mi.reconciliation_id = m.id where mi.unintended),
    'narcotic_counts', (select count(*) from narcotic_counts where clinic_id = current_clinic_id() and counted_at >= p_from and counted_at < p_to + 1),
    'narcotic_gaps', (select count(*) from narcotic_counts where clinic_id = current_clinic_id() and counted_at >= p_from and counted_at < p_to + 1 and discrepancy <> 0))
$$;

-- historique : les ordonnances antérieures ne relèvent pas de l'analyse obligatoire
update prescriptions set pharma_status = 'validee' where created_at < now() - interval '1 minute' and pharma_status = 'a_analyser' and status in ('dispensee', 'annulee');

grant select on pharma_interventions, narcotic_counts to authenticated;
grant all on pharma_interventions, narcotic_counts to service_role;
do $$ declare t text; begin
  foreach t in array array['pharma_interventions', 'narcotic_counts'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
revoke all on function rx_dose_check(uuid, uuid, text, text), pharma_validate(uuid, text), pharma_intervene(uuid, uuid, text, text, text), pharma_respond(uuid, text, text),
  abx_reassess(uuid, text, text), narcotic_count(uuid, int, uuid, text), pharma_indicators(date, date) from public, anon;
grant execute on function rx_dose_check(uuid, uuid, text, text), pharma_validate(uuid, text), pharma_intervene(uuid, uuid, text, text, text), pharma_respond(uuid, text, text),
  abx_reassess(uuid, text, text), narcotic_count(uuid, int, uuid, text), pharma_indicators(date, date) to authenticated, service_role;
