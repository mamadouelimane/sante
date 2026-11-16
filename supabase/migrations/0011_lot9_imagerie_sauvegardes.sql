-- Gravity Santé — lot 9 : imagerie médicale et journal des sauvegardes.
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'imagerie';

-- ================================================================ catalogue d'imagerie
create table if not exists imaging_exams (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  modality text not null check (modality in ('radiographie','echographie','scanner','irm','mammographie','autre')),
  body_part text,
  price integer not null default 0 check (price >= 0),
  preparation text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);

create or replace function seed_imaging_catalog(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into imaging_exams(clinic_id, name, modality, body_part, price, preparation) values
  (p_clinic, 'Radiographie du thorax (face)', 'radiographie', 'Thorax', 10000, null),
  (p_clinic, 'Radiographie du thorax (face + profil)', 'radiographie', 'Thorax', 15000, null),
  (p_clinic, 'Abdomen sans préparation (ASP)', 'radiographie', 'Abdomen', 10000, null),
  (p_clinic, 'Radiographie du bassin', 'radiographie', 'Bassin', 12000, null),
  (p_clinic, 'Radiographie du rachis lombaire', 'radiographie', 'Rachis', 15000, null),
  (p_clinic, 'Radiographie du rachis cervical', 'radiographie', 'Rachis', 15000, null),
  (p_clinic, 'Radiographie d''un membre (2 incidences)', 'radiographie', 'Membre', 10000, null),
  (p_clinic, 'Radiographie des sinus', 'radiographie', 'Crâne', 10000, null),
  (p_clinic, 'Échographie abdominale', 'echographie', 'Abdomen', 15000, 'À jeun depuis 6 heures'),
  (p_clinic, 'Échographie pelvienne', 'echographie', 'Pelvis', 15000, 'Vessie pleine : boire 1 litre d''eau une heure avant'),
  (p_clinic, 'Échographie abdomino-pelvienne', 'echographie', 'Abdomen', 20000, 'À jeun, vessie pleine'),
  (p_clinic, 'Échographie obstétricale', 'echographie', 'Pelvis', 15000, null),
  (p_clinic, 'Échographie thyroïdienne', 'echographie', 'Cou', 15000, null),
  (p_clinic, 'Échographie mammaire', 'echographie', 'Sein', 20000, null),
  (p_clinic, 'Échographie prostatique (sus-pubienne)', 'echographie', 'Pelvis', 15000, 'Vessie pleine'),
  (p_clinic, 'Doppler veineux des membres inférieurs', 'echographie', 'Membre', 30000, null),
  (p_clinic, 'Scanner cérébral sans injection', 'scanner', 'Crâne', 60000, null),
  (p_clinic, 'Scanner thoracique', 'scanner', 'Thorax', 75000, null),
  (p_clinic, 'Scanner abdomino-pelvien avec injection', 'scanner', 'Abdomen', 90000, 'À jeun depuis 4 heures ; créatininémie récente'),
  (p_clinic, 'IRM cérébrale', 'irm', 'Crâne', 150000, 'Retirer tout objet métallique ; signaler pacemaker ou implant'),
  (p_clinic, 'IRM du rachis lombaire', 'irm', 'Rachis', 150000, 'Retirer tout objet métallique ; signaler pacemaker ou implant'),
  (p_clinic, 'Mammographie bilatérale', 'mammographie', 'Sein', 25000, 'Pas de déodorant ni de crème le jour de l''examen')
  on conflict (clinic_id, name) do nothing;
end $$;

-- ================================================================ demandes et comptes rendus
create table if not exists imaging_orders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  exam_id uuid references imaging_exams(id) on delete set null,
  exam_name text not null,
  modality text not null,
  ionizing boolean not null default false,
  price integer not null default 0,
  urgency text not null default 'normale' check (urgency in ('normale','urgente')),
  clinical_info text not null check (length(trim(clinical_info)) >= 10),   -- justification de la demande
  question text,
  pregnancy text not null default 'na' check (pregnancy in ('na','non','oui','inconnue')),
  status text not null default 'demandee' check (status in ('demandee','planifiee','realisee','validee','annulee')),
  scheduled_at timestamptz,
  performed_at timestamptz,
  performed_by uuid references profiles(id) on delete set null,
  technique text,
  dose text,                 -- PDL (mGy·cm) ou PDS (Gy·cm²) pour les examens irradiants
  pacs_url text,             -- lien vers les images (PACS / visionneuse DICOM)
  findings text,
  conclusion text,
  critical boolean not null default false,
  validated_by uuid references profiles(id) on delete set null,
  validated_at timestamptz,
  addendum text,
  cancel_reason text,
  requested_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists imaging_orders_clinic_idx on imaging_orders(clinic_id, status, created_at desc);
create index if not exists imaging_orders_patient_idx on imaging_orders(patient_id);
create index if not exists imaging_orders_visit_idx on imaging_orders(visit_id);

alter table invoices add column if not exists imaging_order_id uuid references imaging_orders(id) on delete set null;

create or replace function imaging_orders_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare p patients; age integer;
begin
  if tg_op = 'INSERT' then
    new.number := 'IMG' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'imagerie')::text, 5, '0');
    new.ionizing := new.modality in ('radiographie','scanner','mammographie');
    select * into p from patients where id = new.patient_id;
    age := extract(year from age(coalesce(p.birth_date, current_date)))::integer;
    -- radioprotection : la question de la grossesse est obligatoire chez la femme en âge de procréer
    if new.ionizing and p.sex = 'F' and p.birth_date is not null and age between 12 and 50 and new.pregnancy = 'na' then
      raise exception 'Examen irradiant chez une femme de 12 à 50 ans : indiquez si une grossesse est possible';
    end if;
    if new.ionizing and new.pregnancy = 'oui' and new.urgency <> 'urgente' then
      raise exception 'Examen irradiant chez une femme enceinte : réservé à l''urgence justifiée (préférez une échographie ou une IRM)';
    end if;
    return new;
  end if;

  if old.status = 'validee' then
    -- compte rendu signé : seuls l'addendum et le lien vers les images peuvent évoluer
    if new.findings is distinct from old.findings or new.conclusion is distinct from old.conclusion
       or new.critical is distinct from old.critical or new.status <> 'validee' then
      raise exception 'Compte rendu validé : il ne peut plus être modifié, ajoutez un addendum';
    end if;
    return new;
  end if;
  if old.status = 'annulee' and new.status <> 'annulee' then raise exception 'Demande annulée'; end if;
  if new.status = 'annulee' and old.status <> 'annulee' and coalesce(trim(new.cancel_reason), '') = '' then
    raise exception 'Motif d''annulation obligatoire';
  end if;
  if new.status = 'planifiee' and new.scheduled_at is null then raise exception 'Date de rendez-vous obligatoire'; end if;
  if new.status in ('realisee','validee') and old.status in ('demandee','planifiee') then
    new.performed_at := coalesce(new.performed_at, now());
    new.performed_by := coalesce(new.performed_by, auth.uid());
    if new.ionizing and coalesce(trim(new.dose), '') = '' then
      raise exception 'Examen irradiant : la dose délivrée est obligatoire (radioprotection)';
    end if;
  end if;
  if new.status = 'validee' and old.status <> 'validee' then
    if not has_role('admin','medecin') then raise exception 'Validation réservée au médecin radiologue'; end if;
    if coalesce(trim(new.conclusion), '') = '' then raise exception 'Conclusion obligatoire pour valider le compte rendu'; end if;
    new.validated_by := auth.uid();
    new.validated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists imaging_orders_before on imaging_orders;
