-- Gravity Santé — lot 104 : gestion des archives.
-- Référentiel de conservation (plan de classement et durées d'utilité administrative, à faire valider par la
-- Direction des Archives du Sénégal), localisation physique (bâtiment, salle, rayon, tablette), unités
-- d'archives papier ou électroniques (dossiers, boîtes, registres), versements des services au service des
-- archives, prêts et communications (dossiers patients tracés), numérisation, archivage électronique des
-- documents signés de Gravity (procès-verbaux, courriers, notes, documents qualité) avec empreinte SHA-256 et
-- contrôle d'intégrité, éliminations validées par le circuit de validation et procès-verbal d'élimination.
-- Idempotent ; la valeur d'énumération 'archives' est ajoutée en 0113.

alter table approval_circuits drop constraint if exists approval_circuits_object_type_check;
alter table approval_circuits add constraint approval_circuits_object_type_check check (object_type in
  ('demande_interne', 'demande_achat', 'bon_commande', 'document', 'courrier_sortant', 'note', 'communication_externe', 'elimination_archives'));

create table if not exists archive_series (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  title text not null,
  category text not null check (category in ('medical', 'administratif', 'financier', 'rh', 'juridique', 'technique', 'instances')),
  retention_years integer not null check (retention_years between 0 and 200),     -- durée d'utilité administrative
  trigger text not null default 'cloture' check (trigger in ('cloture', 'creation', 'fin_annee')),
  final_action text not null check (final_action in ('destruction', 'conservation', 'tri')),
  legal_basis text,
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists archive_locations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,                       -- ex. A-2-R04-T3
  label text not null,                      -- Bâtiment A · Salle 2 · Rayon 4 · Tablette 3
  capacity integer check (capacity is null or capacity > 0),
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists archive_units (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  series_id uuid not null references archive_series(id) on delete restrict,
  title text not null check (length(trim(title)) >= 3),
  description text,
  department_id uuid references departments(id) on delete set null,       -- service producteur
  patient_id uuid references patients(id) on delete set null,             -- dossier médical papier
  medium text not null default 'papier' check (medium in ('papier', 'electronique', 'mixte')),
  date_from date,
  date_to date,
  closed_on date,
  location_id uuid references archive_locations(id) on delete set null,
  box text,
  status text not null default 'en_service' check (status in ('en_service', 'archive', 'en_pret', 'elimine', 'transfere')),
  retention_until date,
  final_action text,
  legal_hold boolean not null default false,
  hold_reason text,
  source_type text check (source_type in ('pv', 'courrier', 'note', 'document_qualite')),
  source_id uuid,
  content_hash text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  eliminated_at timestamptz,
  unique (clinic_id, source_type, source_id)
);
create index if not exists archive_units_series on archive_units(clinic_id, series_id);
create index if not exists archive_units_due on archive_units(clinic_id, retention_until) where status in ('en_service', 'archive');
create table if not exists archive_files (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  unit_id uuid not null references archive_units(id) on delete cascade,
  file_name text not null,
  mime text not null,
  size integer not null check (size between 1 and 20971520),
  sha256 text not null,
  content bytea,                            -- effacé à l'élimination ; l'empreinte reste
  uploaded_by uuid references profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now()
);
create table if not exists archive_transfers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  department_id uuid not null references departments(id) on delete restrict,
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  note text,
  status text not null default 'propose' check (status in ('propose', 'accepte', 'refuse')),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
alter table archive_units add column if not exists transfer_id uuid references archive_transfers(id) on delete set null;
create table if not exists archive_loans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  unit_id uuid not null references archive_units(id) on delete cascade,
  borrower_id uuid not null references profiles(id) on delete cascade,
  department_id uuid references departments(id) on delete set null,
  reason text not null,
  status text not null default 'demande' check (status in ('demande', 'sorti', 'rendu', 'refuse')),
  requested_at timestamptz not null default now(),
  due_on date,
  out_at timestamptz,
  returned_at timestamptz,
  handled_by uuid references profiles(id) on delete set null,
  refusal_note text
);
create index if not exists archive_loans_unit on archive_loans(unit_id, requested_at desc);
create table if not exists archive_eliminations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  status text not null default 'en_validation' check (status in ('en_validation', 'autorisee', 'executee', 'refusee')),
  note text,
  method text,                              -- broyage, incinération, effacement sécurisé
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  executed_by uuid references profiles(id) on delete set null,
  executed_at timestamptz,
  decision_note text
);
create table if not exists archive_elimination_units (
  elimination_id uuid not null references archive_eliminations(id) on delete cascade,
  unit_id uuid not null references archive_units(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  primary key (elimination_id, unit_id)
);
create table if not exists archive_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  unit_id uuid references archive_units(id) on delete cascade,
  at timestamptz not null default now(),
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  action text not null,
  note text
);

