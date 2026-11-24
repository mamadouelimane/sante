-- Lot 97 : signature électronique avancée, déclarations d'état civil, commandes PNA, biométrie,
-- attribution des périmètres d'autorité (district, région, national) depuis la console.

-- ================================================================ signature électronique avancée
-- Clé ECDSA P-256 créée dans le navigateur du praticien ; la clé privée est chiffrée dans le navigateur
-- avec son code de signature (PBKDF2 600 000 itérations + AES-256-GCM). Le serveur ne voit jamais ni le code ni la clé en clair.
create table if not exists signing_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  public_jwk jsonb not null,
  fingerprint text not null unique check (fingerprint ~ '^[0-9a-f]{64}$'),
  encrypted_private jsonb not null,
  algorithm text not null default 'ECDSA-P256-SHA256',
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text
);
create unique index if not exists signing_keys_one_active on signing_keys(user_id) where revoked_at is null;
alter table signing_keys enable row level security;
revoke all on signing_keys from anon, authenticated;
grant all on signing_keys to service_role;

create or replace function register_signing_key(p_public jsonb, p_fingerprint text, p_encrypted jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null or current_clinic_id() is null then raise exception 'Connexion requise'; end if;
  if not (p_public ? 'x' and p_public ? 'y' and p_public->>'crv' = 'P-256') or p_public ? 'd' then raise exception 'Clé publique invalide'; end if;
  if not (p_encrypted ? 'salt' and p_encrypted ? 'iv' and p_encrypted ? 'data') then raise exception 'Clé privée chiffrée invalide'; end if;
  update signing_keys set revoked_at = now(), revoked_reason = 'remplacée' where user_id = auth.uid() and revoked_at is null;
  insert into signing_keys(public_jwk, fingerprint, encrypted_private) values (p_public, p_fingerprint, p_encrypted) returning id into v;
  perform log_admin_action('cle_signature_creee', 'profil', auth.uid()::text, (select full_name from profiles where id = auth.uid()), jsonb_build_object('empreinte', p_fingerprint));
  return v;
end $$;

create or replace function my_signing_key() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', id, 'fingerprint', fingerprint, 'encrypted_private', encrypted_private, 'public_jwk', public_jwk, 'created_at', created_at)
  from signing_keys where user_id = auth.uid() and revoked_at is null;
$$;

create or replace function revoke_signing_key(p_user uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user <> auth.uid() and not (has_role('admin') and exists (select 1 from profiles where id = p_user and clinic_id = current_clinic_id())) then raise exception 'Accès refusé'; end if;
  update signing_keys set revoked_at = now(), revoked_reason = coalesce(nullif(trim(p_reason), ''), 'révoquée') where user_id = p_user and revoked_at is null;
  perform log_admin_action('cle_signature_revoquee', 'profil', p_user::text, (select full_name from profiles where id = p_user), jsonb_build_object('motif', p_reason));
end $$;

alter table clinical_reports add column if not exists esig_signature text;
alter table clinical_reports add column if not exists esig_key_id uuid references signing_keys(id) on delete restrict;
alter table clinical_reports add column if not exists esig_at timestamptz;

create or replace function clinic_signing_keys() returns table(user_id uuid, full_name text, fingerprint text, created_at timestamptz, revoked_at timestamptz, signatures bigint)
language sql stable security definer set search_path = public as $$
  select k.user_id, p.full_name, k.fingerprint, k.created_at, k.revoked_at, (select count(*) from clinical_reports r where r.esig_key_id = k.id)
  from signing_keys k join profiles p on p.id = k.user_id where k.clinic_id = current_clinic_id() and has_role('admin', 'direction') order by k.created_at desc;
$$;


create or replace function trg_report_esig_once() returns trigger language plpgsql as $$
begin
  if old.esig_signature is not null and (new.esig_signature is distinct from old.esig_signature or new.esig_key_id is distinct from old.esig_key_id or new.esig_at is distinct from old.esig_at) then
    raise exception 'La signature électronique d''un compte rendu ne se modifie pas';
  end if;
  return new;
end $$;
drop trigger if exists clinical_reports_esig_once on clinical_reports;
create trigger clinical_reports_esig_once before update on clinical_reports for each row execute function trg_report_esig_once();

-- texte signé : préfixe, identifiant, empreinte du contenu signé, code de vérification
create or replace function report_esig_payload(p_report uuid) returns text
language sql stable security definer set search_path = public as $$
  select 'gravity-sante/cr/1|' || id || '|' || signature_hash || '|' || verification_code from clinical_reports where id = p_report and status = 'signe';
$$;
revoke all on function report_esig_payload(uuid) from public, anon;
grant execute on function report_esig_payload(uuid) to authenticated, service_role;

-- appelée par le serveur après vérification cryptographique de la signature
create or replace function attach_report_esignature(p_report uuid, p_key uuid, p_signature text) returns void
language plpgsql security definer set search_path = public as $$
declare r record; k record;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into r from clinical_reports where id = p_report for update;
  select * into k from signing_keys where id = p_key;
  if r.id is null or r.status <> 'signe' then raise exception 'Compte rendu non signé'; end if;
  if k.id is null or k.revoked_at is not null then raise exception 'Clé de signature révoquée ou inconnue'; end if;
  if k.user_id <> r.signed_by then raise exception 'Seul le signataire peut apposer sa signature électronique'; end if;
  if r.esig_signature is not null then raise exception 'Compte rendu déjà signé électroniquement'; end if;
  update clinical_reports set esig_signature = p_signature, esig_key_id = p_key, esig_at = now() where id = p_report;
end $$;
revoke all on function attach_report_esignature(uuid, uuid, text) from public, anon, authenticated;
grant execute on function attach_report_esignature(uuid, uuid, text) to service_role;

create or replace function verify_report(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', r.number, 'title', r.title, 'kind', r.kind, 'clinic', c.name, 'signer', r.signer_name, 'signed_at', r.signed_at,
    'patient_initials', upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.',
    'status', r.status, 'hash', r.signature_hash,
    'intact', r.status = 'signe' and r.signature_hash = report_hash(r.title, r.body, r.signed_by, r.signed_at, r.verification_code),
    'amended', exists (select 1 from clinical_reports a where a.amends_id = r.id and a.status = 'signe'),
    'esig', case when r.esig_signature is null then null else jsonb_build_object(
      'signature', r.esig_signature, 'at', r.esig_at, 'fingerprint', k.fingerprint, 'public_jwk', k.public_jwk, 'algorithm', k.algorithm, 'revoked_at', k.revoked_at,
      'payload', 'gravity-sante/cr/1|' || r.id || '|' || report_hash(r.title, r.body, r.signed_by, r.signed_at, r.verification_code) || '|' || r.verification_code) end)
  from clinical_reports r join clinics c on c.id = r.clinic_id join patients p on p.id = r.patient_id left join signing_keys k on k.id = r.esig_key_id
  where r.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;

-- ================================================================ déclarations d'état civil
alter table national_connectors drop constraint if exists national_connectors_kind_check;
alter table national_connectors add constraint national_connectors_kind_check check (kind in ('csu', 'registre_patients', 'openhim', 'sencsu', 'dhis2', 'etat_civil'));

create table if not exists civil_declarations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('naissance', 'deces')),
  newborn_id uuid unique references newborns(id) on delete restrict,
  death_id uuid unique references death_certificates(id) on delete restrict,
  number text not null default '',
  data jsonb not null,
  status text not null default 'a_transmettre' check (status in ('a_transmettre', 'transmise', 'enregistree', 'rejetee')),
  reference text,
  error text,
  verification_code text not null unique default upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 10)),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  transmitted_at timestamptz,
  check ((kind = 'naissance' and newborn_id is not null) or (kind = 'deces' and death_id is not null))
);
alter table civil_declarations enable row level security;
grant select on civil_declarations to authenticated;
grant all on civil_declarations to service_role;
drop policy if exists civil_declarations_read on civil_declarations;
create policy civil_declarations_read on civil_declarations for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'medecin', 'infirmier', 'accueil'));

