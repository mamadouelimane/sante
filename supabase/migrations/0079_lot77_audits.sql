-- Lot 77 : audits qualité.
-- Grilles de référence (adaptables) : hygiène des mains (OMS, 5 moments, par observation), check-list OMS de sécurité
-- au bloc, tenue du dossier patient, identitovigilance, circuit du médicament dans le service.
-- Les grilles « liste » se remplissent par échantillon (dossiers, patients, interventions) ; le score est la part de
-- réponses conformes (les « sans objet » ne comptent pas). Un écart peut devenir une action du plan d'actions.

create table if not exists audit_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references clinics(id) on delete cascade,      -- nul : grille de référence
  code text not null check (code ~ '^[a-z0-9_]{3,40}$'),
  title text not null,
  theme text not null,
  kind text not null check (kind in ('liste', 'hygiene_mains')),
  sample_label text not null default 'Dossier',
  items jsonb not null default '[]'::jsonb,                     -- [{"key":"k1","text":"…","critical":true}]
  target numeric not null default 90 check (target between 0 and 100),
  source text,
  active boolean not null default true
);
create unique index if not exists audit_templates_code on audit_templates(coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table if not exists audits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  template_id uuid not null references audit_templates(id) on delete restrict,
  department_id uuid references departments(id) on delete set null,
  planned_for date not null,
  samples int not null default 5 check (samples between 1 and 30),
  status text not null default 'planifie' check (status in ('planifie', 'en_cours', 'clos', 'annule')),
  score numeric,
  conclusion text,
  auditor_id uuid references profiles(id) on delete set null default auth.uid(),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (clinic_id, number)
);