-- numérotation
create or replace function archive_number(p_clinic uuid, p_prefix text) returns text
language sql security definer set search_path = public as $$
  select p_prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(next_counter(p_clinic, 'archive_' || p_prefix || to_char(now(), 'YYYY'))::text, 5, '0')
$$;

-- échéance de conservation selon la série et la date de clôture
create or replace function archive_units_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare s archive_series; base date;
begin
  if new.number is null then new.number := archive_number(new.clinic_id, 'ARC'); end if;
  select * into s from archive_series where id = new.series_id;
  base := case s.trigger when 'creation' then coalesce(new.date_from, new.created_at::date, current_date)
                         when 'fin_annee' then make_date(extract(year from coalesce(new.date_to, new.closed_on, current_date))::int, 12, 31)
                         else coalesce(new.closed_on, new.date_to) end;
  new.retention_until := case when base is null or s.final_action = 'conservation' then null else (base + make_interval(years => s.retention_years))::date end;
  new.final_action := s.final_action;
  return new;
end $$;
drop trigger if exists archive_units_before on archive_units;
create trigger archive_units_before before insert or update of series_id, closed_on, date_from, date_to on archive_units for each row execute function archive_units_before();

create or replace function archivist() returns boolean
language sql stable security definer set search_path = public as $$ select has_role('admin', 'archives') $$;

