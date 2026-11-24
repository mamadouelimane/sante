-- Lot 95 : conformité à la protection des données personnelles (loi n° 2008-12) dans l'application.
-- Registre des traitements, demandes d'exercice des droits, registre des violations de données.

create table if not exists processing_activities (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null,
  purpose text not null,
  legal_basis text not null,
  data_subjects text not null,
  data_categories text not null,
  sensitive boolean not null default false,
  recipients text not null default '',
  retention text not null default '',
  transfers text not null default 'Aucun transfert hors du Sénégal',
  security_measures text not null default '',
  cdp_formality text not null default 'declaration' check (cdp_formality in ('declaration', 'autorisation', 'dispense')),
  cdp_status text not null default 'a_faire' check (cdp_status in ('a_faire', 'deposee', 'obtenue')),
  cdp_reference text,
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (clinic_id, code)
);

create table if not exists rights_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  patient_id uuid references patients(id) on delete set null,
  requester_name text not null check (length(requester_name) between 2 and 200),
  requester_contact text,
  requester_quality text not null default 'patient' check (requester_quality in ('patient', 'representant_legal', 'ayant_droit', 'autre')),
  kind text not null check (kind in ('acces', 'copie', 'rectification', 'opposition', 'effacement', 'limitation')),
  details text not null default '',
  identity_checked boolean not null default false,
  received_at timestamptz not null default now(),
  due_at timestamptz not null default now() + interval '30 days',
  status text not null default 'recue' check (status in ('recue', 'en_cours', 'repondue', 'refusee')),
  response text,
  responded_at timestamptz,
  handled_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (clinic_id, number)
);

create table if not exists data_breaches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  detected_at timestamptz not null default now(),
  occurred_at timestamptz,
  nature text not null check (nature in ('confidentialite', 'integrite', 'disponibilite')),
  description text not null check (length(description) >= 5),
  data_concerned text not null default '',
  persons_count int check (persons_count >= 0),
  health_data boolean not null default true,
  severity text not null default 'moyenne' check (severity in ('faible', 'moyenne', 'elevee')),
  consequences text not null default '',
  measures text not null default '',
  cdp_notified_at timestamptz,
  persons_informed_at timestamptz,
  closed_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (clinic_id, number)
);

alter table processing_activities enable row level security;
alter table rights_requests enable row level security;
alter table data_breaches enable row level security;
grant select, insert, update on processing_activities, rights_requests, data_breaches to authenticated;
grant all on processing_activities, rights_requests, data_breaches to service_role;
do $$ declare t text; begin
  foreach t in array array['processing_activities', 'rights_requests', 'data_breaches'] loop
    execute format('drop policy if exists %I on %I', t || '_rw', t);
    execute format('create policy %I on %I for all using (clinic_id = current_clinic_id() and has_role(''admin'', ''direction'')) with check (clinic_id = current_clinic_id() and has_role(''admin'', ''direction''))', t || '_rw', t);
  end loop;
end $$;

-- numéros lisibles
create or replace function trg_compliance_number() returns trigger language plpgsql security definer set search_path = public as $$
declare p text := case tg_table_name when 'rights_requests' then 'DR' else 'VD' end;
begin
  if new.number is null or new.number = '' then
    perform pg_advisory_xact_lock(hashtext(tg_table_name || new.clinic_id::text));
    execute format('select %L || ''-'' || to_char(now(), ''YYYY'') || ''-'' || lpad((count(*) + 1)::text, 4, ''0'') from %I where clinic_id = $1 and extract(year from coalesce(%I, now())) = extract(year from now())',
      p, tg_table_name, case tg_table_name when 'rights_requests' then 'received_at' else 'detected_at' end) into new.number using new.clinic_id;
  end if;
  return new;
end $$;
alter table rights_requests alter column number set default '';
alter table data_breaches alter column number set default '';
drop trigger if exists rights_requests_number on rights_requests;
create trigger rights_requests_number before insert on rights_requests for each row execute function trg_compliance_number();
drop trigger if exists data_breaches_number on data_breaches;
create trigger data_breaches_number before insert on data_breaches for each row execute function trg_compliance_number();

