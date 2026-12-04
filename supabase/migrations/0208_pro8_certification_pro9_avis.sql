-- PRO8 : démarche de certification ou d'accréditation (référentiel paramétrable, campagnes d'auto-évaluation,
--        preuves, non-conformités reliées au plan d'actions).
-- PRO9 : recueil de satisfaction sur papier ou borne, en consultation comme en hospitalisation, par dimension.
-- Aucun référentiel officiel n'est fourni : l'établissement saisit ou importe le sien. Celui de la démo est indicatif.

create table if not exists cert_frameworks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  version text, issuer text, notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists cert_criteria (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  framework_id uuid not null references cert_frameworks(id) on delete cascade,
  chapter text not null check (length(trim(chapter)) > 0),
  code text not null check (length(trim(code)) > 0),
  title text not null check (length(trim(title)) > 0),
  guidance text,
  critical boolean not null default false,
  sort integer not null default 0,
  unique (framework_id, code)
);
create table if not exists cert_campaigns (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  framework_id uuid not null references cert_frameworks(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  kind text not null default 'auto_evaluation' check (kind in ('auto_evaluation', 'visite_blanche', 'visite_officielle')),
  visit_date date,
  status text not null default 'en_cours' check (status in ('en_cours', 'cloturee')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create table if not exists cert_assessments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  campaign_id uuid not null references cert_campaigns(id) on delete cascade,
  criterion_id uuid not null references cert_criteria(id) on delete cascade,
  level text not null default 'non_evalue' check (level in ('non_evalue', 'conforme', 'partiel', 'non_conforme', 'sans_objet')),
  evidence text, comment text,
  owner_id uuid references profiles(id),
  assessed_by uuid references profiles(id),
  assessed_at timestamptz,
  unique (campaign_id, criterion_id)
);
create index if not exists cert_assessments_campaign on cert_assessments(campaign_id);

-- une action corrective peut naître d'une non-conformité de certification
alter table corrective_actions add column if not exists cert_assessment_id uuid references cert_assessments(id) on delete set null;
alter table corrective_actions drop constraint if exists corrective_actions_origin;
alter table corrective_actions add constraint corrective_actions_origin check (incident_id is not null or audit_id is not null or cert_assessment_id is not null);

create table if not exists patient_feedback (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  department_id uuid references departments(id) on delete set null,
  setting text not null check (setting in ('consultation', 'hospitalisation', 'urgences', 'maternite', 'examens')),
  channel text not null default 'papier' check (channel in ('papier', 'borne', 'entretien')),
  global smallint not null check (global between 1 and 5),
  welcome smallint check (welcome between 1 and 5),
  waiting smallint check (waiting between 1 and 5),
  information smallint check (information between 1 and 5),
  pain smallint check (pain between 1 and 5),
  cleanliness smallint check (cleanliness between 1 and 5),
  meals smallint check (meals between 1 and 5),
  recommend boolean,
  comment text,
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists patient_feedback_clinic on patient_feedback(clinic_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array['cert_frameworks', 'cert_criteria', 'cert_campaigns', 'cert_assessments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''qualite'', ''direction'', ''medecin'', ''infirmier'', ''technique''))', t || '_read', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''qualite'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''qualite''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;
-- le pilote désigné d'un critère renseigne son évaluation et ses preuves
drop policy if exists cert_assessments_owner on cert_assessments;
create policy cert_assessments_owner on cert_assessments for update to authenticated
  using (clinic_id = (select current_clinic_id()) and owner_id = auth.uid())
  with check (clinic_id = (select current_clinic_id()) and owner_id = auth.uid());

alter table patient_feedback enable row level security;
drop policy if exists patient_feedback_read on patient_feedback;
create policy patient_feedback_read on patient_feedback for select to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'qualite', 'direction'));
drop policy if exists patient_feedback_insert on patient_feedback;
create policy patient_feedback_insert on patient_feedback for insert to authenticated with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'qualite', 'accueil', 'infirmier', 'secretariat'));
drop policy if exists patient_feedback_delete on patient_feedback;
create policy patient_feedback_delete on patient_feedback for delete to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'qualite'));
grant select, insert, delete on patient_feedback to authenticated, service_role;

-- ouvre une campagne : une ligne d'évaluation par critère du référentiel
create or replace function open_cert_campaign(p_framework uuid, p_name text, p_kind text, p_visit date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_id uuid;
begin
  select clinic_id into v_clinic from cert_frameworks where id = p_framework;
  if v_clinic is null or v_clinic <> current_clinic_id() or not has_role('admin', 'qualite') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from cert_criteria where framework_id = p_framework) then raise exception 'Le référentiel ne contient aucun critère.'; end if;
  insert into cert_campaigns(clinic_id, framework_id, name, kind, visit_date, created_by)
    values (v_clinic, p_framework, coalesce(nullif(trim(p_name), ''), 'Auto-évaluation'), coalesce(p_kind, 'auto_evaluation'), p_visit, auth.uid()) returning id into v_id;
  insert into cert_assessments(clinic_id, campaign_id, criterion_id) select v_clinic, v_id, c.id from cert_criteria c where c.framework_id = p_framework;
  return v_id;
end $$;
revoke execute on function open_cert_campaign(uuid, text, text, date) from public, anon;
grant execute on function open_cert_campaign(uuid, text, text, date) to authenticated, service_role;