create table if not exists audit_answers (
  audit_id uuid not null references audits(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  sample_no int not null check (sample_no between 1 and 30),
  item_key text not null,
  value text not null check (value in ('oui', 'non', 'na')),
  primary key (audit_id, sample_no, item_key)
);

create table if not exists hand_hygiene_obs (
  id uuid primary key default gen_random_uuid(),
  audit_id uuid not null references audits(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  profession text not null check (profession in ('medecin', 'infirmier', 'sage_femme', 'aide_soignant', 'etudiant', 'autre')),
  moment int not null check (moment between 1 and 5),
  action text not null check (action in ('friction', 'lavage', 'aucune')),
  gloves boolean not null default false,
  observed_at timestamptz not null default now()
);

alter table corrective_actions alter column incident_id drop not null;
alter table corrective_actions add column if not exists audit_id uuid references audits(id) on delete cascade;
alter table corrective_actions drop constraint if exists corrective_actions_origin;
alter table corrective_actions add constraint corrective_actions_origin check (incident_id is not null or audit_id is not null);

do $$ declare t text; begin
  foreach t in array array['audits', 'audit_answers', 'hand_hygiene_obs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''qualite'', ''direction'', ''medecin'', ''infirmier''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
drop trigger if exists audits_audit on audits;
create trigger audits_audit after insert or update or delete on audits for each row execute function trg_audit();
alter table audit_templates enable row level security;
drop policy if exists audit_templates_select on audit_templates;
create policy audit_templates_select on audit_templates for select using (clinic_id is null or clinic_id = current_clinic_id());
revoke all on audit_templates from anon;
grant select on audit_templates to authenticated;
grant all on audit_templates to service_role;

insert into audit_templates(clinic_id, code, title, theme, kind, sample_label, items, target, source) values
 (null, 'hygiene_mains', 'Hygiène des mains (5 moments)', 'Prévention des infections', 'hygiene_mains', 'Opportunité', '[]', 80,
  'OMS, Guide d''application de la stratégie multimodale, formulaire d''observation'),
 (null, 'checklist_bloc', 'Check-list sécurité du patient au bloc opératoire', 'Bloc opératoire', 'liste', 'Intervention', '[
   {"key":"t1_identite","text":"Avant l''induction : identité, site, intervention et consentement confirmés","critical":true},
   {"key":"t1_site","text":"Site opératoire marqué","critical":false},
   {"key":"t1_allergie","text":"Allergies connues vérifiées","critical":true},
   {"key":"t1_voies","text":"Risque d''intubation difficile et de saignement évalués","critical":false},
   {"key":"t2_equipe","text":"Avant l''incision : membres de l''équipe présentés","critical":false},
   {"key":"t2_atb","text":"Antibioprophylaxie faite dans les 60 minutes","critical":true},
   {"key":"t2_imagerie","text":"Imagerie essentielle disponible","critical":false},
   {"key":"t3_compte","text":"Avant la sortie de salle : compte des compresses et instruments correct","critical":true},
   {"key":"t3_etiquette","text":"Prélèvements étiquetés","critical":true},
   {"key":"t3_suites","text":"Consignes de surveillance postopératoire transmises","critical":false},
   {"key":"signature","text":"Check-list complète et signée dans le dossier","critical":false}]', 95, 'OMS, Liste de contrôle de la sécurité chirurgicale (2009)'),
 (null, 'dossier_patient', 'Tenue du dossier patient', 'Dossier patient', 'liste', 'Dossier', '[
   {"key":"identite","text":"Identité complète (nom, prénom, date de naissance, numéro de dossier)","critical":true},
   {"key":"allergies","text":"Allergies renseignées (ou « aucune allergie connue »)","critical":true},
   {"key":"motif","text":"Motif d''admission ou de consultation","critical":false},
   {"key":"examen","text":"Observation médicale et constantes à l''entrée","critical":false},
   {"key":"diagnostic","text":"Diagnostic codé CIM-10","critical":false},
   {"key":"prescriptions","text":"Prescriptions datées, signées, avec dose, voie et fréquence","critical":true},
   {"key":"transmissions","text":"Transmissions infirmières tracées à chaque équipe","critical":false},
   {"key":"consentement","text":"Consentement éclairé tracé si acte invasif","critical":false},
   {"key":"sortie","text":"Compte rendu de sortie remis dans les 8 jours","critical":false}]', 85, 'Référentiel interne, inspiré des critères de tenue du dossier patient'),
 (null, 'identitovigilance', 'Identitovigilance', 'Sécurité du patient', 'liste', 'Patient', '[
   {"key":"bracelet","text":"Bracelet d''identification porté et lisible","critical":true},
   {"key":"concordance","text":"Identité du bracelet conforme au dossier","critical":true},
   {"key":"verification","text":"Identité vérifiée oralement avant le soin ou le prélèvement","critical":true},
   {"key":"etiquettes","text":"Prélèvements étiquetés au lit du patient","critical":false},
   {"key":"homonymes","text":"Homonymes signalés dans le service","critical":false}]', 95, 'OMS, Solutions pour la sécurité des patients n° 2 (2007)'),
 (null, 'medicaments_service', 'Circuit du médicament dans le service', 'Médicament', 'liste', 'Contrôle', '[
   {"key":"armoire","text":"Armoire à pharmacie fermée à clé","critical":true},
   {"key":"stupefiants","text":"Stupéfiants dans un coffre, registre à jour et contresigné","critical":true},
   {"key":"frigo","text":"Réfrigérateur entre 2 et 8 °C, relevé de température quotidien","critical":true},
   {"key":"perimes","text":"Aucun médicament périmé","critical":true},
   {"key":"haut_risque","text":"Médicaments à haut risque rangés à part et signalés","critical":false},
   {"key":"multidoses","text":"Flacons multidoses datés à l''ouverture","critical":false},
   {"key":"chariot","text":"Chariot d''urgence complet et scellé, vérification datée","critical":true}]', 90, 'Référentiel interne, inspiré des bonnes pratiques de pharmacie hospitalière')
on conflict do nothing;

create or replace function quality_guard() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin', 'qualite') then raise exception 'Réservé à la cellule qualité'; end if;
end $$;

create or replace function plan_audit(p_template uuid, p_department uuid, p_date date, p_samples int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; t audit_templates;
begin
  perform quality_guard();
  select * into t from audit_templates where id = p_template and (clinic_id is null or clinic_id = current_clinic_id()) and active;
  if t.id is null then raise exception 'Grille introuvable'; end if;
  insert into audits(clinic_id, number, template_id, department_id, planned_for, samples)
  values (current_clinic_id(), 'AUD-' || lpad(next_counter(current_clinic_id(), 'audit')::text, 4, '0'), t.id, p_department, p_date,
          case when t.kind = 'hygiene_mains' then 1 else coalesce(p_samples, 5) end)
  returning id into v;
  return v;
end $$;

create or replace function save_audit_answers(p_audit uuid, p_answers jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare a audits; n int := 0; r record; keys text[];
begin
  perform quality_guard();
  select * into a from audits where id = p_audit and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Audit introuvable'; end if;
  if a.status in ('clos', 'annule') then raise exception 'Audit clos'; end if;
  select array_agg(i->>'key') into keys from audit_templates t, jsonb_array_elements(t.items) i where t.id = a.template_id;
  for r in select (x->>'sample')::int s, x->>'key' k, x->>'value' v from jsonb_array_elements(p_answers) x loop
    if r.s < 1 or r.s > a.samples or not (r.k = any(keys)) then raise exception 'Réponse hors grille'; end if;
    if r.v is null or r.v = '' then delete from audit_answers where audit_id = a.id and sample_no = r.s and item_key = r.k;
    else insert into audit_answers(audit_id, clinic_id, sample_no, item_key, value) values (a.id, a.clinic_id, r.s, r.k, r.v)
         on conflict (audit_id, sample_no, item_key) do update set value = excluded.value; n := n + 1; end if;
  end loop;
  update audits set status = 'en_cours' where id = a.id and status = 'planifie';
  return n;
end $$;

create or replace function add_hand_obs(p_audit uuid, p_profession text, p_moment int, p_action text, p_gloves boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a audits;
begin
  perform quality_guard();
  select * into a from audits where id = p_audit and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Audit introuvable'; end if;
  if a.status in ('clos', 'annule') then raise exception 'Audit clos'; end if;
  insert into hand_hygiene_obs(audit_id, clinic_id, profession, moment, action, gloves) values (a.id, a.clinic_id, p_profession, p_moment, p_action, coalesce(p_gloves, false));
  update audits set status = 'en_cours' where id = a.id and status = 'planifie';
end $$;

-- Score : part des réponses conformes (hors « sans objet ») ; hygiène des mains : opportunités avec friction ou lavage.
create or replace function audit_score(p_audit uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case t.kind
    when 'hygiene_mains' then (select round(100.0 * count(*) filter (where action <> 'aucune') / nullif(count(*), 0), 1) from hand_hygiene_obs where audit_id = a.id)
    else (select round(100.0 * count(*) filter (where value = 'oui') / nullif(count(*) filter (where value <> 'na'), 0), 1) from audit_answers where audit_id = a.id) end
  from audits a join audit_templates t on t.id = a.template_id where a.id = p_audit and a.clinic_id = current_clinic_id()
$$;

create or replace function close_audit(p_audit uuid, p_conclusion text) returns numeric
language plpgsql security definer set search_path = public as $$
declare a audits; s numeric; t audit_templates;
begin
  perform quality_guard();
  select * into a from audits where id = p_audit and clinic_id = current_clinic_id();
  if a.id is null then raise exception 'Audit introuvable'; end if;
  if a.status in ('clos', 'annule') then raise exception 'Audit déjà clos'; end if;
  select * into t from audit_templates where id = a.template_id;
  s := audit_score(a.id);
  if s is null then raise exception 'Aucune réponse : remplissez la grille avant de clore'; end if;
  if t.kind = 'hygiene_mains' and (select count(*) from hand_hygiene_obs where audit_id = a.id) < 20 then
    raise exception 'Au moins 20 opportunités observées sont nécessaires (méthode OMS)';
  end if;
  update audits set status = 'clos', score = s, conclusion = nullif(trim(p_conclusion), ''), closed_at = now() where id = a.id;
  return s;
end $$;

create or replace function add_audit_action(p_audit uuid, p_title text, p_owner uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform quality_guard();
  if not exists (select 1 from audits where id = p_audit and clinic_id = current_clinic_id()) then raise exception 'Audit introuvable'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Intitulé de l''action obligatoire'; end if;
  insert into corrective_actions(clinic_id, audit_id, title, owner_id, due_date, status) values (current_clinic_id(), p_audit, trim(p_title), p_owner, p_due, 'a_faire') returning id into v;
  return v;
end $$;

revoke all on function quality_guard(), plan_audit(uuid, uuid, date, int), save_audit_answers(uuid, jsonb), add_hand_obs(uuid, text, int, text, boolean),
  audit_score(uuid), close_audit(uuid, text), add_audit_action(uuid, text, uuid, date) from public, anon;
grant execute on function quality_guard(), plan_audit(uuid, uuid, date, int), save_audit_answers(uuid, jsonb), add_hand_obs(uuid, text, int, text, boolean),
  audit_score(uuid), close_audit(uuid, text), add_audit_action(uuid, text, uuid, date) to authenticated, service_role;
