-- Lot 18 : surveillance intégrée de la maladie et riposte (SIMR / IDSR).
-- Fiche de notification par cas, détection automatique depuis le diagnostic CIM-10, notification immédiate
-- au district (délai de 24 h), classification finale, seuils d'alerte, rapport hebdomadaire figé (y compris « zéro cas »).

-- ---------------------------------------------------------------- référentiel national (commun à tous les établissements)
create table if not exists idsr_diseases (
  code text primary key,
  name text not null,
  icd_prefixes text[] not null,
  immediate boolean not null default false,      -- notification immédiate (cas par cas, sous 24 h)
  alert_threshold integer not null default 1,     -- cas dans la semaine déclenchant une alerte
  sample text,                                    -- prélèvement attendu
  vaccine_preventable boolean not null default false,
  sort integer not null default 100
);
alter table idsr_diseases enable row level security;
drop policy if exists idsr_diseases_read on idsr_diseases;
create policy idsr_diseases_read on idsr_diseases for select using (auth.role() = 'authenticated');
grant select on idsr_diseases to authenticated;
grant all on idsr_diseases to service_role;
revoke all on idsr_diseases from anon;

insert into idsr_diseases(code, name, icd_prefixes, immediate, alert_threshold, sample, vaccine_preventable, sort) values
  ('cholera', 'Choléra', array['A00'], true, 1, 'Selles (écouvillonnage rectal) sur milieu de Cary-Blair', false, 1),
  ('meningite', 'Méningite', array['A39','A87','G00','G03'], true, 1, 'Liquide céphalo-rachidien', true, 2),
  ('rougeole', 'Rougeole', array['B05'], true, 1, 'Sang (sérologie IgM) et écouvillon de gorge', true, 3),
  ('fievre_jaune', 'Fièvre jaune', array['A95'], true, 1, 'Sang (sérologie IgM)', true, 4),
  ('pfa', 'Paralysie flasque aiguë (poliomyélite)', array['A80'], true, 1, 'Deux échantillons de selles à 24 h d''intervalle', true, 5),
  ('tetanos_neonatal', 'Tétanos néonatal', array['A33'], true, 1, null, true, 6),
  ('fhv', 'Fièvres hémorragiques virales (Ebola, Marburg, Lassa)', array['A98','A96'], true, 1, 'Sang total (triple emballage, laboratoire de référence)', false, 7),
  ('fvr', 'Fièvre de la vallée du Rift', array['A92.4'], true, 1, 'Sang', false, 8),
  ('dengue', 'Dengue', array['A90','A91'], true, 1, 'Sang (TDR, PCR)', false, 9),
  ('chikungunya', 'Chikungunya', array['A92.0'], true, 1, 'Sang', false, 10),
  ('mpox', 'Variole simienne (mpox)', array['B04'], true, 1, 'Écouvillon de lésion', false, 11),
  ('peste', 'Peste', array['A20'], true, 1, 'Ponction de bubon ou crachat', false, 12),
  ('charbon', 'Charbon', array['A22'], true, 1, 'Sérosité de la lésion', false, 13),
  ('rage', 'Rage humaine', array['A82'], true, 1, null, false, 14),
  ('grippe_zoonotique', 'Grippe humaine par nouveau sous-type', array['J09'], true, 1, 'Écouvillon naso-pharyngé', false, 15),
  ('covid19', 'COVID-19', array['U07'], false, 10, 'Écouvillon naso-pharyngé', true, 16),
  ('diphterie', 'Diphtérie', array['A36'], true, 1, 'Écouvillon de gorge', true, 17),
  ('deces_maternel', 'Décès maternel', array['O95','O96'], true, 1, null, false, 18),
  ('paludisme', 'Paludisme', array['B50','B51','B52','B53','B54'], false, 50, 'Goutte épaisse ou TDR', false, 30),
  ('tuberculose', 'Tuberculose', array['A15','A16','A17','A18','A19'], false, 5, 'Crachats (GeneXpert)', false, 31),
  ('coqueluche', 'Coqueluche', array['A37'], false, 3, 'Écouvillon naso-pharyngé', true, 32),
  ('tetanos', 'Tétanos (hors néonatal)', array['A35'], false, 2, null, true, 33),
  ('rubeole', 'Rubéole', array['B06'], false, 3, 'Sang (sérologie IgM)', true, 34),
  ('lepre', 'Lèpre', array['A30'], false, 2, null, false, 35),
  ('morsure', 'Morsure de chien (exposition à la rage)', array['W54'], false, 5, null, false, 36)