create or replace function archive_log_add(p_unit uuid, p_action text, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into archive_log(clinic_id, unit_id, action, note) select clinic_id, id, p_action, nullif(trim(p_note), '') from archive_units where id = p_unit
$$;

-- RLS : le service des archives voit tout ; un service voit ses propres unités ; les dossiers médicaux et
-- les unités prêtées sont visibles de l'emprunteur pendant le prêt.
alter table archive_series enable row level security;
alter table archive_locations enable row level security;
alter table archive_units enable row level security;
alter table archive_files enable row level security;
alter table archive_transfers enable row level security;
alter table archive_loans enable row level security;
alter table archive_eliminations enable row level security;
alter table archive_elimination_units enable row level security;
alter table archive_log enable row level security;
drop policy if exists archive_series_read on archive_series;
create policy archive_series_read on archive_series for select using (clinic_id = current_clinic_id());
drop policy if exists archive_series_write on archive_series;
create policy archive_series_write on archive_series for all using (clinic_id = current_clinic_id() and archivist()) with check (clinic_id = current_clinic_id() and archivist());
drop policy if exists archive_locations_read on archive_locations;
create policy archive_locations_read on archive_locations for select using (clinic_id = current_clinic_id());
drop policy if exists archive_locations_write on archive_locations;
create policy archive_locations_write on archive_locations for all using (clinic_id = current_clinic_id() and archivist()) with check (clinic_id = current_clinic_id() and archivist());

create or replace function archive_unit_visible(u archive_units) returns boolean
language sql stable security definer set search_path = public as $$
  select u.clinic_id = current_clinic_id() and (
    has_role('admin', 'archives', 'direction')
    or (u.department_id is not null and u.department_id = (select department_id from profiles where id = auth.uid()))
    or exists (select 1 from archive_loans l where l.unit_id = u.id and l.borrower_id = auth.uid() and l.status in ('demande', 'sorti')))
$$;
drop policy if exists archive_units_read on archive_units;
create policy archive_units_read on archive_units for select using (archive_unit_visible(archive_units));
drop policy if exists archive_files_read on archive_files;
create policy archive_files_read on archive_files for select using (exists (select 1 from archive_units u where u.id = unit_id));
drop policy if exists archive_transfers_read on archive_transfers;
create policy archive_transfers_read on archive_transfers for select using (clinic_id = current_clinic_id() and (archivist() or has_role('direction') or requested_by = auth.uid()
  or department_id = (select department_id from profiles where id = auth.uid())));
drop policy if exists archive_loans_read on archive_loans;
create policy archive_loans_read on archive_loans for select using (clinic_id = current_clinic_id() and (archivist() or has_role('direction') or borrower_id = auth.uid()));
drop policy if exists archive_eliminations_read on archive_eliminations;
create policy archive_eliminations_read on archive_eliminations for select using (clinic_id = current_clinic_id() and (archivist() or has_role('direction')
  or exists (select 1 from approvals a where a.object_type = 'elimination_archives' and a.object_id = archive_eliminations.id and approval_can_decide(a))));
drop policy if exists archive_elimination_units_read on archive_elimination_units;
create policy archive_elimination_units_read on archive_elimination_units for select using (exists (select 1 from archive_eliminations e where e.id = elimination_id));
drop policy if exists archive_log_read on archive_log;
create policy archive_log_read on archive_log for select using (clinic_id = current_clinic_id() and (archivist() or has_role('direction')));

grant select, insert, update, delete on archive_series, archive_locations to authenticated;
grant select on archive_units, archive_transfers, archive_loans, archive_eliminations, archive_elimination_units, archive_log to authenticated;
grant select (id, clinic_id, unit_id, file_name, mime, size, sha256, uploaded_by, uploaded_at) on archive_files to authenticated;
grant all on archive_series, archive_locations, archive_units, archive_files, archive_transfers, archive_loans, archive_eliminations, archive_elimination_units, archive_log to service_role;

-- ================================================================ unités
create or replace function archive_unit_save(p_id uuid, p_series uuid, p_title text, p_description text, p_department uuid, p_patient uuid, p_medium text,
  p_from date, p_to date, p_closed date, p_location uuid, p_box text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v uuid; dept uuid;
begin
  if not exists (select 1 from archive_series where id = p_series and clinic_id = c and active) then raise exception 'Choisissez une série du plan de classement'; end if;
  if p_location is not null and not exists (select 1 from archive_locations where id = p_location and clinic_id = c) then raise exception 'Emplacement inconnu'; end if;
  if p_patient is not null and not exists (select 1 from patients where id = p_patient and clinic_id = c) then raise exception 'Patient inconnu'; end if;
  if p_from is not null and p_to is not null and p_to < p_from then raise exception 'Dates extrêmes incohérentes'; end if;
  select department_id into dept from profiles where id = auth.uid();
  if not archivist() and coalesce(p_department, dept) is distinct from dept then raise exception 'Vous enregistrez les archives de votre service'; end if;
  if p_id is null then
    insert into archive_units(clinic_id, series_id, title, description, department_id, patient_id, medium, date_from, date_to, closed_on, location_id, box, status)
    values (c, p_series, trim(p_title), nullif(trim(p_description), ''), coalesce(p_department, dept), p_patient, coalesce(p_medium, 'papier'), p_from, p_to, p_closed,
            case when archivist() then p_location end, nullif(trim(p_box), ''), case when archivist() and p_location is not null then 'archive' else 'en_service' end)
    returning id into v;
    perform archive_log_add(v, 'Enregistrée', null);
  else
    update archive_units set series_id = p_series, title = trim(p_title), description = nullif(trim(p_description), ''), department_id = coalesce(p_department, department_id),
      patient_id = p_patient, medium = coalesce(p_medium, medium), date_from = p_from, date_to = p_to, closed_on = p_closed,
      location_id = case when archivist() then p_location else location_id end, box = nullif(trim(p_box), '')
    where id = p_id and clinic_id = c and status not in ('elimine') and (archivist() or (department_id = dept and status = 'en_service')) returning id into v;
    if v is null then raise exception 'Unité introuvable ou non modifiable'; end if;
    perform archive_log_add(v, 'Description modifiée', null);
  end if;
  return v;
end $$;

create or replace function archive_set_hold(p_unit uuid, p_hold boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'archives', 'direction') then raise exception 'Réservé aux archives et à la direction'; end if;
  if p_hold and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif du gel (contentieux, enquête…)'; end if;
  update archive_units set legal_hold = p_hold, hold_reason = case when p_hold then trim(p_reason) end where id = p_unit and clinic_id = current_clinic_id();
  perform archive_log_add(p_unit, case when p_hold then 'Gel pour contentieux' else 'Gel levé' end, p_reason);
end $$;

-- pièce numérisée (déposée par le serveur après contrôle)
create or replace function archive_add_file(p_unit uuid, p_name text, p_mime text, p_size integer, p_sha text, p_content bytea) returns uuid
language plpgsql security definer set search_path = public as $$
declare u archive_units; f uuid;
begin
  select * into u from archive_units where id = p_unit and clinic_id = current_clinic_id();
  if u.id is null or not archive_unit_visible(u) then raise exception 'Unité introuvable'; end if;
  if u.status = 'elimine' then raise exception 'Unité éliminée'; end if;
  if not archivist() and u.status <> 'en_service' then raise exception 'Seul le service des archives complète une unité archivée'; end if;
  insert into archive_files(clinic_id, unit_id, file_name, mime, size, sha256, content) values (u.clinic_id, u.id, p_name, p_mime, p_size, p_sha, p_content) returning id into f;
  update archive_units set medium = case when medium = 'papier' then 'mixte' else medium end where id = u.id;
  perform archive_log_add(u.id, 'Pièce numérisée ajoutée : ' || p_name, null);
  return f;
end $$;

-- ================================================================ versements
create or replace function archive_transfer_propose(p_units uuid[], p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); t uuid; dept uuid; n integer;
begin
  select department_id into dept from profiles where id = auth.uid();
  if dept is null and not archivist() then raise exception 'Vous n''êtes rattaché(e) à aucun service'; end if;
  select count(*) into n from archive_units where id = any(p_units) and clinic_id = c and status = 'en_service' and transfer_id is null and (archivist() or department_id = dept);
  if n = 0 or n <> cardinality(p_units) then raise exception 'Choisissez des unités en service de votre service, pas encore versées'; end if;
  select coalesce(dept, (select department_id from archive_units where id = p_units[1])) into dept;
  insert into archive_transfers(clinic_id, number, department_id, note) values (c, archive_number(c, 'VRS'), dept, nullif(trim(p_note), '')) returning id into t;
  update archive_units set transfer_id = t where id = any(p_units);
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select c, p.id, 'info', 'Versement proposé aux archives', n || ' unité(s)', '/archives/versements/' || t
  from profiles p where p.clinic_id = c and p.active and (p.role = 'archives' or 'archives' = any(p.extra_roles));
  return t;
end $$;

create or replace function archive_transfer_decide(p_transfer uuid, p_ok boolean, p_location uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t archive_transfers;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  select * into t from archive_transfers where id = p_transfer and clinic_id = current_clinic_id() for update;
  if t.id is null or t.status <> 'propose' then raise exception 'Versement introuvable ou déjà traité'; end if;
  if p_ok and p_location is null then raise exception 'Indiquez l''emplacement de rangement'; end if;
  if not p_ok and coalesce(trim(p_note), '') = '' then raise exception 'Indiquez le motif du refus'; end if;
  update archive_transfers set status = case when p_ok then 'accepte' else 'refuse' end, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(trim(p_note), '') where id = t.id;
  insert into archive_log(clinic_id, unit_id, action, note)
  select t.clinic_id, id, case when p_ok then 'Versée aux archives (' || t.number || ')' else 'Versement refusé (' || t.number || ')' end, nullif(trim(p_note), '')
  from archive_units where transfer_id = t.id;
  if p_ok then
    update archive_units set status = 'archive', location_id = coalesce(location_id, p_location), closed_on = coalesce(closed_on, date_to, current_date) where transfer_id = t.id;
  else
    update archive_units set transfer_id = null where transfer_id = t.id;
  end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select t.clinic_id, t.requested_by, case when p_ok then 'info' else 'warn' end, 'Versement ' || t.number || case when p_ok then ' accepté' else ' refusé' end, p_note, '/archives/versements/' || t.id
  where t.requested_by is not null;
end $$;

-- ================================================================ prêts et communications
create or replace function archive_loan_request(p_unit uuid, p_reason text, p_due date) returns uuid
language plpgsql security definer set search_path = public as $$
declare u archive_units; l uuid;
begin
  select * into u from archive_units where id = p_unit and clinic_id = current_clinic_id();
  if u.id is null then raise exception 'Unité introuvable'; end if;
  if u.status <> 'archive' then raise exception 'Seule une unité conservée aux archives peut être prêtée'; end if;
  if u.medium = 'electronique' then raise exception 'Archive électronique : consultez-la directement'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif de la demande'; end if;
  if exists (select 1 from archive_loans where unit_id = u.id and status in ('demande', 'sorti')) then raise exception 'Unité déjà demandée ou sortie'; end if;
  insert into archive_loans(clinic_id, unit_id, borrower_id, department_id, reason, due_on)
  values (u.clinic_id, u.id, auth.uid(), (select department_id from profiles where id = auth.uid()), trim(p_reason), coalesce(p_due, current_date + 15)) returning id into l;
  perform archive_log_add(u.id, 'Demande de communication', p_reason);
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select u.clinic_id, p.id, 'info', 'Demande de dossier : ' || u.number, u.title, '/archives/prets'
  from profiles p where p.clinic_id = u.clinic_id and p.active and (p.role = 'archives' or 'archives' = any(p.extra_roles));
  return l;
end $$;

create or replace function archive_loan_step(p_loan uuid, p_action text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare l archive_loans; u archive_units;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  select * into l from archive_loans where id = p_loan and clinic_id = current_clinic_id() for update;
  if l.id is null then raise exception 'Prêt introuvable'; end if;
  select * into u from archive_units where id = l.unit_id;
  if p_action = 'sortir' and l.status = 'demande' then
    update archive_loans set status = 'sorti', out_at = now(), handled_by = auth.uid() where id = l.id;
    update archive_units set status = 'en_pret' where id = u.id;
    -- dossier médical : la consultation est tracée dans le journal des accès du patient
    if u.patient_id is not null then
      insert into access_log(clinic_id, user_id, patient_id, resource, resource_id, reason) values (u.clinic_id, l.borrower_id, u.patient_id, 'archives', u.id::text, 'Prêt du dossier papier : ' || l.reason);
    end if;
    perform archive_log_add(u.id, 'Sortie en prêt', null);
  elsif p_action = 'rendre' and l.status = 'sorti' then
    update archive_loans set status = 'rendu', returned_at = now(), handled_by = auth.uid() where id = l.id;
    update archive_units set status = 'archive' where id = u.id;
    perform archive_log_add(u.id, 'Retour de prêt', p_note);
  elsif p_action = 'refuser' and l.status = 'demande' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Indiquez le motif du refus'; end if;
    update archive_loans set status = 'refuse', refusal_note = trim(p_note), handled_by = auth.uid() where id = l.id;
    perform archive_log_add(u.id, 'Communication refusée', p_note);
  else raise exception 'Action impossible dans l''état actuel du prêt';
  end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select l.clinic_id, l.borrower_id, 'info', case p_action when 'sortir' then 'Dossier prêt à retirer : ' when 'rendre' then 'Retour enregistré : ' else 'Demande refusée : ' end || u.number, coalesce(p_note, u.title), '/archives/prets'
  where p_action <> 'rendre';
end $$;

-- ================================================================ archivage électronique des documents signés
create or replace function archive_series_for(p_clinic uuid, p_code text) returns uuid
language sql stable security definer set search_path = public as $$ select id from archive_series where clinic_id = p_clinic and code = p_code $$;

-- dépose un document signé de Gravity : la copie (texte canonique) et son empreinte sont figées
create or replace function archive_deposit(p_type text, p_id uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare c uuid := current_clinic_id(); u uuid; title text; body text; dept uuid; d1 date; ser uuid; h text;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  if exists (select 1 from archive_units where clinic_id = c and source_type = p_type and source_id = p_id) then raise exception 'Déjà archivé'; end if;
  if p_type = 'pv' then
    select 'PV ' || p.number || ' · ' || p.instance, pv_canonical(p.id), m.department_id, m.starts_at::date, archive_series_for(c, 'INST-PV')
      into title, body, dept, d1, ser from meeting_pv p join meetings m on m.id = p.meeting_id where p.id = p_id and p.clinic_id = c and p.status = 'signe';
  elsif p_type = 'courrier' then
    select m.number || ' · ' || m.subject || ' (' || m.correspondent || ')',
           concat_ws(E'\n', m.number, m.direction, m.mail_date, m.correspondent, m.subject, coalesce(m.body, m.summary, ''), coalesce(m.signatory, '')),
           m.department_id, m.mail_date, archive_series_for(c, 'ADM-COUR')
      into title, body, dept, d1, ser from mail_items m where m.id = p_id and m.clinic_id = c and m.status in ('envoye', 'repondu', 'classe');
  elsif p_type = 'note' then
    select n.number || ' · ' || n.title, concat_ws(E'\n', n.number, n.kind, n.title, n.body, coalesce(n.signatory, ''), n.published_at), n.department_id, n.published_at::date, archive_series_for(c, 'ADM-NOTE')
      into title, body, dept, d1, ser from staff_notes n where n.id = p_id and n.clinic_id = c and n.status in ('publiee', 'archivee');
  elsif p_type = 'document_qualite' then
    select d.code || ' v' || v.version || ' · ' || d.title, concat_ws(E'\n', d.code, v.version, d.title, v.body, v.applicable_at), d.department_id, v.applicable_at::date, archive_series_for(c, 'QUAL-DOC')
      into title, body, dept, d1, ser from qdoc_versions v join qdocs d on d.id = v.doc_id where v.id = p_id and v.clinic_id = c and v.status in ('applicable', 'archivee');
  else raise exception 'Type de document inconnu';
  end if;
  if title is null then raise exception 'Document introuvable ou pas encore signé'; end if;
  if ser is null then raise exception 'Série du plan de classement manquante : chargez le référentiel de conservation'; end if;
  h := encode(digest(body, 'sha256'), 'hex');
  insert into archive_units(clinic_id, series_id, title, department_id, medium, date_from, date_to, closed_on, status, source_type, source_id, content_hash)
  values (c, ser, title, dept, 'electronique', d1, d1, d1, 'archive', p_type, p_id, h) returning id into u;
  insert into archive_files(clinic_id, unit_id, file_name, mime, size, sha256, content)
  values (c, u, regexp_replace(title, '[^A-Za-z0-9._-]+', '_', 'g') || '.txt', 'text/plain', octet_length(convert_to(body, 'UTF8')), h, convert_to(body, 'UTF8'));
  perform archive_log_add(u, 'Archivage électronique (empreinte ' || left(h, 12) || '…)', null);
  return u;
end $$;

-- contrôle d'intégrité : recalcule l'empreinte de chaque pièce conservée
create or replace function archive_verify(p_unit uuid) returns table(file_id uuid, file_name text, ok boolean)
language sql stable security definer set search_path = public, extensions as $$
  select f.id, f.file_name, f.content is not null and encode(digest(f.content, 'sha256'), 'hex') = f.sha256
  from archive_files f join archive_units u on u.id = f.unit_id
  where f.unit_id = p_unit and archive_unit_visible(u)
$$;

-- documents signés pas encore archivés (à proposer au service des archives)
create or replace function archive_pending_documents() returns table(source_type text, source_id uuid, label text, signed_on date)
language sql stable security definer set search_path = public as $$
  select * from (
    select 'pv'::text, p.id, 'PV ' || p.number || ' · ' || p.instance, greatest(p.president_signed_at, p.secretary_signed_at)::date
      from meeting_pv p where p.clinic_id = current_clinic_id() and p.status = 'signe'
    union all
    select 'courrier', m.id, m.number || ' · ' || m.subject, coalesce(m.sent_at, m.closed_at, m.created_at)::date
      from mail_items m where m.clinic_id = current_clinic_id() and m.status in ('envoye', 'repondu', 'classe')
    union all
    select 'note', n.id, coalesce(n.number, '') || ' · ' || n.title, n.published_at::date
      from staff_notes n where n.clinic_id = current_clinic_id() and n.status in ('publiee', 'archivee')
    union all
    select 'document_qualite', v.id, d.code || ' v' || v.version || ' · ' || d.title, v.applicable_at::date
      from qdoc_versions v join qdocs d on d.id = v.doc_id where v.clinic_id = current_clinic_id() and v.status in ('applicable', 'archivee')
  ) x(source_type, source_id, label, signed_on)
  where archivist() and not exists (select 1 from archive_units u where u.clinic_id = current_clinic_id() and u.source_type = x.source_type and u.source_id = x.source_id)
  order by signed_on desc nulls last
$$;

-- ================================================================ éliminations
create or replace function archive_elimination_propose(p_units uuid[], p_method text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); e uuid; n integer; bad text; k integer;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  select string_agg(number, ', ') into bad from archive_units where id = any(p_units) and clinic_id = c
    and (legal_hold or final_action = 'conservation' or retention_until is null or retention_until >= current_date or status not in ('archive', 'en_service')
         or exists (select 1 from archive_elimination_units x join archive_eliminations el on el.id = x.elimination_id where x.unit_id = archive_units.id and el.status in ('en_validation', 'autorisee')));
  if bad is not null then raise exception 'Non éliminables (durée non échue, conservation définitive, gel ou proposition en cours) : %', bad; end if;
  select count(*) into n from archive_units where id = any(p_units) and clinic_id = c;
  if n = 0 or n <> cardinality(p_units) then raise exception 'Choisissez des unités à éliminer'; end if;
  insert into archive_eliminations(clinic_id, number, method, note) values (c, archive_number(c, 'ELM'), coalesce(nullif(trim(p_method), ''), 'Broyage sécurisé'), nullif(trim(p_note), '')) returning id into e;
  insert into archive_elimination_units(elimination_id, unit_id, clinic_id) select e, unnest(p_units), c;
  k := approval_start('elimination_archives', e, 0, null, 'Élimination d''archives ' || (select number from archive_eliminations where id = e) || ' (' || n || ' unité(s))', '/archives/eliminations/' || e);
  if k = 0 then
    if not has_role('admin', 'direction') then
      raise exception 'Aucun circuit de validation des éliminations : configurez-le (Paramètres → Circuits de validation)';
    end if;
    update archive_eliminations set status = 'autorisee' where id = e;
  end if;
  return e;
end $$;

create or replace function archive_elimination_execute(p_elim uuid, p_method text) returns integer
language plpgsql security definer set search_path = public as $$
declare el archive_eliminations; n integer;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  select * into el from archive_eliminations where id = p_elim and clinic_id = current_clinic_id() for update;
  if el.id is null or el.status <> 'autorisee' then raise exception 'L''élimination doit être autorisée par le circuit de validation'; end if;
  if exists (select 1 from archive_units u join archive_elimination_units x on x.unit_id = u.id where x.elimination_id = el.id and u.legal_hold) then
    raise exception 'Une unité a été gelée depuis l''autorisation : retirez-la ou levez le gel'; end if;
  update archive_files set content = null where unit_id in (select unit_id from archive_elimination_units where elimination_id = el.id);
  update archive_units set status = 'elimine', eliminated_at = now(), location_id = null where id in (select unit_id from archive_elimination_units where elimination_id = el.id);
  get diagnostics n = row_count;
  update archive_eliminations set status = 'executee', executed_by = auth.uid(), executed_at = now(), method = coalesce(nullif(trim(p_method), ''), method) where id = el.id;
  insert into archive_log(clinic_id, unit_id, action, note) select el.clinic_id, unit_id, 'Éliminée (' || el.number || ')', p_method from archive_elimination_units where elimination_id = el.id;
  return n;
end $$;

-- circuits : décision finale des éliminations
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
  elsif p_type = 'courrier_sortant' then
    update mail_items set status = case when p_ok then 'valide' else 'rejete' end, rejection_note = case when p_ok then null else p_note end,
      signatory = coalesce(signatory, case when p_ok then (select full_name from profiles where id = auth.uid()) end) where id = p_id;
    perform mail_log_add(p_id, case when p_ok then 'Signé, validé pour envoi' else 'Refusé à la signature' end, p_note);
  elsif p_type = 'note' then
    if p_ok then perform note_publish(p_id);
    else update staff_notes set status = 'rejetee', rejection_note = p_note where id = p_id; end if;
  elsif p_type = 'communication_externe' then
    update ext_comms set status = case when p_ok then 'valide' else 'rejete' end, rejection_note = case when p_ok then null else p_note end where id = p_id;
  elsif p_type = 'elimination_archives' then
    update archive_eliminations set status = case when p_ok then 'autorisee' else 'refusee' end, decision_note = p_note where id = p_id and status = 'en_validation';
  end if;
end $$;

-- ================================================================ référentiel de conservation type
create or replace function archive_seed_series() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not archivist() then raise exception 'Réservé au service des archives'; end if;
  insert into archive_series(clinic_id, code, title, category, retention_years, trigger, final_action, legal_basis) values
    (current_clinic_id(), 'MED-DOS', 'Dossiers médicaux des patients (papier)', 'medical', 20, 'cloture', 'tri', 'Durée usuelle : 20 ans après le dernier passage ; à confirmer avec la Direction des Archives du Sénégal'),
    (current_clinic_id(), 'MED-REG', 'Registres de consultation, d''hospitalisation et d''accouchement', 'medical', 30, 'fin_annee', 'conservation', 'Intérêt historique et statistique'),
    (current_clinic_id(), 'MED-IMG', 'Clichés et comptes rendus d''imagerie', 'medical', 20, 'cloture', 'destruction', null),
    (current_clinic_id(), 'MED-LAB', 'Comptes rendus de laboratoire', 'medical', 20, 'cloture', 'destruction', null),
    (current_clinic_id(), 'ETC-DEC', 'Déclarations de naissance et de décès', 'juridique', 0, 'creation', 'conservation', 'Conservation définitive'),
    (current_clinic_id(), 'FIN-PIE', 'Pièces comptables et justificatifs de dépenses', 'financier', 10, 'fin_annee', 'destruction', 'Durée usuelle des pièces comptables'),
    (current_clinic_id(), 'FIN-BUD', 'Budgets et comptes administratifs', 'financier', 0, 'fin_annee', 'conservation', 'Conservation définitive'),
    (current_clinic_id(), 'FIN-MAR', 'Marchés publics et contrats', 'financier', 10, 'cloture', 'tri', 'Après la fin d''exécution du marché'),
    (current_clinic_id(), 'RH-DOS', 'Dossiers individuels du personnel', 'rh', 50, 'cloture', 'tri', 'Après le départ de l''agent'),
    (current_clinic_id(), 'RH-PAI', 'Bulletins et états de paie', 'rh', 50, 'fin_annee', 'conservation', 'Droits à pension'),
    (current_clinic_id(), 'ADM-COUR', 'Courrier arrivé et départ', 'administratif', 5, 'fin_annee', 'tri', null),
    (current_clinic_id(), 'ADM-NOTE', 'Notes de service et circulaires', 'administratif', 10, 'fin_annee', 'conservation', null),
    (current_clinic_id(), 'INST-PV', 'Procès-verbaux des instances (CA, direction, CME, comités)', 'instances', 0, 'creation', 'conservation', 'Conservation définitive'),
    (current_clinic_id(), 'QUAL-DOC', 'Procédures et documents qualité (versions remplacées)', 'administratif', 10, 'cloture', 'destruction', null),
    (current_clinic_id(), 'TEC-EQP', 'Dossiers techniques des équipements', 'technique', 5, 'cloture', 'destruction', 'Après la réforme de l''équipement')
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

do $$ declare f text; begin
  foreach f in array array['archive_number(uuid, text)', 'archive_log_add(uuid, text, text)', 'archive_series_for(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['archivist()', 'archive_unit_visible(archive_units)', 'archive_unit_save(uuid, uuid, text, text, uuid, uuid, text, date, date, date, uuid, text)',
      'archive_set_hold(uuid, boolean, text)', 'archive_add_file(uuid, text, text, integer, text, bytea)', 'archive_transfer_propose(uuid[], text)',
      'archive_transfer_decide(uuid, boolean, uuid, text)', 'archive_loan_request(uuid, text, date)', 'archive_loan_step(uuid, text, text)', 'archive_deposit(text, uuid)',
      'archive_verify(uuid)', 'archive_pending_documents()', 'archive_elimination_propose(uuid[], text, text)', 'archive_elimination_execute(uuid, text)', 'archive_seed_series()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  execute 'revoke all on function approval_finalize(text, uuid, boolean, text) from public, anon, authenticated';
end $$;

insert into staff_templates(code, label, category, role, extra_roles, description, sort)
values ('archiviste', 'Archiviste', 'administratif', 'archives', '{}',
        'Service des archives : plan de classement, versements des services, prêts de dossiers, numérisation, archivage électronique, éliminations.', 47)
on conflict (code) do update set label = excluded.label, role = excluded.role, description = excluded.description;

-- ================================================================ démonstration
do $$
declare cl record; adm uuid; loc uuid; ci uuid; s_dos uuid; s_pie uuid; ped uuid; compta uuid; p record; k integer := 0;
begin
  for cl in select id from clinics where is_demo loop
    if exists (select 1 from archive_series where clinic_id = cl.id) then continue; end if;
    select id into adm from profiles where clinic_id = cl.id and role = 'admin' and active order by created_at limit 1;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    perform archive_seed_series();
    insert into archive_locations(clinic_id, code, label, capacity) values
      (cl.id, 'A-1-R01', 'Bâtiment administratif · Salle des archives 1 · Rayon 1', 120),
      (cl.id, 'A-1-R02', 'Bâtiment administratif · Salle des archives 1 · Rayon 2', 120),
      (cl.id, 'A-2-R01', 'Bâtiment administratif · Salle des archives 2 · Rayon 1', 200);
    select id into loc from archive_locations where clinic_id = cl.id and code = 'A-1-R01';
    s_dos := archive_series_for(cl.id, 'MED-DOS'); s_pie := archive_series_for(cl.id, 'FIN-PIE');
    select id into ped from departments where clinic_id = cl.id and name = 'Pédiatrie';
    select id into compta from departments where clinic_id = cl.id and (name ilike '%compta%' or name ilike '%financ%') limit 1;
    for p in select id, first_name, last_name, file_number from patients where clinic_id = cl.id and deceased_at is null order by created_at limit 6 loop
      k := k + 1;
      insert into archive_units(clinic_id, series_id, title, department_id, patient_id, medium, date_from, date_to, closed_on, location_id, box, status, created_by)
      values (cl.id, s_dos, 'Dossier médical papier ' || p.file_number || ' · ' || p.last_name || ' ' || p.first_name, ped, p.id, 'papier',
              date '2001-01-01' + k * 400, date '2003-06-30' + k * 400, date '2003-06-30' + k * 400, loc, 'B-' || lpad(k::text, 3, '0'), 'archive', adm);
    end loop;
    insert into archive_units(clinic_id, series_id, title, department_id, medium, date_from, date_to, closed_on, location_id, box, status, created_by)
    values (cl.id, s_pie, 'Pièces justificatives de dépenses 2012', compta, 'papier', date '2012-01-01', date '2012-12-31', date '2012-12-31',
            (select id from archive_locations where clinic_id = cl.id and code = 'A-2-R01'), 'C-2012-01', 'archive', adm),
           (cl.id, s_pie, 'Pièces justificatives de dépenses 2021', compta, 'papier', date '2021-01-01', date '2021-12-31', date '2021-12-31',
            (select id from archive_locations where clinic_id = cl.id and code = 'A-2-R01'), 'C-2021-01', 'archive', adm);
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'elimination_archives') on conflict do nothing returning id into ci;
    if ci is not null then
      insert into approval_steps(clinic_id, circuit_id, position, label, approver_role) values (cl.id, ci, 1, 'Visa de la direction', 'direction');
    end if;
    perform set_config('request.jwt.claims', '', true);
  end loop;
end $$;

notify pgrst, 'reload schema';
