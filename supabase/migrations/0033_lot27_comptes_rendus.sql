-- Lot 27 : comptes rendus médicaux — modèles par spécialité et signature électronique.
-- Un compte rendu signé est figé : son empreinte SHA-256 (titre, contenu, signataire, date) est vérifiable publiquement ;
-- une correction se fait par un addendum signé, jamais par modification.

create table if not exists report_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 3 and 100),
  specialty text not null,
  kind text not null check (kind in ('consultation', 'hospitalisation', 'operatoire', 'imagerie', 'echographie', 'endoscopie', 'autre')),
  body text not null check (length(body) >= 10),
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (clinic_id, name)
);
alter table report_templates enable row level security;
drop policy if exists report_templates_select on report_templates;
drop policy if exists report_templates_write on report_templates;
create policy report_templates_select on report_templates for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','imagerie','direction'));
create policy report_templates_write on report_templates for all using (clinic_id = current_clinic_id() and has_role('admin','medecin'))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin'));
grant select, insert, update, delete on report_templates to authenticated;
revoke all on report_templates from anon;
grant all on report_templates to service_role;

create table if not exists clinical_reports (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  kind text not null check (kind in ('consultation', 'hospitalisation', 'operatoire', 'imagerie', 'echographie', 'endoscopie', 'autre')),
  specialty text,
  template_id uuid references report_templates(id) on delete set null,
  title text not null check (length(trim(title)) between 3 and 200),
  body text not null default '',
  visit_id uuid references opd_visits(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  status text not null default 'brouillon' check (status in ('brouillon', 'signe')),
  author_id uuid references profiles(id) on delete set null default auth.uid(),
  signed_by uuid references profiles(id) on delete set null,
  signer_name text,
  signed_at timestamptz,
  signature_hash text,
  amends_id uuid references clinical_reports(id) on delete restrict,
  verification_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clinical_reports_patient on clinical_reports(patient_id, created_at desc);
create index if not exists clinical_reports_clinic on clinical_reports(clinic_id, status, created_at desc);

create or replace function clinical_reports_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := next_counter(new.clinic_id, 'compte_rendu');
    new.status := 'brouillon'; new.signed_by := null; new.signed_at := null; new.signature_hash := null; new.signer_name := null;
    return new;
  end if;
  -- signé = figé (seul le changement de patient lors d'une fusion de dossiers reste possible)
  if old.status = 'signe' then
    if row(new.title, new.body, new.kind, new.status, new.signed_by, new.signed_at, new.signature_hash, new.verification_code, new.number)
       is distinct from row(old.title, old.body, old.kind, old.status, old.signed_by, old.signed_at, old.signature_hash, old.verification_code, old.number) then
      raise exception 'Compte rendu signé : il ne peut plus être modifié (rédigez un addendum)';
    end if;
  elsif new.status = 'signe' and current_setting('app.signing', true) is distinct from 'on' then
    raise exception 'La signature passe par la procédure de signature électronique';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists clinical_reports_before_trg on clinical_reports;
create trigger clinical_reports_before_trg before insert or update on clinical_reports for each row execute function clinical_reports_before();
revoke execute on function clinical_reports_before() from public, anon, authenticated;

alter table clinical_reports enable row level security;
drop policy if exists clinical_reports_select on clinical_reports;
drop policy if exists clinical_reports_insert on clinical_reports;
drop policy if exists clinical_reports_update on clinical_reports;
drop policy if exists clinical_reports_delete on clinical_reports;
create policy clinical_reports_select on clinical_reports for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','imagerie'));
create policy clinical_reports_insert on clinical_reports for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','imagerie'));
-- un brouillon n'est modifiable que par son auteur (ou l'administrateur)
create policy clinical_reports_update on clinical_reports for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','imagerie')
  and (status = 'signe' or author_id = auth.uid() or has_role('admin'))) with check (clinic_id = current_clinic_id());
create policy clinical_reports_delete on clinical_reports for delete using (clinic_id = current_clinic_id() and status = 'brouillon' and (author_id = auth.uid() or has_role('admin')));
grant select, insert, update, delete on clinical_reports to authenticated;
revoke all on clinical_reports from anon;
grant all on clinical_reports to service_role;
drop trigger if exists clinical_reports_audit on clinical_reports;
create trigger clinical_reports_audit after insert or update or delete on clinical_reports for each row execute function trg_audit();

-- empreinte : tout changement du titre, du contenu, du signataire ou de la date la rend invalide
create or replace function report_hash(p_title text, p_body text, p_signer uuid, p_at timestamptz, p_code text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(coalesce(p_title, '') || E'\n' || coalesce(p_body, '') || E'\n' || coalesce(p_signer::text, '') || E'\n'
    || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || E'\n' || coalesce(p_code, ''), 'UTF8')), 'hex');