-- les violations de données et les demandes de droits sont inscrites au registre d'intégrité (preuve en cas de contrôle)
insert into ledger_sources values
  ('data_breaches', 'violation_donnees', 'Violations de données personnelles', 'id'),
  ('rights_requests', 'demande_droits', 'Demandes d''exercice des droits', 'id')
on conflict (record_table) do nothing;
do $$ declare s record; begin
  for s in select * from ledger_sources where record_table in ('data_breaches', 'rights_requests') loop
    if not exists (select 1 from pg_trigger where tgname = s.record_table || '_ledger') then
      execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_ledger(%L, %L)', s.record_table || '_ledger', s.record_table, s.kind, s.key_col);
    end if;
  end loop;
end $$;

-- Registre des traitements pré-rempli : les traitements que fait réellement Gravity Santé.
create or replace function init_processing_register() returns int
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); n int;
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à l''administration et à la direction'; end if;
  insert into processing_activities(clinic_id, code, name, purpose, legal_basis, data_subjects, data_categories, sensitive, recipients, retention, security_measures, cdp_formality)
  values
  (c, 'dossier_patient', 'Dossier patient informatisé', 'Prise en charge médicale, continuité et coordination des soins, traçabilité des actes', 'Mission de soins ; secret médical (Code de déontologie) ; consentement aux soins', 'Patients, accompagnants, ayants droit',
   'Identité, contacts, numéro de dossier et NIN, antécédents, diagnostics, prescriptions, résultats, imagerie, comptes rendus, vaccinations', true,
   'Professionnels de santé de l''établissement habilités selon leur rôle ; autres structures de soins avec l''accord du patient (partage)', '20 ans après le dernier passage (10 ans après le décès) — à confirmer selon les textes en vigueur',
   'Contrôle d''accès par rôle et par service, journal de chaque consultation de dossier, bris de glace motivé, chiffrement des échanges, registre d''intégrité', 'autorisation'),
  (c, 'facturation', 'Facturation et recouvrement', 'Établir et encaisser les factures, gérer la part des organismes (IPM, assurances, CSU)', 'Exécution du contrat de soins ; obligations comptables', 'Patients, assurés, organismes payeurs',
   'Identité, couverture, actes facturés, paiements (montants, moyen de paiement — jamais de numéro de carte)', true,
   'Caisse, comptabilité, organismes payeurs pour leur part (actes strictement nécessaires)', '10 ans (pièces comptables)', 'Rôles caisse et comptabilité séparés, traçabilité des annulations et remises', 'autorisation'),
  (c, 'rendez_vous_rappels', 'Rendez-vous et rappels par SMS ou WhatsApp', 'Organiser les rendez-vous et réduire les rendez-vous manqués', 'Consentement du patient au rappel', 'Patients', 'Identité, téléphone, date et service du rendez-vous (aucun diagnostic dans le message)', false,
   'Opérateur de messagerie (sous-traitant)', '1 an après le rendez-vous', 'Messages sans information médicale, désinscription possible', 'declaration'),
  (c, 'portail_patient', 'Portail patient et télé-santé', 'Donner au patient accès à ses résultats, documents et téléconsultations', 'Consentement du patient', 'Patients', 'Identité, documents partagés, messages, vidéo (non enregistrée)', true,
   'Le patient ; ses soignants', 'Durée du compte, puis 1 an', 'Code d''accès à usage unique, partage document par document', 'autorisation'),
  (c, 'personnel', 'Gestion du personnel', 'Gérer les agents, plannings, gardes, paie, formations, habilitations', 'Contrat de travail ; obligations légales de l''employeur', 'Agents et stagiaires', 'Identité, contrat, qualifications, plannings, absences, éléments de paie', false,
   'Ressources humaines, direction, organismes sociaux', '5 ans après le départ (bulletins de paie : selon le Code du travail)', 'Accès réservé RH et direction', 'declaration'),
  (c, 'comptes_utilisateurs', 'Comptes utilisateurs et journal de sécurité', 'Authentifier les utilisateurs, contrôler leurs droits, tracer les accès', 'Obligation de sécurité du responsable de traitement', 'Utilisateurs de la plateforme', 'Identifiants, rôle, appareils, adresses IP, horodatage des connexions et des consultations', false,
   'Administrateurs de l''établissement ; support de la plateforme en cas d''incident', '1 an pour les journaux de connexion, 6 ans pour le journal d''accès aux dossiers', 'Mots de passe hachés, double authentification possible, blocage après 5 échecs', 'declaration'),
  (c, 'statistiques_sanitaires', 'Statistiques et déclarations sanitaires', 'Produire les rapports au district et au ministère (DHIS2, maladies à déclaration obligatoire)', 'Obligation légale de déclaration ; mission d''intérêt public', 'Patients (données agrégées)', 'Données agrégées et, pour les maladies à déclaration obligatoire, cas individuels', true,
   'District sanitaire, région médicale, ministère de la Santé', 'Selon les directives du ministère', 'Agrégation, envoi chiffré, journal des envois', 'autorisation'),
  (c, 'recherche', 'Recherche et essais cliniques', 'Conduire les études autorisées par le comité national d''éthique', 'Consentement éclairé du participant ; avis du CNERS', 'Participants aux études', 'Données pseudonymisées des participants', true,
   'Équipe de l''étude, promoteur (données pseudonymisées)', 'Durée de l''étude + 15 ans (selon le protocole)', 'Pseudonymisation, accès limité à l''équipe de l''étude', 'autorisation'),
  (c, 'sauvegardes', 'Sauvegardes et archivage', 'Garantir la disponibilité et la restauration des données', 'Obligation de sécurité', 'Toutes les personnes ci-dessus', 'Copie chiffrée de l''ensemble des données de l''établissement', true,
   'Aucun : archives chiffrées avec la clé de l''établissement, illisibles par l''hébergeur', '14 jours (sauvegardes automatiques), selon la politique de l''établissement pour les autres', 'Chiffrement AES-256 et RSA-OAEP 4096, tests de restauration réguliers', 'declaration')
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function init_processing_register() from public, anon;
grant execute on function init_processing_register() to authenticated, service_role;