create or replace function trg_civil_number() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('civil' || new.clinic_id::text));
  new.number := case new.kind when 'naissance' then 'N' else 'D' end || '-' || to_char(now(), 'YYYY') || '-' ||
    lpad((select count(*) + 1 from civil_declarations where clinic_id = new.clinic_id and kind = new.kind and extract(year from created_at) = extract(year from now()))::text, 5, '0');
  return new;
end $$;
drop trigger if exists civil_declarations_number on civil_declarations;
create trigger civil_declarations_number before insert on civil_declarations for each row execute function trg_civil_number();
insert into ledger_sources values ('civil_declarations', 'etat_civil', 'Déclarations d''état civil', 'id') on conflict (record_table) do nothing;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'civil_declarations_ledger') then
    create trigger civil_declarations_ledger after insert or update or delete on civil_declarations for each row execute function trg_ledger('etat_civil', 'id');
  end if;
end $$;

-- déclaration de naissance : données administratives uniquement (pas de donnée médicale)
create or replace function prepare_birth_declaration(p_newborn uuid, p_extra jsonb default '{}') returns uuid
language plpgsql security definer set search_path = public as $$
declare n record; v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Accès refusé'; end if;
  select nb.id, nb.sex, nb.alive, nb.rank, d.delivered_at, m.first_name mf, m.last_name ml, m.birth_date mb, m.nin mnin, m.address maddr, c.name cname, c.address caddr, c.region, c.district,
         ch.first_name cf, ch.last_name cl
    into n from newborns nb join deliveries d on d.id = nb.delivery_id join pregnancies pg on pg.id = d.pregnancy_id join patients m on m.id = pg.patient_id
    join clinics c on c.id = nb.clinic_id left join patients ch on ch.id = nb.patient_id
   where nb.id = p_newborn and nb.clinic_id = current_clinic_id();
  if n.id is null then raise exception 'Nouveau-né introuvable'; end if;
  if not n.alive then raise exception 'Enfant mort-né : la déclaration suit une procédure particulière, à faire sur papier'; end if;
  insert into civil_declarations(kind, newborn_id, data) values ('naissance', p_newborn, jsonb_strip_nulls(jsonb_build_object(
    'enfant_prenom', coalesce(nullif(p_extra->>'enfant_prenom', ''), n.cf), 'enfant_nom', coalesce(nullif(p_extra->>'enfant_nom', ''), n.cl, n.ml),
    'sexe', n.sex, 'rang', n.rank, 'ne_le', n.delivered_at, 'lieu', n.cname, 'adresse_lieu', n.caddr, 'region', n.region, 'district', n.district,
    'mere_prenom', n.mf, 'mere_nom', n.ml, 'mere_naissance', n.mb, 'mere_nin', n.mnin, 'mere_adresse', n.maddr,
    'pere_prenom', nullif(p_extra->>'pere_prenom', ''), 'pere_nom', nullif(p_extra->>'pere_nom', ''), 'pere_nin', nullif(p_extra->>'pere_nin', ''),
    'declarant', (select full_name from profiles where id = auth.uid()))))
  returning id into v;
  return v;
