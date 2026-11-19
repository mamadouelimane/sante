-- Lot 33 : registre des professionnels de santé (inscription à l'Ordre liée aux comptes)
-- et pièces jointes du dossier patient (scans, photos, numérisation des dossiers papier).

-- ---------------------------------------------------------------- registre des professionnels
alter table profiles add column if not exists profession text check (profession in ('medecin', 'chirurgien_dentiste', 'pharmacien', 'sage_femme', 'infirmier', 'technicien_labo', 'technicien_imagerie', 'kinesitherapeute', 'autre'));
alter table profiles add column if not exists specialty text;
alter table profiles add column if not exists order_body text;
alter table profiles add column if not exists order_number text;
alter table profiles add column if not exists license_until date;
alter table profiles add column if not exists order_verified_at timestamptz;
alter table profiles add column if not exists order_verified_by uuid references profiles(id) on delete set null;
create unique index if not exists profiles_order_number on profiles(order_body, order_number) where order_number is not null;

-- un changement de numéro annule la vérification précédente
create or replace function profiles_order_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- (sauf si la même modification confirme explicitement la vérification)
  if tg_op = 'UPDATE' and (new.order_number is distinct from old.order_number or new.order_body is distinct from old.order_body)
     and not (new.order_verified_at is not null and old.order_verified_at is null) then
    new.order_verified_at := null; new.order_verified_by := null;
  end if;
  if new.order_verified_at is not null and (tg_op = 'INSERT' or old.order_verified_at is null) then
    if new.order_number is null then raise exception 'Numéro d''inscription à l''Ordre manquant'; end if;
    new.order_verified_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists profiles_order_check_trg on profiles;
create trigger profiles_order_check_trg before insert or update of order_number, order_body, order_verified_at on profiles for each row execute function profiles_order_check();
revoke execute on function profiles_order_check() from public, anon, authenticated;

-- ---------------------------------------------------------------- pièces jointes
create table if not exists patient_attachments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  category text not null check (category in ('resultat_externe', 'ordonnance_externe', 'imagerie', 'courrier', 'consentement', 'piece_identite', 'carnet', 'dossier_papier', 'photo', 'autre')),
  title text not null check (length(trim(title)) between 2 and 200),
  document_date date,
  file_name text not null,
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size integer not null check (size between 1 and 5242880),
  sha256 text not null,
  content bytea not null,
  uploaded_by uuid references profiles(id) on delete set null default auth.uid(),
  uploaded_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references profiles(id) on delete set null
);
create index if not exists patient_attachments_patient on patient_attachments(patient_id, uploaded_at desc) where deleted_at is null;
alter table patient_attachments enable row level security;
drop policy if exists patient_attachments_select on patient_attachments;
drop policy if exists patient_attachments_insert on patient_attachments;
drop policy if exists patient_attachments_update on patient_attachments;
-- lecture : mêmes règles que le dossier du patient (confidentialité, périmètre de service)
create policy patient_attachments_select on patient_attachments for select using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','labo','imagerie')
  and exists (select 1 from patients p where p.id = patient_id));
create policy patient_attachments_insert on patient_attachments for insert with check (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','labo','imagerie')
  and exists (select 1 from patients p where p.id = patient_id));
-- seule la suppression logique (par l'auteur ou l'administrateur) est permise : le fichier reste tracé
create policy patient_attachments_update on patient_attachments for update using (clinic_id = current_clinic_id() and (uploaded_by = auth.uid() or has_role('admin')))
  with check (clinic_id = current_clinic_id());
grant select, insert, update on patient_attachments to authenticated;
revoke all on patient_attachments from anon;
grant all on patient_attachments to service_role;

create or replace function patient_attachments_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if row(new.content, new.sha256, new.size, new.mime, new.file_name, new.uploaded_by, new.uploaded_at) is distinct from row(old.content, old.sha256, old.size, old.mime, old.file_name, old.uploaded_by, old.uploaded_at) then
    raise exception 'Une pièce jointe ne se modifie pas : ajoutez une nouvelle version';
  end if;
  if new.deleted_at is not null and old.deleted_at is null then new.deleted_by := auth.uid(); end if;
  return new;
end $$;
drop trigger if exists patient_attachments_guard_trg on patient_attachments;
create trigger patient_attachments_guard_trg before update on patient_attachments for each row execute function patient_attachments_guard();
revoke execute on function patient_attachments_guard() from public, anon, authenticated;
-- journal d'audit allégé : trg_audit convertirait tout le fichier en JSON
create or replace function patient_attachments_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log(clinic_id, user_id, action, table_name, row_id)
  values (coalesce(new.clinic_id, old.clinic_id), auth.uid(), lower(tg_op), 'patient_attachments', coalesce(new.id, old.id)::text);
  return null;
end $$;
drop trigger if exists patient_attachments_audit on patient_attachments;
create trigger patient_attachments_audit after insert or update or delete on patient_attachments for each row execute function patient_attachments_audit();
revoke execute on function patient_attachments_audit() from public, anon, authenticated;
