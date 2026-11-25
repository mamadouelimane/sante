-- Gravity Santé — lot 100 : gestion des process.
-- 1. Cartographie des processus (pilotage, réalisation, support) : pilote, finalité, indicateurs et mesures,
--    risques (criticité = probabilité × gravité), revues de processus ; reliée aux événements indésirables et
--    au plan d'actions qualité existants.
-- 2. Gestion documentaire qualité : procédures, modes opératoires, protocoles, formulaires… versionnés,
--    validés par le circuit de validation générique (lot 99), diffusés aux rôles/services concernés avec
--    accusé de lecture, et révisés à échéance. Idempotent.

-- ================================================================ processus
create table if not exists processes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null,
  kind text not null check (kind in ('pilotage', 'realisation', 'support')),
  pilot_id uuid references profiles(id) on delete set null,
  purpose text,
  scope text,
  inputs text,
  outputs text,
  review_months integer not null default 12 check (review_months between 1 and 60),
  sort integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);
create table if not exists process_indicators (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  process_id uuid not null references processes(id) on delete cascade,
  name text not null,
  unit text not null default '%',
  target numeric,
  better text not null default 'haut' check (better in ('haut', 'bas')),
  frequency text not null default 'mensuel' check (frequency in ('mensuel', 'trimestriel', 'annuel')),
  created_at timestamptz not null default now()
);
create table if not exists process_measures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  indicator_id uuid not null references process_indicators(id) on delete cascade,
  period date not null,
  value numeric not null,
  note text,
  entered_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (indicator_id, period)
);
create table if not exists process_risks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  process_id uuid not null references processes(id) on delete cascade,
  description text not null,
  likelihood integer not null check (likelihood between 1 and 4),
  severity integer not null check (severity between 1 and 4),
  criticity integer generated always as (likelihood * severity) stored,
  mitigation text,
  status text not null default 'a_traiter' check (status in ('a_traiter', 'maitrise', 'accepte')),
  created_at timestamptz not null default now()
);
create table if not exists process_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  process_id uuid not null references processes(id) on delete cascade,
  held_on date not null default current_date,
  participants text,
  summary text not null,
  decisions text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table corrective_actions add column if not exists process_id uuid references processes(id) on delete set null;
alter table incidents add column if not exists process_id uuid references processes(id) on delete set null;

-- ================================================================ documents qualité
create table if not exists qdocs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  title text not null,
  kind text not null default 'procedure' check (kind in ('politique', 'procedure', 'mode_operatoire', 'protocole', 'instruction', 'formulaire')),
  process_id uuid references processes(id) on delete set null,
  department_id uuid references departments(id) on delete set null,       -- vide : tout l'établissement
  audience staff_role[] not null default '{}',                             -- vide : tout le personnel
  review_months integer not null default 24 check (review_months between 1 and 60),
  current_version_id uuid,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);
create table if not exists qdoc_versions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  doc_id uuid not null references qdocs(id) on delete cascade,
  version integer not null,
  body text not null default '',
  change_note text,
  status text not null default 'brouillon' check (status in ('brouillon', 'en_validation', 'applicable', 'archivee', 'rejetee')),
  author_id uuid references profiles(id) on delete set null,
  submitted_at timestamptz,
  applicable_at timestamptz,
  review_due date,
  rejection_note text,
  created_at timestamptz not null default now(),
  unique (doc_id, version)
);
create table if not exists qdoc_reads (
  version_id uuid not null references qdoc_versions(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (version_id, user_id)
);
create index if not exists qdoc_versions_doc on qdoc_versions(doc_id, version desc);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'qdocs_current_version_fkey') then
    alter table qdocs add constraint qdocs_current_version_fkey foreign key (current_version_id) references qdoc_versions(id) on delete set null;
  end if;
end $$;

-- RLS : la cartographie et les documents applicables sont visibles de tout le personnel ; les brouillons, de leur
-- auteur, de la qualité, de la direction et des valideurs. Les écritures documentaires passent par les fonctions.
alter table processes enable row level security;
alter table process_indicators enable row level security;
alter table process_measures enable row level security;
alter table process_risks enable row level security;
alter table process_reviews enable row level security;
alter table qdocs enable row level security;
alter table qdoc_versions enable row level security;
alter table qdoc_reads enable row level security;