create or replace function seed_demo_quality_more(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_fw uuid; v_camp uuid; v_q uuid; r record; i integer := 0; v_dep uuid[]; v_lvl text[] := array['conforme','conforme','partiel','conforme','non_conforme','conforme','partiel','conforme','conforme','non_conforme','conforme','partiel','conforme','sans_objet'];
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from cert_frameworks where clinic_id = p_clinic) then return 0; end if;
  select id into v_q from profiles where clinic_id = p_clinic and role in ('qualite', 'admin') order by (role = 'qualite') desc limit 1;
  insert into cert_frameworks(clinic_id, name, version, issuer, notes) values (p_clinic, 'Référentiel interne de démonstration', 'indicatif', 'Établissement',
    'Critères indicatifs pour la démonstration. Remplacez-les par le référentiel officiel applicable (manuel national ou accréditation internationale).') returning id into v_fw;
  insert into cert_criteria(clinic_id, framework_id, chapter, code, title, guidance, critical, sort) values
    (p_clinic, v_fw, 'Droits du patient', 'DP-1', 'Le patient est informé de son état de santé et des soins proposés', 'Traçabilité de l''information dans le dossier', false, 1),
    (p_clinic, v_fw, 'Droits du patient', 'DP-2', 'Le consentement éclairé est recueilli avant les actes invasifs', 'Formulaires signés au dossier', true, 2),
    (p_clinic, v_fw, 'Droits du patient', 'DP-3', 'Les réclamations sont enregistrées et reçoivent une réponse', 'Registre et délais de réponse', false, 3),
    (p_clinic, v_fw, 'Sécurité des soins', 'SS-1', 'L''identité du patient est vérifiée avant chaque soin', 'Bracelet, double identifiant', true, 4),
    (p_clinic, v_fw, 'Sécurité des soins', 'SS-2', 'La check-list de sécurité au bloc est appliquée', 'Taux de remplissage', true, 5),
    (p_clinic, v_fw, 'Sécurité des soins', 'SS-3', 'Le circuit du médicament est sécurisé', 'Prescription, dispensation, administration tracées', true, 6),
    (p_clinic, v_fw, 'Sécurité des soins', 'SS-4', 'La douleur est évaluée et traitée', 'Échelle renseignée dans le dossier de soins', false, 7),
    (p_clinic, v_fw, 'Prévention des infections', 'PI-1', 'L''hygiène des mains est observée', 'Consommation de solution hydro-alcoolique, audits', true, 8),
    (p_clinic, v_fw, 'Prévention des infections', 'PI-2', 'Les déchets de soins sont triés et éliminés', 'Bordereaux de suivi', false, 9),
    (p_clinic, v_fw, 'Management', 'MG-1', 'Les événements indésirables sont déclarés et analysés', 'Déclarations, revues de morbi-mortalité', false, 10),
    (p_clinic, v_fw, 'Management', 'MG-2', 'Les compétences et habilitations du personnel sont à jour', 'Registre des habilitations', false, 11),
    (p_clinic, v_fw, 'Management', 'MG-3', 'Les équipements critiques sont maintenus', 'Plan de maintenance préventive', false, 12),
    (p_clinic, v_fw, 'Management', 'MG-4', 'Le plan de gestion de crise est connu et exercé', 'Exercices réalisés dans l''année', false, 13),
    (p_clinic, v_fw, 'Management', 'MG-5', 'La radioprotection est organisée', 'Sans objet sans imagerie ionisante', false, 14);
  insert into cert_campaigns(clinic_id, framework_id, name, kind, visit_date, created_by) values (p_clinic, v_fw, 'Auto-évaluation annuelle', 'auto_evaluation', current_date + 120, v_q) returning id into v_camp;
  for r in select id, sort from cert_criteria where framework_id = v_fw order by sort loop
    insert into cert_assessments(clinic_id, campaign_id, criterion_id, level, evidence, owner_id, assessed_by, assessed_at)
      values (p_clinic, v_camp, r.id, v_lvl[r.sort], case when v_lvl[r.sort] in ('conforme', 'partiel') then 'Preuves consultées lors de l''auto-évaluation (démonstration)' end, v_q, v_q, now() - (r.sort || ' days')::interval);
  end loop;
  select array_agg(id order by sort, name) into v_dep from departments where clinic_id = p_clinic and active;
  for i in 1..40 loop
    insert into patient_feedback(clinic_id, department_id, setting, channel, global, welcome, waiting, information, pain, cleanliness, meals, recommend, comment, created_by, created_at)
      values (p_clinic, v_dep[1 + (i % least(coalesce(array_length(v_dep, 1), 1), 6))],
        (array['consultation','hospitalisation','urgences','maternite','examens'])[1 + i % 5], (array['papier','borne'])[1 + i % 2],
        3 + (i % 3), 3 + (i % 3), 2 + (i % 4), 3 + ((i + 1) % 3), case when i % 5 = 1 then 3 + (i % 3) end, 2 + ((i + 2) % 4), case when i % 5 = 1 then 2 + (i % 4) end,
        i % 7 <> 0, case when i % 6 = 0 then (array['Personnel très attentionné', 'Attente trop longue aux urgences', 'Chambre propre, repas froids'])[1 + (i / 6) % 3] end,
        v_q, now() - ((i * 2) || ' days')::interval);
  end loop;
  return 1;
end $$;
revoke execute on function seed_demo_quality_more(uuid) from public, anon, authenticated;
grant execute on function seed_demo_quality_more(uuid) to service_role;
select seed_demo_quality_more(id) from clinics where is_demo;
