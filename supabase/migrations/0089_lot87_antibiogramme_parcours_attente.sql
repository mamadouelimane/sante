-- Lot 87 : microbiologie et antibiogramme cumulé de l'hôpital, parcours de soins types, liste d'attente opératoire.

-- -------------------------------------------------- microbiologie
create table if not exists micro_isolates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  lab_order_id uuid references lab_orders(id) on delete set null,
  specimen text not null check (specimen in ('sang', 'urine', 'pus', 'lcr', 'selles', 'crachat', 'prelevement_genital', 'autre')),
  organism text not null check (length(trim(organism)) >= 3),
  ward_kind text,                              -- service au moment du prélèvement (hospitalisé / externe)
  collected_on date not null default current_date,
  entered_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists micro_susceptibility (
  isolate_id uuid not null references micro_isolates(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  antibiotic text not null,
  result text not null check (result in ('S', 'I', 'R')),
  primary key (isolate_id, antibiotic)
);
create index if not exists micro_isolates_clinic on micro_isolates(clinic_id, collected_on);

create or replace function record_isolate(p_patient uuid, p_order uuid, p_specimen text, p_organism text, p_collected date, p_results jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; k text; r text; n int := 0; inpatient boolean;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  select exists (select 1 from admissions where patient_id = p_patient and admitted_at::date <= coalesce(p_collected, current_date) and (discharged_at is null or discharged_at::date >= coalesce(p_collected, current_date))) into inpatient;
  insert into micro_isolates(clinic_id, patient_id, lab_order_id, specimen, organism, ward_kind, collected_on)
  values (current_clinic_id(), p_patient, p_order, p_specimen, initcap(trim(p_organism)), case when inpatient then 'hospitalise' else 'externe' end, coalesce(p_collected, current_date))
  returning id into v;
  for k, r in select * from jsonb_each_text(coalesce(p_results, '{}')) loop
    if upper(r) in ('S', 'I', 'R') then insert into micro_susceptibility(isolate_id, clinic_id, antibiotic, result) values (v, current_clinic_id(), trim(k), upper(r)); n := n + 1; end if;
  end loop;
  if n = 0 then raise exception 'Saisissez au moins un antibiotique testé (S, I ou R)'; end if;
  return v;
end $$;

-- Antibiogramme cumulé : premier isolat par patient et par germe sur la période (règle CLSI M39), pourcentage de sensibles.
create or replace function antibiogram(p_from date, p_to date, p_specimen text default null, p_ward text default null)
returns table(organism text, antibiotic text, tested int, susceptible int, pct int)
language sql stable security definer set search_path = public as $$
  with first_iso as (
    select distinct on (i.patient_id, i.organism) i.id, i.organism
      from micro_isolates i
     where i.clinic_id = current_clinic_id() and i.collected_on between p_from and p_to
       and (p_specimen is null or i.specimen = p_specimen) and (p_ward is null or i.ward_kind = p_ward)
     order by i.patient_id, i.organism, i.collected_on, i.created_at)
  select f.organism, s.antibiotic, count(*)::int, count(*) filter (where s.result = 'S')::int,
         round(100.0 * count(*) filter (where s.result = 'S') / count(*))::int
    from first_iso f join micro_susceptibility s on s.isolate_id = f.id
   group by 1, 2 order by 1, 2
$$;

-- -------------------------------------------------- parcours de soins
create table if not exists care_pathways (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null,
  indication text,
  icd_prefix text,                               -- diagnostic qui suggère le parcours
  rx_template_id uuid,                           -- ordonnance type associée (facultative)
  steps jsonb not null,                          -- [{ "day": 0, "label": "…", "kind": "examen|traitement|surveillance|sortie|education" }]
  source text,
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists pathway_enrollments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  pathway_id uuid not null references care_pathways(id) on delete restrict,
  started_at timestamptz not null default now(),
  status text not null default 'en_cours' check (status in ('en_cours', 'termine', 'arrete')),
  stop_reason text,
  started_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (admission_id, pathway_id)
);
create table if not exists pathway_steps (
  enrollment_id uuid not null references pathway_enrollments(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  step_index int not null,
  outcome text not null check (outcome in ('fait', 'ecart')),
  note text,
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  done_at timestamptz not null default now(),
  primary key (enrollment_id, step_index),
  check (outcome = 'fait' or length(trim(coalesce(note, ''))) >= 3)
);

create or replace function seed_pathways(p_clinic uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' and not (has_role('admin', 'medecin') and p_clinic = current_clinic_id()) then raise exception 'Droits insuffisants'; end if;
  insert into care_pathways(clinic_id, code, name, indication, icd_prefix, steps, source) values
  (p_clinic, 'PALU-GRAVE', 'Paludisme grave de l''adulte', 'Paludisme avec signe de gravité (OMS)', 'B50', '[
    {"day":0,"label":"Artésunate IV 2,4 mg/kg à H0, H12, H24 puis toutes les 24 h","kind":"traitement"},
    {"day":0,"label":"Glycémie, hémoglobine, créatinine, goutte épaisse","kind":"examen"},
    {"day":0,"label":"Surveillance conscience, diurèse et glycémie toutes les 4 h","kind":"surveillance"},
    {"day":1,"label":"Goutte épaisse de contrôle à 24 h","kind":"examen"},
    {"day":1,"label":"Relais oral par CTA dès que la voie orale est possible (après 24 h d''artésunate)","kind":"traitement"},
    {"day":3,"label":"Goutte épaisse J3, hémoglobine","kind":"examen"},
    {"day":3,"label":"Éducation : moustiquaire imprégnée, observance de la CTA","kind":"education"},
    {"day":3,"label":"Sortie si apyrexie et CTA complète prescrite","kind":"sortie"}]', 'OMS, directives paludisme ; PNLP Sénégal'),
  (p_clinic, 'CESAR', 'Césarienne programmée ou en urgence', 'Suites de césarienne', 'O82', '[
    {"day":0,"label":"Antibioprophylaxie céfazoline 2 g IV avant l''incision","kind":"traitement"},
    {"day":0,"label":"Ocytocine après extraction, surveillance du saignement toutes les 15 min pendant 2 h","kind":"surveillance"},
    {"day":0,"label":"Mise au sein dans l''heure si l''état le permet","kind":"education"},
    {"day":1,"label":"Lever précoce, ablation de la sonde urinaire","kind":"surveillance"},
    {"day":1,"label":"Hémoglobine de contrôle","kind":"examen"},
    {"day":2,"label":"Prévention thromboembolique selon le risque","kind":"traitement"},
    {"day":3,"label":"Conseil en planification familiale, rendez-vous post-natal J7 et J42","kind":"education"},
    {"day":3,"label":"Sortie si cicatrice propre, apyrexie, mère et enfant stables","kind":"sortie"}]', 'OMS, soins maternels'),
  (p_clinic, 'PNEUMO', 'Pneumonie communautaire de l''adulte hospitalisée', 'Pneumonie communautaire nécessitant une hospitalisation', 'J18', '[
    {"day":0,"label":"Radiographie thoracique, NFS, CRP, hémocultures avant antibiotique","kind":"examen"},
    {"day":0,"label":"Amoxicilline IV (accès AWaRe) ou amoxicilline-acide clavulanique selon la gravité","kind":"traitement"},
    {"day":0,"label":"SpO₂ et fréquence respiratoire toutes les 4 h","kind":"surveillance"},
    {"day":2,"label":"Réévaluation de l''antibiothérapie à 48–72 h (résultats, relais oral)","kind":"traitement"},
    {"day":5,"label":"Durée totale 5 jours si évolution favorable","kind":"traitement"},
    {"day":5,"label":"Sortie : arrêt du tabac, vaccination, consultation à 6 semaines","kind":"sortie"}]', 'OMS, AWaRe antibiotic book'),
  (p_clinic, 'ACIDOCET', 'Acidocétose diabétique', 'Décompensation acidocétosique', 'E10.1', '[
    {"day":0,"label":"Remplissage sérum salé 0,9 % : 1 L la première heure","kind":"traitement"},
    {"day":0,"label":"Insuline rapide IV 0,1 UI/kg/h, glycémie capillaire horaire","kind":"traitement"},
    {"day":0,"label":"Kaliémie avant insuline puis toutes les 2–4 h, cétonurie","kind":"examen"},
    {"day":1,"label":"Relais sous-cutané quand cétose levée et alimentation reprise","kind":"traitement"},
    {"day":2,"label":"Recherche du facteur déclenchant, HbA1c","kind":"examen"},
    {"day":3,"label":"Éducation : autosurveillance, adaptation des doses, signes d''alerte","kind":"education"},
    {"day":3,"label":"Sortie avec rendez-vous en diabétologie","kind":"sortie"}]', 'Recommandations internationales ISPAD/ADA')
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function enroll_pathway(p_admission uuid, p_pathway uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  if not exists (select 1 from admissions where id = p_admission and clinic_id = current_clinic_id() and status = 'en_cours') then raise exception 'Séjour introuvable ou clos'; end if;
  if not exists (select 1 from care_pathways where id = p_pathway and clinic_id = current_clinic_id() and active) then raise exception 'Parcours introuvable'; end if;
  insert into pathway_enrollments(clinic_id, admission_id, pathway_id) values (current_clinic_id(), p_admission, p_pathway) returning id into v;
  return v;
end $$;

create or replace function complete_pathway_step(p_enrollment uuid, p_step int, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare e pathway_enrollments; nsteps int;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into e from pathway_enrollments where id = p_enrollment and clinic_id = current_clinic_id();
  if e.id is null or e.status <> 'en_cours' then raise exception 'Parcours introuvable ou clos'; end if;
  select jsonb_array_length(steps) into nsteps from care_pathways where id = e.pathway_id;
  if p_step < 0 or p_step >= nsteps then raise exception 'Étape inconnue'; end if;
  if p_outcome = 'ecart' and length(trim(coalesce(p_note, ''))) < 3 then raise exception 'Expliquez l''écart au parcours (motif)'; end if;
  insert into pathway_steps(enrollment_id, clinic_id, step_index, outcome, note) values (e.id, e.clinic_id, p_step, p_outcome, nullif(trim(p_note), ''))
  on conflict (enrollment_id, step_index) do update set outcome = excluded.outcome, note = excluded.note, done_by = auth.uid(), done_at = now();
  if (select count(*) from pathway_steps where enrollment_id = e.id) = nsteps then update pathway_enrollments set status = 'termine' where id = e.id; end if;
end $$;

create or replace function stop_pathway(p_enrollment uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif obligatoire'; end if;
  update pathway_enrollments set status = 'arrete', stop_reason = trim(p_reason) where id = p_enrollment and clinic_id = current_clinic_id() and status = 'en_cours';
  if not found then raise exception 'Parcours introuvable ou clos'; end if;
end $$;

-- -------------------------------------------------- liste d'attente opératoire
create table if not exists surgical_waitlist (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  procedure text not null check (length(trim(procedure)) >= 3),
  specialty text,
  surgeon_id uuid references profiles(id) on delete set null,
  priority int not null check (priority between 1 and 4),      -- 1 : sous 30 j, 2 : 90 j, 3 : 180 j, 4 : 365 j
  added_at timestamptz not null default now(),
  target_date date not null,
  clinical_note text,
  status text not null default 'attente' check (status in ('attente', 'programme', 'opere', 'retire')),
  surgery_id uuid references surgeries(id) on delete set null,
  removed_reason text,
  added_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists surgical_waitlist_clinic on surgical_waitlist(clinic_id, status, target_date);

create or replace function add_waitlist(p_patient uuid, p_procedure text, p_specialty text, p_surgeon uuid, p_priority int, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux chirurgiens et médecins'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if p_priority not between 1 and 4 then raise exception 'Priorité de 1 à 4'; end if;
  insert into surgical_waitlist(clinic_id, patient_id, procedure, specialty, surgeon_id, priority, target_date, clinical_note)
  values (current_clinic_id(), p_patient, trim(p_procedure), nullif(trim(p_specialty), ''), p_surgeon, p_priority,
          current_date + (array[30, 90, 180, 365])[p_priority], nullif(trim(p_note), ''))
  returning id into v;
  return v;
end $$;

create or replace function update_waitlist(p_id uuid, p_priority int, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare w surgical_waitlist;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux chirurgiens et médecins'; end if;
  select * into w from surgical_waitlist where id = p_id and clinic_id = current_clinic_id();
  if w.id is null then raise exception 'Inscription introuvable'; end if;
  if p_status = 'retire' then
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif de retrait obligatoire'; end if;
    update surgical_waitlist set status = 'retire', removed_reason = trim(p_reason) where id = p_id;
  elsif p_priority between 1 and 4 and p_priority <> w.priority then
    -- changement de priorité : nouvelle échéance calculée depuis l'inscription, motif tracé
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif du changement de priorité obligatoire'; end if;
    update surgical_waitlist set priority = p_priority, target_date = (added_at::date + (array[30, 90, 180, 365])[p_priority]),
      clinical_note = concat_ws(' | ', clinical_note, format('%s : priorité %s → %s (%s)', to_char(now(), 'DD/MM/YYYY'), w.priority, p_priority, trim(p_reason))) where id = p_id;
  end if;
end $$;

-- programmer l'intervention rattache l'inscription ; l'intervention terminée la clôt
create or replace function trg_waitlist_surgery() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status = 'terminee' and old.status <> 'terminee' then
    update surgical_waitlist set status = 'opere' where surgery_id = new.id;
  elsif tg_op = 'UPDATE' and new.status = 'annulee' and old.status <> 'annulee' then
    update surgical_waitlist set status = 'attente', surgery_id = null where surgery_id = new.id and status = 'programme';
  end if;
  return new;
end $$;
drop trigger if exists surgeries_waitlist on surgeries;
create trigger surgeries_waitlist after update of status on surgeries for each row execute function trg_waitlist_surgery();

create or replace function link_waitlist(p_id uuid, p_surgery uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  update surgical_waitlist w set status = 'programme', surgery_id = p_surgery
   where w.id = p_id and w.clinic_id = current_clinic_id() and w.status = 'attente'
     and exists (select 1 from surgeries s where s.id = p_surgery and s.patient_id = w.patient_id);
end $$;

-- -------------------------------------------------- droits
do $$ declare t text; begin
  foreach t in array array['micro_isolates', 'micro_susceptibility', 'care_pathways', 'pathway_enrollments', 'pathway_steps', 'surgical_waitlist'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''medecin'', ''infirmier'', ''labo'', ''pharmacie'', ''direction'', ''qualite''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
  end loop;
end $$;
create trigger micro_isolates_audit after insert or update or delete on micro_isolates for each row execute function trg_audit();
create trigger pathway_enrollments_audit after insert or update on pathway_enrollments for each row execute function trg_audit();
create trigger surgical_waitlist_audit after insert or update on surgical_waitlist for each row execute function trg_audit();

revoke all on function record_isolate(uuid, uuid, text, text, date, jsonb), antibiogram(date, date, text, text), seed_pathways(uuid), enroll_pathway(uuid, uuid),
  complete_pathway_step(uuid, int, text, text), stop_pathway(uuid, text), add_waitlist(uuid, text, text, uuid, int, text), update_waitlist(uuid, int, text, text), link_waitlist(uuid, uuid) from public, anon;
grant execute on function record_isolate(uuid, uuid, text, text, date, jsonb), antibiogram(date, date, text, text), seed_pathways(uuid), enroll_pathway(uuid, uuid),
  complete_pathway_step(uuid, int, text, text), stop_pathway(uuid, text), add_waitlist(uuid, text, text, uuid, int, text), update_waitlist(uuid, int, text, text), link_waitlist(uuid, uuid) to authenticated, service_role;

-- parcours de référence pour les établissements existants
select seed_pathways(id) from clinics;