create or replace function process_editor(p_process uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin', 'qualite', 'direction') or exists (select 1 from processes where id = p_process and pilot_id = auth.uid())
$$;

do $$ declare t text; begin
  foreach t in array array['processes', 'process_indicators', 'process_measures', 'process_risks', 'process_reviews', 'qdocs'] loop
    execute format('drop policy if exists %1$s_read on %1$s', t);
    execute format('create policy %1$s_read on %1$s for select using (clinic_id = current_clinic_id())', t);
  end loop;
end $$;
drop policy if exists processes_write on processes;
create policy processes_write on processes for all using (clinic_id = current_clinic_id() and has_role('admin', 'qualite', 'direction'))
  with check (clinic_id = current_clinic_id() and has_role('admin', 'qualite', 'direction'));
drop policy if exists process_indicators_write on process_indicators;
create policy process_indicators_write on process_indicators for all using (clinic_id = current_clinic_id() and process_editor(process_id))
  with check (clinic_id = current_clinic_id() and process_editor(process_id));
drop policy if exists process_measures_write on process_measures;
create policy process_measures_write on process_measures for all
  using (clinic_id = current_clinic_id() and process_editor((select process_id from process_indicators where id = indicator_id)))
  with check (clinic_id = current_clinic_id() and process_editor((select process_id from process_indicators where id = indicator_id)));
drop policy if exists process_risks_write on process_risks;
create policy process_risks_write on process_risks for all using (clinic_id = current_clinic_id() and process_editor(process_id))
  with check (clinic_id = current_clinic_id() and process_editor(process_id));
drop policy if exists process_reviews_write on process_reviews;
create policy process_reviews_write on process_reviews for all using (clinic_id = current_clinic_id() and process_editor(process_id))
  with check (clinic_id = current_clinic_id() and process_editor(process_id));
drop policy if exists qdoc_versions_read on qdoc_versions;
create policy qdoc_versions_read on qdoc_versions for select using (clinic_id = current_clinic_id() and (
  status in ('applicable', 'archivee') or author_id = auth.uid() or has_role('admin', 'qualite', 'direction')
  or exists (select 1 from approvals a where a.object_type = 'document' and a.object_id = qdoc_versions.id and approval_can_decide(a))));
drop policy if exists qdoc_reads_read on qdoc_reads;
create policy qdoc_reads_read on qdoc_reads for select using (clinic_id = current_clinic_id() and (user_id = auth.uid() or has_role('admin', 'qualite', 'direction')));

grant select, insert, update, delete on processes, process_indicators, process_measures, process_risks, process_reviews to authenticated;
grant select on qdocs, qdoc_versions, qdoc_reads to authenticated;
grant all on processes, process_indicators, process_measures, process_risks, process_reviews, qdocs, qdoc_versions, qdoc_reads to service_role;

-- ================================================================ circuit documentaire
-- qui doit lire ce document ? (rôles et service visés ; vide = tout le personnel)
create or replace function qdoc_readers(p_doc uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p join qdocs d on d.id = p_doc
  where p.clinic_id = d.clinic_id and p.active
    and (cardinality(d.audience) = 0 or p.role = any(d.audience) or p.extra_roles && d.audience)
    and (d.department_id is null or p.department_id = d.department_id)
$$;

create or replace function qdoc_publish(p_version uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v qdoc_versions; d qdocs;
begin
  select * into v from qdoc_versions where id = p_version for update;
  select * into d from qdocs where id = v.doc_id for update;
  update qdoc_versions set status = 'archivee' where doc_id = v.doc_id and status = 'applicable' and id <> v.id;
  update qdoc_versions set status = 'applicable', applicable_at = now(), review_due = (current_date + make_interval(months => d.review_months))::date where id = v.id;
  update qdocs set current_version_id = v.id where id = d.id;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select d.clinic_id, r, 'info', 'Document à lire : ' || d.code, d.title || ' (version ' || v.version || ')', '/process/documents/' || d.id
  from qdoc_readers(d.id) r where r is distinct from auth.uid();
end $$;

create or replace function approval_finalize(p_type text, p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type = 'demande_interne' then
    update requisitions set status = case when p_ok then 'validee' else 'rejetee' end, decided_at = now(), decision_note = p_note where id = p_id;
  elsif p_type = 'demande_achat' then
    update purchase_requests set status = case when p_ok then 'approuvee' else 'rejetee' end, decided_by = auth.uid(), decided_at = now(), decision_note = p_note
    where id = p_id and status = 'soumise';
  elsif p_type = 'bon_commande' then
    update purchase_orders set status = case when p_ok then 'approuve' else 'brouillon' end,
      approved_by = case when p_ok then auth.uid() end, approved_at = case when p_ok then now() end
    where id = p_id and status = 'a_approuver';
  elsif p_type = 'document' then
    if p_ok then perform qdoc_publish(p_id);
    else update qdoc_versions set status = 'rejetee', rejection_note = p_note where id = p_id; end if;
  end if;
end $$;

-- création d'un document : version 1 en brouillon
create or replace function qdoc_create(p_title text, p_kind text, p_process uuid, p_department uuid, p_audience staff_role[], p_review integer, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); d uuid; pc text; n integer; prefix text;
begin
  if not has_role('admin', 'qualite', 'direction', 'medecin', 'infirmier', 'achats', 'pharmacie', 'labo', 'technique') then raise exception 'Rédaction non autorisée pour votre rôle'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'Donnez un titre au document'; end if;
  select code into pc from processes where id = p_process and clinic_id = c;
  prefix := case p_kind when 'politique' then 'POL' when 'mode_operatoire' then 'MO' when 'protocole' then 'PROT' when 'instruction' then 'INS' when 'formulaire' then 'FOR' else 'PR' end;
  n := next_counter(c, 'qdoc_' || prefix);
  insert into qdocs(clinic_id, code, title, kind, process_id, department_id, audience, review_months)
  values (c, prefix || '-' || coalesce(pc, 'GEN') || '-' || lpad(n::text, 3, '0'), trim(p_title), p_kind, p_process, p_department, coalesce(p_audience, '{}'), coalesce(p_review, 24))
  returning id into d;
  insert into qdoc_versions(clinic_id, doc_id, version, body, author_id, change_note) values (c, d, 1, coalesce(p_body, ''), auth.uid(), 'Création');
  return d;
end $$;

create or replace function qdoc_save(p_version uuid, p_body text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v qdoc_versions;
begin
  select * into v from qdoc_versions where id = p_version and clinic_id = current_clinic_id() for update;
  if v.id is null then raise exception 'Version introuvable'; end if;
  if v.status not in ('brouillon', 'rejetee') then raise exception 'Seul un brouillon est modifiable : créez une nouvelle version'; end if;
  if v.author_id is distinct from auth.uid() and not has_role('admin', 'qualite') then raise exception 'Seul l''auteur ou la qualité modifie ce brouillon'; end if;
  update qdoc_versions set body = coalesce(p_body, ''), change_note = nullif(trim(p_note), ''), status = 'brouillon', rejection_note = null where id = v.id;
end $$;

-- nouvelle version (révision) à partir de la version applicable
create or replace function qdoc_revise(p_doc uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare d qdocs; cur qdoc_versions; nv uuid;
begin
  select * into d from qdocs where id = p_doc and clinic_id = current_clinic_id();
  if d.id is null then raise exception 'Document introuvable'; end if;
  if exists (select 1 from qdoc_versions where doc_id = d.id and status in ('brouillon', 'en_validation', 'rejetee')) then raise exception 'Une version est déjà en cours de rédaction ou de validation'; end if;
  if not has_role('admin', 'qualite', 'direction') and d.created_by is distinct from auth.uid() and not exists (select 1 from processes where id = d.process_id and pilot_id = auth.uid()) then
    raise exception 'Révision réservée à la qualité, au pilote du processus ou au rédacteur'; end if;
  select * into cur from qdoc_versions where id = d.current_version_id;
  insert into qdoc_versions(clinic_id, doc_id, version, body, author_id)
  values (d.clinic_id, d.id, coalesce((select max(version) from qdoc_versions where doc_id = d.id), 0) + 1, coalesce(cur.body, ''), auth.uid()) returning id into nv;
  return nv;
end $$;

-- soumission : circuit « document » s'il existe ; sinon publication directe par la qualité ou la direction
create or replace function qdoc_submit(p_version uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v qdoc_versions; d qdocs; n integer;
begin
  select * into v from qdoc_versions where id = p_version and clinic_id = current_clinic_id() for update;
  if v.id is null then raise exception 'Version introuvable'; end if;
  if v.status not in ('brouillon', 'rejetee') then raise exception 'Version déjà soumise'; end if;
  if v.author_id is distinct from auth.uid() and not has_role('admin', 'qualite') then raise exception 'Seul l''auteur ou la qualité soumet ce document'; end if;
  if length(trim(v.body)) < 40 then raise exception 'Le document est trop court pour être soumis'; end if;
  if v.version > 1 and coalesce(trim(v.change_note), '') = '' then raise exception 'Décrivez les modifications de cette version'; end if;
  select * into d from qdocs where id = v.doc_id;
  update qdoc_versions set status = 'en_validation', submitted_at = now() where id = v.id;
  n := approval_start('document', v.id, 0, d.department_id, d.code || ' · ' || d.title || ' (v' || v.version || ')', '/process/documents/' || d.id);
  if n > 0 then return 'en_validation'; end if;
  if not has_role('admin', 'qualite', 'direction') then
    update qdoc_versions set status = 'brouillon', submitted_at = null where id = v.id;
    raise exception 'Aucun circuit de validation des documents : la qualité ou la direction publie le document';
  end if;
  perform qdoc_publish(v.id);
  return 'applicable';
end $$;

create or replace function qdoc_ack(p_version uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from qdoc_versions where id = p_version and clinic_id = current_clinic_id() and status = 'applicable') then
    raise exception 'Seule la version applicable peut être lue et signée'; end if;
  insert into qdoc_reads(version_id, user_id, clinic_id) values (p_version, auth.uid(), current_clinic_id()) on conflict do nothing;
end $$;

-- documents applicables que je dois lire et que je n'ai pas encore signés
create or replace function my_unread_qdocs() returns table(doc_id uuid, code text, title text, version integer, applicable_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.code, d.title, v.version, v.applicable_at
  from qdocs d join qdoc_versions v on v.id = d.current_version_id and v.status = 'applicable'
  where d.clinic_id = current_clinic_id() and auth.uid() in (select qdoc_readers(d.id))
    and not exists (select 1 from qdoc_reads r where r.version_id = v.id and r.user_id = auth.uid())
  order by v.applicable_at desc
$$;

-- taux de lecture de la version applicable
create or replace function qdoc_read_stats(p_doc uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('attendus', (select count(*) from qdoc_readers(p_doc)),
    'lus', (select count(*) from qdoc_reads r join qdocs d on d.current_version_id = r.version_id where d.id = p_doc and r.user_id in (select qdoc_readers(p_doc))))
  where exists (select 1 from qdocs where id = p_doc and clinic_id = current_clinic_id())
$$;

do $$ declare f text; begin
  foreach f in array array['qdoc_publish(uuid)', 'qdoc_readers(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['qdoc_create(text, text, uuid, uuid, staff_role[], integer, text)', 'qdoc_save(uuid, text, text)', 'qdoc_revise(uuid)', 'qdoc_submit(uuid)',
                           'qdoc_ack(uuid)', 'my_unread_qdocs()', 'qdoc_read_stats(uuid)', 'process_editor(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  execute 'revoke all on function approval_finalize(text, uuid, boolean, text) from public, anon, authenticated';
end $$;

-- ================================================================ cartographie type (tous les établissements sans cartographie)
do $$
declare cl record; p record; pid uuid; ci uuid; q uuid;
begin
  for cl in select id, is_demo from clinics where not exists (select 1 from processes x where x.clinic_id = clinics.id) loop
    for p in select * from (values
      ('P1', 'Management stratégique et qualité', 'pilotage', 'Fixer les orientations, piloter la performance et l''amélioration continue', 1),
      ('P2', 'Gestion des risques et vigilances', 'pilotage', 'Identifier, analyser et réduire les risques pour les patients et le personnel', 2),
      ('R1', 'Accueil, admission et facturation', 'realisation', 'Identifier le patient, ouvrir le dossier, facturer et encaisser', 10),
      ('R2', 'Urgences', 'realisation', 'Trier, stabiliser et orienter les patients urgents', 11),
      ('R3', 'Consultations externes', 'realisation', 'Consulter, prescrire et programmer le suivi', 12),
      ('R4', 'Hospitalisation et soins', 'realisation', 'Prendre en charge le patient hospitalisé jusqu''à sa sortie', 13),
      ('R5', 'Bloc opératoire et anesthésie', 'realisation', 'Programmer et réaliser les interventions en sécurité', 14),
      ('R6', 'Mère et enfant', 'realisation', 'Suivi de grossesse, accouchement, néonatologie, pédiatrie et vaccination', 15),
      ('R7', 'Circuit du médicament', 'realisation', 'Prescrire, dispenser, administrer et tracer les médicaments', 16),
      ('R8', 'Biologie et imagerie', 'realisation', 'Réaliser les examens et rendre des résultats fiables dans les délais', 17),
      ('S1', 'Achats, magasin et logistique', 'support', 'Approvisionner les services au bon coût et sans rupture', 30),
      ('S2', 'Ressources humaines et compétences', 'support', 'Recruter, former, planifier et payer le personnel', 31),
      ('S3', 'Système d''information', 'support', 'Disponibilité, sécurité et confidentialité des données', 32),
      ('S4', 'Finances et facturation aux organismes', 'support', 'Budget, comptabilité, recouvrement auprès des payeurs', 33),
      ('S5', 'Hygiène et environnement', 'support', 'Prévenir les infections associées aux soins, gérer les déchets', 34),
      ('S6', 'Équipements et maintenance', 'support', 'Maintenir les équipements biomédicaux et les bâtiments', 35)) v(code, name, kind, purpose, sort) loop
      insert into processes(clinic_id, code, name, kind, purpose, sort) values (cl.id, p.code, p.name, p.kind, p.purpose, p.sort)
      on conflict (clinic_id, code) do nothing returning id into pid;
      if pid is null then continue; end if;
      if p.code = 'R2' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Délai médian entre arrivée et premier examen médical', 'min', 30, 'bas'); end if;
      if p.code = 'R4' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Taux d''occupation des lits', '%', 85, 'haut'); end if;
      if p.code = 'R7' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Jours de rupture des médicaments traceurs', 'jours', 0, 'bas'); end if;
      if p.code = 'S1' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Demandes des services livrées en moins de 48 h', '%', 90, 'haut'); end if;
      if p.code = 'S5' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Consommation de solution hydroalcoolique (friction/patient/jour)', 'frictions', 4, 'haut'); end if;
      if p.code = 'P2' then insert into process_indicators(clinic_id, process_id, name, unit, target, better) values (cl.id, pid, 'Événements indésirables analysés dans le mois', '%', 80, 'haut'); end if;
    end loop;
  end loop;
  -- démonstration : circuit documentaire, mesures, risques, documents applicables
  for cl in select id from clinics where is_demo loop
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'document') on conflict do nothing returning id into ci;
    if ci is not null then
      insert into approval_steps(clinic_id, circuit_id, position, label, approver_role) values (cl.id, ci, 1, 'Vérification par la qualité', 'qualite'), (cl.id, ci, 2, 'Approbation par la direction', 'direction');
    end if;
    if not exists (select 1 from process_measures where clinic_id = cl.id) then
      insert into process_measures(clinic_id, indicator_id, period, value, entered_by)
      select cl.id, i.id, (date_trunc('month', current_date) - make_interval(months => m))::date,
             round((i.target * case i.better when 'bas' then 0.98 + m * 0.08 else 0.97 - m * 0.03 end)::numeric + case when i.target = 0 then 4 - m else 0 end, 1), null
      from process_indicators i, generate_series(1, 4) m where i.clinic_id = cl.id;
      insert into process_risks(clinic_id, process_id, description, likelihood, severity, mitigation, status)
      select cl.id, px.id, r.d, r.l, r.s, r.m, r.st from processes px, (values
        ('R7', 'Erreur d''administration liée à une homonymie', 2, 4, 'Bracelet d''identification, double vérification avant administration', 'a_traiter'),
        ('S1', 'Rupture de consommables critiques (gants, compresses)', 3, 3, 'Seuils d''alerte au magasin central, réapprovisionnement automatique proposé', 'maitrise'),
        ('R2', 'Patient grave non repéré en salle d''attente', 2, 4, 'Tri à l''arrivée, réévaluation toutes les 30 minutes', 'a_traiter')) r(code, d, l, s, m, st)
      where px.clinic_id = cl.id and px.code = r.code;
    end if;
  end loop;
end $$;

-- démonstration : trois documents applicables
do $$
declare cl record; dd record; d uuid; v uuid;
begin
  for cl in select id from clinics where is_demo loop
    for dd in select * from (values
      ('PR-S1-001', 'Commander au magasin central', 'procedure', 'S1', 24, '{}'::staff_role[],
       E'## Objet\nDécrire comment un service obtient des consommables, fournitures et petit matériel auprès du magasin central.\n\n## Domaine d''application\nTous les services cliniques, médico-techniques et administratifs.\n\n## Déroulement\n1. L''agent saisit la demande dans Gravity Santé (Magasin central → Nouvelle demande), en choisissant son service.\n2. Le chef de service valide la demande ; au-delà de 250 000 FCFA, la direction valide ensuite.\n3. Le magasin prépare et livre ; la sortie est imputée au service.\n4. Le service confirme la réception dans Gravity Santé.\n\n## Délais\nLivraison sous 48 heures ouvrées après validation, 4 heures pour une demande urgente.\n\n## Indicateur\nPart des demandes livrées en moins de 48 heures (processus S1).'),
      ('PR-S5-001', 'Hygiène des mains', 'protocole', 'S5', 36, '{medecin,infirmier,labo,imagerie}'::staff_role[],
       E'## Objet\nPrévenir la transmission manuportée des micro-organismes.\n\n## Les 5 indications\n1. Avant de toucher un patient.\n2. Avant un geste aseptique.\n3. Après un risque d''exposition à un liquide biologique.\n4. Après avoir touché un patient.\n5. Après avoir touché l''environnement du patient.\n\n## Technique\nFriction avec solution hydroalcoolique pendant 20 à 30 secondes jusqu''à séchage complet ; lavage au savon doux si les mains sont visiblement souillées.\n\n## Prérequis\nOngles courts, sans vernis ni bijoux, avant-bras dégagés.'),
      ('PR-R1-001', 'Identitovigilance : identifier le patient à chaque étape', 'procedure', 'R1', 24, '{}'::staff_role[],
       E'## Objet\nGarantir que le bon soin est délivré au bon patient.\n\n## Règles\n- Le patient est recherché dans Gravity Santé avant toute création de dossier (risque de doublon).\n- L''identité est vérifiée sur une pièce officielle ou, à défaut, auprès d''un proche ; le niveau de confiance est noté.\n- Un bracelet d''identification est posé à toute admission.\n- Avant chaque acte, le soignant fait décliner son identité au patient (question ouverte : « Quel est votre nom ? »).\n\n## Signalement\nToute erreur ou suspicion de doublon est déclarée comme événement indésirable.')) x(code, title, kind, pcode, months, aud, body) loop
      if exists (select 1 from qdocs where clinic_id = cl.id and code = dd.code) then continue; end if;
      insert into qdocs(clinic_id, code, title, kind, process_id, audience, review_months, created_by)
      values (cl.id, dd.code, dd.title, dd.kind, (select id from processes where clinic_id = cl.id and code = dd.pcode), dd.aud, dd.months, null) returning id into d;
      insert into qdoc_versions(clinic_id, doc_id, version, body, status, change_note, applicable_at, review_due)
      values (cl.id, d, 1, dd.body, 'applicable', 'Création', now() - interval '20 days', (current_date + make_interval(months => dd.months) - interval '20 days')::date) returning id into v;
      update qdocs set current_version_id = v where id = d;
      perform next_counter(cl.id, 'qdoc_' || split_part(dd.code, '-', 1));
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';