on conflict (code) do update set name = excluded.name, icd_prefixes = excluded.icd_prefixes, immediate = excluded.immediate,
  alert_threshold = excluded.alert_threshold, sample = excluded.sample, vaccine_preventable = excluded.vaccine_preventable, sort = excluded.sort;

create or replace function idsr_disease_for(p_code text) returns text
language sql stable set search_path = public as $$
  select d.code from idsr_diseases d, unnest(d.icd_prefixes) pre
  where p_code = pre or p_code like pre || '.%' or (length(pre) = 3 and left(p_code, 3) = pre)
  order by length(pre) desc limit 1;
$$;

-- ---------------------------------------------------------------- cas
create table if not exists idsr_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete cascade,
  disease_code text not null references idsr_diseases(code),
  diagnosis_id uuid unique references diagnoses(id) on delete set null,
  icd_code text references icd10(code),
  visit_id uuid references opd_visits(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  onset_date date not null default current_date,
  detected_at timestamptz not null default now(),
  classification text not null default 'suspect' check (classification in ('suspect','probable','confirme','ecarte')),
  sample_taken boolean not null default false,
  sample_date date,
  lab_result text,
  vaccination text not null default 'inconnu' check (vaccination in ('vaccine','non_vaccine','inconnu')),
  vaccine_doses integer check (vaccine_doses between 0 and 10),
  outcome text not null default 'en_cours' check (outcome in ('en_cours','gueri','decede','transfere','perdu_de_vue')),
  outcome_date date,
  exposure text,                                  -- voyage, contacts, lieu probable de contamination
  district_status text not null default 'a_transmettre' check (district_status in ('a_transmettre','transmis')),
  notified_at timestamptz,
  notified_by uuid references profiles(id) on delete set null,
  district_reference text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idsr_cases_clinic_idx on idsr_cases(clinic_id, onset_date desc);
create index if not exists idsr_cases_patient_idx on idsr_cases(patient_id, disease_code);

create or replace function idsr_cases_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := next_counter(new.clinic_id, 'idsr');
    new.created_by := coalesce(new.created_by, auth.uid());
    if new.district_status = 'transmis' then new.notified_at := coalesce(new.notified_at, now()); end if;
  else
    -- le patient peut changer lors d'une fusion de dossiers en double
    if new.clinic_id <> old.clinic_id or new.number <> old.number then
      raise exception 'Établissement et numéro d''un cas ne changent pas';
    end if;
    if old.district_status = 'transmis' and new.district_status <> 'transmis' then
      raise exception 'Un cas transmis au district le reste';
    end if;
    if new.district_status = 'transmis' and old.district_status <> 'transmis' then
      new.notified_at := coalesce(new.notified_at, now());
      new.notified_by := coalesce(new.notified_by, auth.uid());
    end if;
    new.updated_at := now();
  end if;
  if new.onset_date > current_date then raise exception 'La date de début des signes ne peut pas être dans le futur'; end if;
  if new.outcome <> 'en_cours' and new.outcome_date is null then new.outcome_date := current_date; end if;
  if new.classification = 'confirme' and not new.sample_taken then
    raise exception 'Un cas confirmé suppose un prélèvement';
  end if;
  return new;
end $$;
drop trigger if exists idsr_cases_before on idsr_cases;
create trigger idsr_cases_before before insert or update on idsr_cases for each row execute function idsr_cases_before();

-- alerte à la création : immédiate (critique) ou hebdomadaire ; seuil épidémique franchi dans la semaine
create or replace function idsr_cases_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare d idsr_diseases; p patients; u uuid; n integer; w0 date;
begin
  select * into d from idsr_diseases where code = new.disease_code;
  select * into p from patients where id = new.patient_id;
  for u in select id from profiles where clinic_id = new.clinic_id and active and role in ('admin','direction') loop
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
    values (new.clinic_id, u, case when d.immediate then 'critical' else 'warn' end,
            case when d.immediate then 'Notification immédiate : ' || d.name else 'Maladie à déclaration obligatoire : ' || d.name end,
            'Cas n° ' || new.number || ' — ' || p.first_name || ' ' || p.last_name || ' (' || p.file_number || ')'
              || case when d.immediate then '. À transmettre au district dans les 24 heures.' else '' end,
            '/surveillance/' || new.id, new.patient_id);
  end loop;
  w0 := date_trunc('week', new.onset_date)::date;
  select count(*) into n from idsr_cases where clinic_id = new.clinic_id and disease_code = new.disease_code
     and classification <> 'ecarte' and onset_date >= w0 and onset_date < w0 + 7;
  if d.alert_threshold > 1 and n = d.alert_threshold then
    for u in select id from profiles where clinic_id = new.clinic_id and active and role in ('admin','direction','medecin') loop
      insert into notifications(clinic_id, user_id, level, title, body, link)
      values (new.clinic_id, u, 'critical', 'Seuil d''alerte atteint : ' || d.name,
              n || ' cas cette semaine (seuil : ' || d.alert_threshold || '). Prévenir le district et préparer la riposte.', '/surveillance');
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists idsr_cases_after on idsr_cases;
create trigger idsr_cases_after after insert on idsr_cases for each row execute function idsr_cases_after();

-- ---------------------------------------------------------------- détection depuis le diagnostic codé
create or replace function diagnoses_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_dis text;
begin
  -- maladie à déclaration obligatoire : ouverture d'une fiche de cas (une seule par patient et maladie sur 21 jours)
  if tg_op = 'INSERT' and new.status <> 'errone' then
    v_dis := idsr_disease_for(new.code);
    if v_dis is not null and not exists (
      select 1 from idsr_cases where patient_id = new.patient_id and disease_code = v_dis and classification <> 'ecarte'
         and onset_date >= new.onset_date - 21) then
      insert into idsr_cases(clinic_id, patient_id, disease_code, diagnosis_id, icd_code, visit_id, admission_id, onset_date, classification, created_by)
      values (new.clinic_id, new.patient_id, v_dis, new.id, new.code, new.visit_id, new.admission_id, least(new.onset_date, current_date),
              case when new.certainty = 'presume' then 'suspect' else 'probable' end, coalesce(new.recorded_by, auth.uid()));
    end if;
  end if;
  -- le diagnostic principal d'un séjour est reporté sur l'hospitalisation
  if new.admission_id is not null and new.rank = 'principal' and new.status <> 'errone' then
    update admissions set icd_code = new.code, diagnosis = coalesce(diagnosis, new.label) where id = new.admission_id;
  elsif new.admission_id is not null and new.rank = 'principal' and new.status = 'errone' then
    update admissions set icd_code = null where id = new.admission_id and icd_code = new.code;
  end if;
  return null;
end $$;

-- décès ou transfert à la sortie d'hospitalisation : issue reportée sur les cas en cours
create or replace function admissions_idsr_outcome() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('decede','transfere') and old.status is distinct from new.status then
    update idsr_cases set outcome = new.status, outcome_date = coalesce(new.discharged_at::date, current_date)
     where patient_id = new.patient_id and outcome = 'en_cours';
  end if;
  return null;
end $$;
drop trigger if exists admissions_idsr_outcome on admissions;
create trigger admissions_idsr_outcome after update of status on admissions for each row execute function admissions_idsr_outcome();

-- reprise : les diagnostics déjà saisis des 60 derniers jours ouvrent leur fiche
insert into idsr_cases(clinic_id, patient_id, disease_code, diagnosis_id, icd_code, visit_id, admission_id, onset_date, classification, created_by, detected_at)
select distinct on (g.patient_id, idsr_disease_for(g.code)) g.clinic_id, g.patient_id, idsr_disease_for(g.code), g.id, g.code, g.visit_id, g.admission_id,
       least(g.onset_date, current_date), case when g.certainty = 'presume' then 'suspect' else 'probable' end, g.recorded_by, g.created_at
from diagnoses g
where g.status <> 'errone' and g.onset_date >= current_date - 60 and idsr_disease_for(g.code) is not null
  and not exists (select 1 from idsr_cases c where c.diagnosis_id = g.id)
order by g.patient_id, idsr_disease_for(g.code), g.onset_date;

-- ---------------------------------------------------------------- transmission et rapport hebdomadaire
create or replace function transmit_idsr_case(p_case uuid, p_reference text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction','medecin') then raise exception 'Réservé au médecin, à la direction et à l''administration'; end if;
  if length(trim(coalesce(p_reference, ''))) < 2 then raise exception 'Indiquez la référence ou le moyen de transmission (appel, SMS, fiche, DHIS2…)'; end if;
  update idsr_cases set district_status = 'transmis', district_reference = trim(p_reference), notified_at = now(), notified_by = auth.uid()
   where id = p_case and clinic_id = current_clinic_id() and district_status = 'a_transmettre';
  if not found then raise exception 'Cas introuvable ou déjà transmis'; end if;
end $$;

-- semaine épidémiologique (ISO, du lundi au dimanche) : cas et décès par maladie et tranche d'âge
create or replace function idsr_week(p_year integer, p_week integer)
returns table(disease_code text, name text, immediate boolean, cas_0_11m bigint, cas_1_4 bigint, cas_5_14 bigint, cas_15_plus bigint, cas bigint, deces bigint, confirmes bigint, alerte boolean)
language sql stable security definer set search_path = public as $$
  with w as (select (to_date(p_year::text || '-' || lpad(p_week::text, 2, '0'), 'IYYY-IW'))::date as d0),
  c as (
    select k.*, p.birth_date, (k.onset_date - p.birth_date) as age_days
    from idsr_cases k join patients p on p.id = k.patient_id, w
    where k.clinic_id = current_clinic_id() and k.classification <> 'ecarte' and k.onset_date >= w.d0 and k.onset_date < w.d0 + 7)
  select d.code, d.name, d.immediate,
    count(c.id) filter (where c.age_days < 365), count(c.id) filter (where c.age_days >= 365 and c.age_days < 5 * 365.25),
    count(c.id) filter (where c.age_days >= 5 * 365.25 and c.age_days < 15 * 365.25), count(c.id) filter (where c.age_days >= 15 * 365.25 or c.age_days is null),
    count(c.id), count(c.id) filter (where c.outcome = 'decede'), count(c.id) filter (where c.classification = 'confirme'),
    count(c.id) >= d.alert_threshold and count(c.id) > 0
  from idsr_diseases d left join c on c.disease_code = d.code
  where has_role('admin','direction','medecin','infirmier','qualite')
  group by d.code, d.name, d.immediate, d.alert_threshold, d.sort order by d.sort;
$$;

create table if not exists idsr_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  year integer not null,
  week integer not null check (week between 1 and 53),
  total_cases integer not null default 0,
  data jsonb not null,
  comment text,
  submitted_by uuid references profiles(id) on delete set null,
  submitted_at timestamptz not null default now(),
  unique (clinic_id, year, week)
);

create or replace function submit_idsr_week(p_year integer, p_week integer, p_comment text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_data jsonb; v_total integer; d0 date;
begin
  if not has_role('admin','direction','medecin') then raise exception 'Réservé au médecin, à la direction et à l''administration'; end if;
  d0 := to_date(p_year::text || '-' || lpad(p_week::text, 2, '0'), 'IYYY-IW');
  if d0 + 7 > current_date then raise exception 'La semaine n''est pas terminée (elle finit le %)', to_char(d0 + 6, 'DD/MM/YYYY'); end if;
  if exists (select 1 from idsr_cases where clinic_id = current_clinic_id() and district_status = 'a_transmettre'
               and classification <> 'ecarte' and onset_date >= d0 and onset_date < d0 + 7
               and disease_code in (select code from idsr_diseases where immediate)) then
    raise exception 'Des cas à notification immédiate de cette semaine ne sont pas encore transmis au district';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb), coalesce(sum(x.cas), 0) into v_data, v_total from idsr_week(p_year, p_week) x;
  insert into idsr_weekly_reports(clinic_id, year, week, total_cases, data, comment, submitted_by)
  values (current_clinic_id(), p_year, p_week, v_total, v_data, nullif(trim(coalesce(p_comment, '')), ''), auth.uid())
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Le rapport de la semaine %-% est déjà transmis', p_year, p_week;
end $$;

-- ---------------------------------------------------------------- droits : données médicales, équipe soignante et direction
alter table idsr_cases enable row level security;
alter table idsr_weekly_reports enable row level security;
drop policy if exists idsr_cases_select on idsr_cases;
drop policy if exists idsr_cases_insert on idsr_cases;
drop policy if exists idsr_cases_update on idsr_cases;
create policy idsr_cases_select on idsr_cases for select using (clinic_id = current_clinic_id() and has_role('admin','direction','medecin','infirmier','qualite','labo'));
create policy idsr_cases_insert on idsr_cases for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
create policy idsr_cases_update on idsr_cases for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','labo'))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','labo'));
drop policy if exists idsr_weekly_select on idsr_weekly_reports;
create policy idsr_weekly_select on idsr_weekly_reports for select using (clinic_id = current_clinic_id() and has_role('admin','direction','medecin','infirmier','qualite'));
grant select, insert, update on idsr_cases to authenticated;
grant select on idsr_weekly_reports to authenticated;
revoke all on idsr_cases, idsr_weekly_reports from anon;
grant all on idsr_cases, idsr_weekly_reports to service_role;

revoke execute on function idsr_cases_before(), idsr_cases_after(), admissions_idsr_outcome() from public, anon, authenticated;
revoke execute on function transmit_idsr_case(uuid, text), idsr_week(integer, integer), submit_idsr_week(integer, integer, text), idsr_disease_for(text) from public, anon;
grant execute on function transmit_idsr_case(uuid, text), idsr_week(integer, integer), submit_idsr_week(integer, integer, text), idsr_disease_for(text) to authenticated;

do $$ declare t text; begin
  foreach t in array array['idsr_cases','idsr_weekly_reports'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;
