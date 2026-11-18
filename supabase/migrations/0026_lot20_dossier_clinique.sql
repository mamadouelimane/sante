-- Lot 20 : dossier clinique approfondi.
-- Carnet de vaccination (calendrier du PEV), documents médicaux numérotés et vérifiables (certificats, arrêts de travail,
-- courriers), vérification publique par QR code.

-- ---------------------------------------------------------------- vaccinations
create table if not exists vaccinations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  vaccine text not null,                       -- code du calendrier (BCG, PENTA, VPO, PCV, ROTA, VPI, RR, VAA, MENA, HPV, TD, HEPB…)
  dose integer not null default 1 check (dose between 0 and 10),
  given_on date not null default current_date,
  lot_number text,
  site text,                                   -- bras gauche, cuisse droite, oral…
  strategy text not null default 'fixe' check (strategy in ('fixe','avancee','mobile','campagne','rattrapage')),
  given_by uuid references profiles(id) on delete set null,
  given_by_name text,
  given_elsewhere boolean not null default false, -- reporté depuis le carnet papier
  notes text,
  created_at timestamptz not null default now(),
  unique (patient_id, vaccine, dose)
);
create index if not exists vaccinations_clinic_idx on vaccinations(clinic_id, given_on desc);

create or replace function vaccinations_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare p patients;
begin
  select * into p from patients where id = new.patient_id and clinic_id = new.clinic_id;
  if not found then raise exception 'Patient introuvable'; end if;
  if new.given_on > current_date then raise exception 'La date de vaccination ne peut pas être dans le futur'; end if;
  if p.birth_date is not null and new.given_on < p.birth_date then raise exception 'Date de vaccination antérieure à la naissance'; end if;
  if tg_op = 'INSERT' and not new.given_elsewhere then
    new.given_by := coalesce(new.given_by, auth.uid());
    new.given_by_name := coalesce(new.given_by_name, (select full_name from profiles where id = new.given_by));
  end if;
  return new;
end $$;
drop trigger if exists vaccinations_before on vaccinations;
create trigger vaccinations_before before insert or update on vaccinations for each row execute function vaccinations_before();

-- vaccins du nouveau-né saisis à l'accouchement : reportés dans le carnet dès que le dossier de l'enfant existe
create or replace function newborns_vaccinations() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if new.patient_id is null then return null; end if;
  select delivered_at::date into d from deliveries where id = new.delivery_id;
  d := least(coalesce(d, current_date), current_date);
  if new.bcg then insert into vaccinations(clinic_id, patient_id, vaccine, dose, given_on, site, given_by_name) values (new.clinic_id, new.patient_id, 'BCG', 1, d, 'Avant-bras gauche', 'Salle d''accouchement') on conflict do nothing; end if;
  if new.polio0 then insert into vaccinations(clinic_id, patient_id, vaccine, dose, given_on, site, given_by_name) values (new.clinic_id, new.patient_id, 'VPO', 0, d, 'Oral', 'Salle d''accouchement') on conflict do nothing; end if;
  if new.hepb0 then insert into vaccinations(clinic_id, patient_id, vaccine, dose, given_on, site, given_by_name) values (new.clinic_id, new.patient_id, 'HEPB', 0, d, 'Cuisse droite', 'Salle d''accouchement') on conflict do nothing; end if;
  return null;
end $$;
drop trigger if exists newborns_vaccinations on newborns;
create trigger newborns_vaccinations after insert or update of patient_id, bcg, polio0, hepb0 on newborns for each row execute function newborns_vaccinations();

-- ---------------------------------------------------------------- documents médicaux
create table if not exists medical_documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null check (kind in ('certificat_medical','arret_travail','certificat_aptitude','certificat_grossesse','certificat_vaccination','courrier','compte_rendu')),
  title text not null,
  body text not null,
  start_date date,
  end_date date,
  recipient text,
  verification_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  author_id uuid references profiles(id) on delete set null,
  author_name text,
  issued_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index if not exists medical_documents_patient_idx on medical_documents(patient_id, issued_at desc);