-- Tableau de conformité : ce qui est fait et ce qui reste à faire.
create or replace function compliance_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à l''administration et à la direction'; end if;
  return jsonb_build_object(
    'traitements', (select count(*) from processing_activities where clinic_id = c),
    'formalites_a_faire', (select count(*) from processing_activities where clinic_id = c and cdp_formality <> 'dispense' and cdp_status = 'a_faire'),
    'formalites_obtenues', (select count(*) from processing_activities where clinic_id = c and cdp_status = 'obtenue'),
    'demandes_ouvertes', (select count(*) from rights_requests where clinic_id = c and status in ('recue', 'en_cours')),
    'demandes_en_retard', (select count(*) from rights_requests where clinic_id = c and status in ('recue', 'en_cours') and due_at < now()),
    'violations_ouvertes', (select count(*) from data_breaches where clinic_id = c and closed_at is null),
    'violations_non_notifiees', (select count(*) from data_breaches where clinic_id = c and severity <> 'faible' and cdp_notified_at is null),
    'mfa_roles', (select coalesce(array_length(mfa_roles, 1), 0) from clinics where id = c),
    'sauvegarde_cle', (select backup_public_key is not null from clinics where id = c),
    'derniere_sauvegarde', (select max(created_at) from backup_archives where clinic_id = c),
    'revue_acces', (select min(coalesce(access_reviewed_at, created_at)) from profiles where clinic_id = c and active),
    'registre_verifie', (select max(at) from ledger_verifications where clinic_id = c and ok));
end $$;
revoke all on function compliance_overview() from public, anon;
grant execute on function compliance_overview() to authenticated, service_role;