$$;

-- Signature : réservée au médecin auteur (le mot de passe est revérifié par l'application juste avant l'appel)
create or replace function sign_report(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r clinical_reports; v_at timestamptz := now(); v_hash text; v_name text;
begin
  if not has_role('admin', 'medecin', 'imagerie') then raise exception 'Signature réservée aux médecins'; end if;
  select * into r from clinical_reports where id = p_id and clinic_id = current_clinic_id() for update;
  if r.id is null then raise exception 'Compte rendu introuvable'; end if;
  if r.status = 'signe' then raise exception 'Compte rendu déjà signé'; end if;
  if r.author_id is distinct from auth.uid() then raise exception 'Seul l''auteur peut signer son compte rendu'; end if;
  if length(trim(r.body)) < 20 then raise exception 'Compte rendu trop court pour être signé'; end if;
  select full_name into v_name from profiles where id = auth.uid();
  v_hash := report_hash(r.title, r.body, auth.uid(), v_at, r.verification_code);
  perform set_config('app.signing', 'on', true);
  update clinical_reports set status = 'signe', signed_by = auth.uid(), signer_name = v_name, signed_at = v_at, signature_hash = v_hash where id = p_id;
  perform set_config('app.signing', 'off', true);
  return v_hash;
end $$;
revoke execute on function sign_report(uuid) from public, anon;
grant execute on function sign_report(uuid) to authenticated;

-- Vérification publique : authenticité et intégrité (empreinte recalculée), sans contenu médical
create or replace function verify_report(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', r.number, 'title', r.title, 'kind', r.kind, 'clinic', c.name, 'signer', r.signer_name, 'signed_at', r.signed_at,
    'patient_initials', upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.',
    'status', r.status, 'hash', r.signature_hash,
    'intact', r.status = 'signe' and r.signature_hash = report_hash(r.title, r.body, r.signed_by, r.signed_at, r.verification_code),
    'amended', exists (select 1 from clinical_reports a where a.amends_id = r.id and a.status = 'signe'))
  from clinical_reports r join clinics c on c.id = r.clinic_id join patients p on p.id = r.patient_id
  where r.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;
revoke execute on function verify_report(text) from public;
grant execute on function verify_report(text) to anon, authenticated;

-- ---------------------------------------------------------------- modèles fournis par défaut
create or replace function seed_report_templates(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into report_templates(clinic_id, name, specialty, kind, body, created_by) values
  (p_clinic, 'Consultation de médecine générale', 'Médecine générale', 'consultation',
   E'MOTIF DE CONSULTATION\n{{motif}}\n\nANTÉCÉDENTS\n{{antecedents}}\nAllergies : {{allergies}}\n\nHISTOIRE DE LA MALADIE\n\n\nEXAMEN CLINIQUE\nConstantes : {{constantes}}\n\n\nCONCLUSION\n\n\nCONDUITE À TENIR\n', null),
  (p_clinic, 'Consultation de cardiologie', 'Cardiologie', 'consultation',
   E'MOTIF\n{{motif}}\n\nFACTEURS DE RISQUE CARDIOVASCULAIRE\nHTA :   Diabète :   Tabac :   Dyslipidémie :   Hérédité :\n\nEXAMEN\nTA bras droit :      TA bras gauche :      FC :\nAuscultation cardiaque :\nPouls périphériques :\nSignes d''insuffisance cardiaque :\n\nÉLECTROCARDIOGRAMME\nRythme :   Fréquence :   Axe :   PR :   QRS :   Repolarisation :\n\nCONCLUSION\n\n\nTRAITEMENT ET SUIVI\n', null),
  (p_clinic, 'Consultation de pédiatrie', 'Pédiatrie', 'consultation',
   E'MOTIF\n{{motif}}\n\nÂge : {{age}}\nPoids :     Taille :     Périmètre crânien :\nVaccinations à jour : oui / non\n\nEXAMEN\nConstantes : {{constantes}}\nÉtat général :\nSignes de danger PCIME : aucun / préciser\n\nCONCLUSION\n\n\nCONDUITE À TENIR\n', null),
  (p_clinic, 'Compte rendu d''hospitalisation', 'Médecine', 'hospitalisation',
   E'Patient(e) {{patient}}, {{age}}, hospitalisé(e) du {{date_entree}} au {{date_sortie}} en {{unite}}.\n\nMOTIF D''HOSPITALISATION\n{{motif}}\n\nANTÉCÉDENTS\n{{antecedents}}\nAllergies : {{allergies}}\n\nÉVOLUTION PENDANT LE SÉJOUR\n\n\nEXAMENS COMPLÉMENTAIRES\n\n\nDIAGNOSTIC DE SORTIE\n{{diagnostic}}\n\nTRAITEMENT DE SORTIE\n\n\nSUIVI\nRendez-vous de contrôle :\n', null),
  (p_clinic, 'Compte rendu opératoire', 'Chirurgie', 'operatoire',
   E'Intervention : \nDate : {{date}}\nOpérateur : {{medecin}}\nAide(s) :\nAnesthésie : générale / rachianesthésie / locale — anesthésiste :\n\nINDICATION\n\n\nINSTALLATION\n\n\nDESCRIPTION DE L''INTERVENTION\n\n\nINCIDENTS PER-OPÉRATOIRES\nAucun\n\nPRÉLÈVEMENTS / ANATOMOPATHOLOGIE\n\n\nCONSIGNES POST-OPÉRATOIRES\n', null),
  (p_clinic, 'Césarienne', 'Gynécologie-obstétrique', 'operatoire',
   E'Indication : \nTerme : \nAnesthésie : rachianesthésie / générale\n\nDESCRIPTION\nIncision de Pfannenstiel / médiane. Hystérotomie segmentaire transversale.\nExtraction d''un nouveau-né de sexe   , Apgar   /   , poids    g.\nDélivrance :   Révision utérine :\nHystérorraphie en   plan(s). Fermeture pariétale.\nPertes sanguines estimées :    ml\n\nCONSIGNES POST-OPÉRATOIRES\n', null),
  (p_clinic, 'Échographie obstétricale', 'Gynécologie-obstétrique', 'echographie',
   E'Indication : \nDate des dernières règles :     Terme selon les DDR :\n\nRÉSULTATS\nGrossesse : unique / multiple — évolutive\nActivité cardiaque : présente   FC :\nBiométrie : BIP :    PC :    PA :    LF :\nPoids fœtal estimé :      g\nPrésentation :\nPlacenta : localisation    grade\nLiquide amniotique : normal / oligoamnios / hydramnios\n\nCONCLUSION\n', null),
  (p_clinic, 'Radiographie thoracique', 'Imagerie', 'imagerie',
   E'Indication : \nTechnique : cliché de face debout, en inspiration.\n\nRÉSULTATS\nParenchyme pulmonaire :\nCul-de-sacs pleuraux :\nSilhouette cardiaque (index cardio-thoracique) :\nMédiastin :\nCadre osseux :\n\nCONCLUSION\n', null)
  on conflict (clinic_id, name) do nothing;
end $$;
revoke execute on function seed_report_templates(uuid) from public, anon, authenticated;

create or replace function clinics_seed_report_templates() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform seed_report_templates(new.id); return new; end $$;
drop trigger if exists clinics_seed_report_templates_trg on clinics;
create trigger clinics_seed_report_templates_trg after insert on clinics for each row execute function clinics_seed_report_templates();
revoke execute on function clinics_seed_report_templates() from public, anon, authenticated;
do $$ declare c uuid; begin for c in select id from clinics loop perform seed_report_templates(c); end loop; end $$;