create trigger imaging_orders_before before insert or update on imaging_orders for each row execute function imaging_orders_before();

-- résultat critique : alerte immédiate au prescripteur
create or replace function imaging_orders_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if new.status = 'validee' and old.status <> 'validee' and new.critical then
    for u in select id from profiles where clinic_id = new.clinic_id and active
             and (id = new.requested_by or (new.requested_by is null and role = 'medecin')) loop
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (new.clinic_id, u, 'critical', 'Imagerie : résultat critique', new.exam_name || ' — ' || left(new.conclusion, 200),
              '/imagerie/' || new.id, new.patient_id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists imaging_orders_after on imaging_orders;
create trigger imaging_orders_after after update on imaging_orders for each row execute function imaging_orders_after();

-- facturation : la caisse voit l'examen et son prix, jamais le compte rendu
create or replace function imaging_billing(p_order uuid)
returns table(exam_id uuid, exam_name text, price integer, patient_id uuid)
language sql stable security definer set search_path = public as $$
  select exam_id, exam_name, price, patient_id from imaging_orders
  where id = p_order and clinic_id = current_clinic_id() and has_role('admin','accueil','caisse')
$$;

-- examens d'imagerie du patient pas encore facturés (pour l'accueil et la caisse)
create or replace function imaging_unbilled(p_patient uuid)
returns table(id uuid, number text, exam_name text, price integer, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.exam_name, o.price, o.created_at from imaging_orders o
  where o.patient_id = p_patient and o.clinic_id = current_clinic_id() and o.status <> 'annulee'
    and has_role('admin','accueil','caisse')
    and not exists (select 1 from invoices i where i.imaging_order_id = o.id and i.status <> 'annulee')
  order by o.created_at
$$;

-- ================================================================ journal des sauvegardes
create table if not exists backup_runs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('sauvegarde','test_restauration')),
  ok boolean not null default true,
  total_rows integer not null default 0,
  manifest jsonb not null default '{}',
  sha256 text,
  size_bytes bigint,
  backup_created_at timestamptz,         -- pour un test : date de la sauvegarde testée
  note text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- lecture intégrale d'une table de la clinique pour la sauvegarde (y compris les dossiers protégés)
create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs','access_log','audit_log'];
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if not p_table = any(allowed) then raise exception 'Table non sauvegardable : %', p_table; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
      into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  end if;
  return r;
end $$;

create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  return v_clinic;
end $$;

-- catalogue pour les cliniques déjà créées
do $$ declare c uuid; begin
  for c in select id from clinics loop perform seed_imaging_catalog(c); end loop;
end $$;

-- ================================================================ droits
select apply_tenant_policies('imaging_exams', array['admin']::staff_role[]);
select apply_tenant_policies('imaging_orders', array['admin','medecin','infirmier','imagerie']::staff_role[]);
drop policy if exists imaging_orders_select on imaging_orders;
create policy imaging_orders_select on imaging_orders for select
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','imagerie','direction'));
select apply_tenant_policies('backup_runs', array['admin']::staff_role[]);
drop policy if exists backup_runs_select on backup_runs;
create policy backup_runs_select on backup_runs for select using (clinic_id = current_clinic_id() and has_role('admin','direction'));

do $$ declare t text; begin
  foreach t in array array['imaging_exams','imaging_orders','backup_runs'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  execute 'drop trigger if exists imaging_orders_touch on imaging_orders';
  execute 'create trigger imaging_orders_touch before update on imaging_orders for each row execute function trg_touch()';
end $$;

grant select, insert, update, delete on imaging_exams, imaging_orders, backup_runs to authenticated;
revoke execute on function seed_imaging_catalog(uuid) from public, anon, authenticated;
grant execute on function imaging_billing(uuid), imaging_unbilled(uuid), backup_table(text, integer, integer) to authenticated;