create or replace function medical_documents_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from patients where id = new.patient_id and clinic_id = new.clinic_id) then raise exception 'Patient introuvable'; end if;
    if length(trim(new.body)) < 10 then raise exception 'Rédigez le contenu du document'; end if;
    if new.kind = 'arret_travail' and (new.start_date is null or new.end_date is null) then raise exception 'Un arrêt de travail indique ses dates de début et de fin'; end if;
    if new.kind = 'courrier' and length(trim(coalesce(new.recipient, ''))) < 3 then raise exception 'Indiquez le destinataire du courrier'; end if;
    new.number := next_counter(new.clinic_id, 'document');
    new.author_id := coalesce(new.author_id, auth.uid());
    new.author_name := coalesce(new.author_name, (select full_name from profiles where id = new.author_id));
    new.issued_at := now();
    new.cancelled_at := null;
  else
    -- un document délivré ne se modifie pas : il ne peut qu'être annulé, avec un motif
    -- (le patient peut changer lors d'une fusion de dossiers en double)
    if row(new.kind, new.title, new.body, new.start_date, new.end_date, new.recipient, new.verification_code, new.author_id, new.issued_at, new.number)
       is distinct from row(old.kind, old.title, old.body, old.start_date, old.end_date, old.recipient, old.verification_code, old.author_id, old.issued_at, old.number) then
      raise exception 'Un document délivré ne se modifie pas : annulez-le et rédigez-en un nouveau';
    end if;
    if old.cancelled_at is not null and new.cancelled_at is distinct from old.cancelled_at then raise exception 'Document déjà annulé'; end if;
    if new.cancelled_at is not null and length(trim(coalesce(new.cancel_reason, ''))) < 4 then raise exception 'Indiquez le motif de l''annulation'; end if;
  end if;
  return new;
end $$;
drop trigger if exists medical_documents_before on medical_documents;
create trigger medical_documents_before before insert or update on medical_documents for each row execute function medical_documents_before();

-- vérification publique (QR code imprimé) : ce qui est nécessaire pour authentifier le document, sans donnée médicale
create or replace function verify_document(p_code text) returns table(kind text, title text, number integer, issued_at timestamptz, clinic text,
  author text, patient_initials text, start_date date, end_date date, valid boolean, cancelled_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.kind, d.title, d.number, d.issued_at, c.name, d.author_name,
         upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.', d.start_date, d.end_date, d.cancelled_at is null, d.cancelled_at
  from medical_documents d join clinics c on c.id = d.clinic_id join patients p on p.id = d.patient_id
  where d.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;

-- ---------------------------------------------------------------- droits
alter table vaccinations enable row level security;
alter table medical_documents enable row level security;
drop policy if exists vaccinations_select on vaccinations;
drop policy if exists vaccinations_write on vaccinations;
create policy vaccinations_select on vaccinations for select using (clinic_id = current_clinic_id() and has_role('admin','direction','medecin','infirmier','accueil'));
create policy vaccinations_write on vaccinations for all using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier'));
drop policy if exists medical_documents_select on medical_documents;
drop policy if exists medical_documents_insert on medical_documents;
drop policy if exists medical_documents_update on medical_documents;
create policy medical_documents_select on medical_documents for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy medical_documents_insert on medical_documents for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin'));
create policy medical_documents_update on medical_documents for update using (clinic_id = current_clinic_id() and has_role('admin','medecin'))
  with check (clinic_id = current_clinic_id() and has_role('admin','medecin'));
grant select, insert, update, delete on vaccinations to authenticated;
grant select, insert, update on medical_documents to authenticated;
revoke all on vaccinations, medical_documents from anon;
grant all on vaccinations, medical_documents to service_role;

revoke execute on function vaccinations_before(), newborns_vaccinations(), medical_documents_before() from public, anon, authenticated;
revoke execute on function verify_document(text) from public;
grant execute on function verify_document(text) to anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['vaccinations','medical_documents'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;