end $$;

create or replace function prepare_death_declaration(p_death uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare d record; v uuid;
begin
  if not has_role('admin', 'medecin', 'accueil') then raise exception 'Accès refusé'; end if;
  select dc.id, dc.status, dc.died_at, dc.place, dc.medicolegal_obstacle, dc.certifier_name, p.first_name, p.last_name, p.sex, p.birth_date, p.nin, p.address, c.name cname, c.region, c.district
    into d from death_certificates dc join patients p on p.id = dc.patient_id join clinics c on c.id = dc.clinic_id
   where dc.id = p_death and dc.clinic_id = current_clinic_id();
  if d.id is null then raise exception 'Certificat introuvable'; end if;
  if d.status <> 'certifie' then raise exception 'Le certificat de décès doit être certifié avant la déclaration'; end if;
  insert into civil_declarations(kind, death_id, data) values ('deces', p_death, jsonb_strip_nulls(jsonb_build_object(
    'defunt_prenom', d.first_name, 'defunt_nom', d.last_name, 'sexe', d.sex, 'ne_le', d.birth_date, 'nin', d.nin, 'adresse', d.address,
    'decede_le', d.died_at, 'lieu', coalesce(d.place, d.cname), 'etablissement', d.cname, 'region', d.region, 'district', d.district,
    'obstacle_medico_legal', d.medicolegal_obstacle, 'medecin_certificateur', d.certifier_name,
    'declarant', (select full_name from profiles where id = auth.uid()))))
  returning id into v;
  return v;
end $$;

create or replace function mark_civil_declaration(p_id uuid, p_status text, p_reference text, p_error text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Accès refusé'; end if;
  update civil_declarations set status = p_status, reference = coalesce(p_reference, reference), error = p_error,
    transmitted_at = case when p_status in ('transmise', 'enregistree') then coalesce(transmitted_at, now()) else transmitted_at end
   where id = p_id and clinic_id = current_clinic_id();
end $$;

create or replace function verify_civil_declaration(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('kind', d.kind, 'number', d.number, 'clinic', c.name, 'status', d.status, 'reference', d.reference, 'created_at', d.created_at,
    'initials', case d.kind when 'naissance' then upper(left(coalesce(d.data->>'enfant_prenom', '?'), 1)) || '. ' || upper(left(coalesce(d.data->>'enfant_nom', '?'), 1)) || '.'
                     else upper(left(d.data->>'defunt_prenom', 1)) || '. ' || upper(left(d.data->>'defunt_nom', 1)) || '.' end,
    'date', coalesce(d.data->>'ne_le', d.data->>'decede_le'))
  from civil_declarations d join clinics c on c.id = d.clinic_id where d.verification_code = upper(trim(p_code));
$$;
revoke all on function verify_civil_declaration(text) from public;
grant execute on function verify_civil_declaration(text) to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['register_signing_key(jsonb, text, jsonb)', 'my_signing_key()', 'revoke_signing_key(uuid, text)', 'clinic_signing_keys()',
    'prepare_birth_declaration(uuid, jsonb)', 'prepare_death_declaration(uuid)', 'mark_civil_declaration(uuid, text, text, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ================================================================ commande à la Pharmacie nationale d'approvisionnement
create or replace function create_pna_order(p_items jsonb, p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); s uuid; o uuid; it jsonb; nd record; n int := 0;
begin
  if not has_role('admin', 'pharmacie', 'achats') then raise exception 'Réservé à la pharmacie et aux achats'; end if;
  select id into s from suppliers where clinic_id = c and name = 'PNA — Pharmacie nationale d''approvisionnement';
  if s is null then
    insert into suppliers(clinic_id, name, address) values (c, 'PNA — Pharmacie nationale d''approvisionnement', 'Dakar') returning id into s;
  end if;
  insert into purchase_orders(clinic_id, supplier_id, created_by, notes) values (c, s, auth.uid(), coalesce(p_notes, 'Commande au catalogue national (PNA)')) returning id into o;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into nd from national_drugs where code = it->>'code' and active;
    if nd.code is null then raise exception 'Référence % absente du catalogue national', it->>'code'; end if;
    if coalesce((it->>'quantity')::int, 0) <= 0 then continue; end if;
    insert into purchase_order_items(clinic_id, order_id, kind, drug_id, label, quantity, unit_price)
    values (c, o, 'medicament', (select id from drugs where clinic_id = c and national_code = nd.code limit 1),
            nd.code || ' · ' || nd.dci || coalesce(' ' || nd.strength, '') || coalesce(' · ' || nd.form, ''), (it->>'quantity')::int, coalesce(nd.pna_price, 0));
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Aucune ligne à commander'; end if;
  update purchase_orders set total = (select coalesce(sum(quantity::bigint * unit_price), 0) from purchase_order_items where order_id = o) where id = o;
  return o;
end $$;
revoke all on function create_pna_order(jsonb, text) from public, anon;
grant execute on function create_pna_order(jsonb, text) to authenticated, service_role;

-- ================================================================ biométrie (agent local de lecteur d'empreintes)
alter table clinics add column if not exists biometric_mode text not null default 'desactive' check (biometric_mode in ('desactive', 'simulation', 'agent'));
alter table clinics add column if not exists biometric_agent_url text not null default 'http://127.0.0.1:7755' check (biometric_agent_url ~ '^https?://(127\.0\.0\.1|localhost)(:[0-9]+)?$');
create table if not exists patient_biometrics (
  patient_id uuid primary key references patients(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  finger text not null check (finger in ('pouce_droit', 'index_droit', 'pouce_gauche', 'index_gauche')),
  template text not null,
  format text not null default 'ISO19794-2',
  quality int check (quality between 0 and 100),
  simulated boolean not null default false,
  consent_at timestamptz not null,
  enrolled_by uuid references profiles(id) on delete set null,
  enrolled_at timestamptz not null default now()
);
alter table patient_biometrics enable row level security;
revoke all on patient_biometrics from anon, authenticated;
grant all on patient_biometrics to service_role;

-- ================================================================ périmètres d'autorité attribués par l'exploitant
create or replace function platform_authority_grants() returns table(clinic_id uuid, clinic text, facility_level text, scope text, region text, district text, label text, granted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.facility_level, g.scope, g.region, g.district, g.label, g.granted_at
  from clinics c left join authority_grants g on g.clinic_id = c.id
  where is_platform_operator() and (g.clinic_id is not null or c.facility_level = 'autorite') order by g.scope nulls last, c.name;
$$;
create or replace function platform_set_authority_grant(p_clinic uuid, p_scope text, p_region text, p_district text, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if p_scope is null then
    delete from authority_grants where clinic_id = p_clinic;
    perform log_admin_action('autorite_retiree', 'etablissement', p_clinic::text, (select name from clinics where id = p_clinic), '{}', 'plateforme', p_clinic);
    return;
  end if;
  if p_scope <> 'national' and not (p_region = any (sn_regions())) then raise exception 'Région inconnue'; end if;
  insert into authority_grants(clinic_id, scope, region, district, label) values (p_clinic, p_scope, case when p_scope = 'national' then null else p_region end,
    case when p_scope = 'district' then nullif(trim(p_district), '') end, trim(p_label))
  on conflict (clinic_id) do update set scope = excluded.scope, region = excluded.region, district = excluded.district, label = excluded.label, granted_at = now();
  update clinics set facility_level = 'autorite' where id = p_clinic and facility_level is distinct from 'autorite';
  perform log_admin_action('autorite_attribuee', 'etablissement', p_clinic::text, (select name from clinics where id = p_clinic),
    jsonb_build_object('perimetre', p_scope, 'region', p_region, 'district', p_district), 'plateforme', p_clinic);
end $$;
revoke all on function platform_authority_grants() from public, anon;
revoke all on function platform_set_authority_grant(uuid, text, text, text, text) from public, anon;
grant execute on function platform_authority_grants() to authenticated, service_role;
grant execute on function platform_set_authority_grant(uuid, text, text, text, text) to authenticated, service_role;
