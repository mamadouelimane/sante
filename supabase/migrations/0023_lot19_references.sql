-- Lot 19 : référence et contre-référence entre établissements.
-- Annuaire des établissements partenaires ; fiche de référence imprimable ; quand l'établissement d'accueil utilise
-- aussi Gravity Santé, la référence lui parvient directement et la contre-référence revient à l'établissement d'origine.

-- ---------------------------------------------------------------- annuaire
create table if not exists partner_facilities (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null,
  level text not null default 'hopital_regional' check (level in ('poste','centre','hopital_district','hopital_regional','hopital_national','prive','autre')),
  region text,
  district text,
  phone text,
  email text,
  linked_clinic_id uuid references clinics(id) on delete set null,     -- établissement équipé de Gravity Santé
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, name),
  check (linked_clinic_id is null or linked_clinic_id <> clinic_id)
);

-- établissements de la plateforme proposés à la liaison (nom et ville seulement)
create or replace function platform_facilities(p_query text) returns table(id uuid, name text, address text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.address from clinics c
  where has_role('admin') and c.id <> current_clinic_id() and length(trim(coalesce(p_query, ''))) >= 3
    and c.name ilike '%' || trim(p_query) || '%'
  order by c.name limit 20;
$$;

-- ---------------------------------------------------------------- références
create table if not exists referrals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null default 0,
  direction text not null check (direction in ('sortante','entrante')),
  patient_id uuid references patients(id) on delete set null,           -- dossier local (entrante : après accueil)
  patient_snapshot jsonb not null default '{}'::jsonb,                  -- identité transmise avec la référence
  facility_id uuid references partner_facilities(id) on delete set null, -- destination (sortante) ou provenance (entrante)
  facility_name text not null,
  source_referral_id uuid references referrals(id) on delete set null,  -- entrante reçue par la plateforme
  target_referral_id uuid references referrals(id) on delete set null,  -- sortante : sa copie chez l'établissement d'accueil
  specialty text,
  urgency text not null default 'normale' check (urgency in ('urgente','normale')),
  reason text not null,
  clinical_summary text,
  icd_code text references icd10(code),
  treatments text,
  vitals text,
  transport text not null default 'personnel' check (transport in ('ambulance','personnel','transport_commun','autre')),
  accompanied_by text,
  referred_by_name text,
  referred_by uuid references profiles(id) on delete set null,
  referred_at timestamptz not null default now(),
  share_consent boolean not null default false,
  status text not null default 'envoyee' check (status in ('envoyee','recue','prise_en_charge','terminee','refusee','annulee')),
  received_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  refusal_reason text,
  counter_summary text,          -- contre-référence : diagnostic retenu, traitement, conduite à tenir
  counter_icd_code text references icd10(code),
  counter_by_name text,
  counter_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists referrals_clinic_idx on referrals(clinic_id, direction, referred_at desc);
create index if not exists referrals_patient_idx on referrals(patient_id);

create or replace function referrals_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare p patients; f partner_facilities; v_linked uuid;
begin
  if tg_op = 'INSERT' then
    new.number := next_counter(new.clinic_id, 'reference');
    if new.facility_id is not null then
      select * into f from partner_facilities where id = new.facility_id and clinic_id = new.clinic_id;
      if not found then raise exception 'Établissement partenaire inconnu'; end if;
      new.facility_name := f.name;
      v_linked := f.linked_clinic_id;
    end if;
    if length(trim(coalesce(new.facility_name, ''))) < 3 then raise exception 'Indiquez l''établissement'; end if;
    if length(trim(coalesce(new.reason, ''))) < 4 then raise exception 'Indiquez le motif de la référence'; end if;
    if new.direction = 'sortante' then
      if new.patient_id is null then raise exception 'Patient obligatoire'; end if;
      select * into p from patients where id = new.patient_id and clinic_id = new.clinic_id;
      if not found then raise exception 'Patient introuvable'; end if;
      new.patient_snapshot := jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'sex', p.sex, 'birth_date', p.birth_date,
        'phone', p.phone, 'address', p.address, 'nin', p.nin, 'file_number', p.file_number, 'blood_group', p.blood_group, 'allergies', p.allergies);
      new.referred_by := coalesce(new.referred_by, auth.uid());
      new.referred_by_name := coalesce(new.referred_by_name, (select full_name from profiles where id = new.referred_by));
      if v_linked is not null and not new.share_consent then
        raise exception 'Le consentement du patient est nécessaire pour transmettre son dossier à l''établissement d''accueil';
      end if;
    elsif new.source_referral_id is null then
      -- entrante enregistrée à la main (fiche papier) : le patient est déjà accueilli
      new.status := coalesce(nullif(new.status, 'envoyee'), 'recue');
      new.received_at := coalesce(new.received_at, now());
      new.received_by := coalesce(new.received_by, auth.uid());
      if new.patient_id is not null then
        select * into p from patients where id = new.patient_id and clinic_id = new.clinic_id;
        if not found then raise exception 'Patient introuvable'; end if;
        new.patient_snapshot := jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'sex', p.sex, 'birth_date', p.birth_date, 'nin', p.nin, 'file_number', p.file_number);
      end if;
    end if;
  else
    if new.clinic_id <> old.clinic_id or new.number <> old.number or new.direction <> old.direction then
      raise exception 'Établissement, numéro et sens d''une référence ne changent pas';
    end if;
    if old.status in ('terminee','refusee','annulee') and new.status <> old.status then
      raise exception 'Référence close';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists referrals_before on referrals;
create trigger referrals_before before insert or update on referrals for each row execute function referrals_before();

-- sortante vers un établissement de la plateforme : la référence lui parvient (avec l'accord du patient)
create or replace function referrals_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare f partner_facilities; v_target uuid; v_origin text; u uuid;
begin
  if new.direction <> 'sortante' or new.facility_id is null then return null; end if;
  select * into f from partner_facilities where id = new.facility_id;
  if f.linked_clinic_id is null then return null; end if;
  select name into v_origin from clinics where id = new.clinic_id;
  insert into referrals(clinic_id, direction, patient_snapshot, facility_name, source_referral_id, specialty, urgency, reason, clinical_summary,
                        icd_code, treatments, vitals, transport, accompanied_by, referred_by_name, referred_at, share_consent, status)
  values (f.linked_clinic_id, 'entrante', new.patient_snapshot, v_origin, new.id, new.specialty, new.urgency, new.reason, new.clinical_summary,
          new.icd_code, new.treatments, new.vitals, new.transport, new.accompanied_by, new.referred_by_name, new.referred_at, true, 'envoyee')
  returning id into v_target;
  update referrals set target_referral_id = v_target where id = new.id;
  for u in select id from profiles where clinic_id = f.linked_clinic_id and active and role in ('admin','accueil','medecin') loop
    insert into notifications(clinic_id, user_id, level, title, body, link)
    values (f.linked_clinic_id, u, case when new.urgency = 'urgente' then 'critical' else 'info' end,
            case when new.urgency = 'urgente' then 'Référence urgente reçue' else 'Référence reçue' end,
            (new.patient_snapshot ->> 'first_name') || ' ' || (new.patient_snapshot ->> 'last_name') || ' — adressé(e) par ' || v_origin || ' : ' || new.reason,
            '/references/' || v_target);
  end loop;
  return null;
end $$;
drop trigger if exists referrals_after_insert on referrals;
create trigger referrals_after_insert after insert on referrals for each row execute function referrals_after_insert();

-- l'avancement d'une référence reçue par la plateforme est renvoyé à l'établissement d'origine
create or replace function referrals_sync_back() returns trigger
language plpgsql security definer set search_path = public as $$
declare o referrals; v_name text; u uuid;
begin
  if new.direction <> 'entrante' or new.source_referral_id is null then return null; end if;
  if new.status is not distinct from old.status and new.counter_summary is not distinct from old.counter_summary then return null; end if;
  select * into o from referrals where id = new.source_referral_id;
  if not found then return null; end if;
  select name into v_name from clinics where id = new.clinic_id;
  update referrals set status = new.status, received_at = new.received_at, refusal_reason = new.refusal_reason,
         counter_summary = new.counter_summary, counter_icd_code = new.counter_icd_code, counter_by_name = new.counter_by_name, counter_at = new.counter_at
   where id = o.id;
  if new.status in ('terminee','refusee') and old.status is distinct from new.status then
    for u in select id from profiles where clinic_id = o.clinic_id and active and (id = o.referred_by or role = 'admin') loop
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (o.clinic_id, u, case when new.status = 'refusee' then 'warn' else 'info' end,
              case when new.status = 'refusee' then 'Référence refusée' else 'Contre-référence reçue' end,
              (o.patient_snapshot ->> 'first_name') || ' ' || (o.patient_snapshot ->> 'last_name') || ' — ' || v_name, '/references/' || o.id, o.patient_id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists referrals_sync_back on referrals;
create trigger referrals_sync_back after update on referrals for each row execute function referrals_sync_back();

-- ---------------------------------------------------------------- actions
-- accueil d'une référence reçue : rattachement à un dossier existant ou création du dossier depuis l'identité transmise
create or replace function receive_referral(p_referral uuid, p_patient uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r referrals; v_patient uuid; s jsonb;
begin
  if not has_role('admin','accueil','medecin','infirmier') then raise exception 'Réservé à l''accueil et à l''équipe soignante'; end if;
  select * into r from referrals where id = p_referral and clinic_id = current_clinic_id() and direction = 'entrante' for update;
  if not found then raise exception 'Référence introuvable'; end if;
  if r.status <> 'envoyee' then raise exception 'Référence déjà accueillie'; end if;
  s := r.patient_snapshot;
  if p_patient is not null then
    select id into v_patient from patients where id = p_patient and clinic_id = r.clinic_id;
    if v_patient is null then raise exception 'Dossier introuvable'; end if;
  else
    if nullif(s ->> 'nin', '') is not null then
      select id into v_patient from patients where clinic_id = r.clinic_id and nin = s ->> 'nin' limit 1;
    end if;
    if v_patient is null then
      insert into patients(clinic_id, first_name, last_name, sex, birth_date, phone, address, nin, blood_group, allergies, created_by)
      values (r.clinic_id, s ->> 'first_name', s ->> 'last_name', nullif(s ->> 'sex', ''), nullif(s ->> 'birth_date', '')::date, nullif(s ->> 'phone', ''),
              nullif(s ->> 'address', ''), nullif(s ->> 'nin', ''), nullif(s ->> 'blood_group', ''),
              coalesce(array(select jsonb_array_elements_text(coalesce(s -> 'allergies', '[]'::jsonb))), '{}'), auth.uid())
      returning id into v_patient;
    end if;
  end if;
  update referrals set patient_id = v_patient, status = 'recue', received_at = now(), received_by = auth.uid() where id = r.id;
  return v_patient;
end $$;

create or replace function update_referral(p_referral uuid, p_status text, p_counter text, p_counter_icd text, p_refusal text) returns void
language plpgsql security definer set search_path = public as $$
declare r referrals;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé à l''équipe soignante'; end if;
  select * into r from referrals where id = p_referral and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Référence introuvable'; end if;
  if p_status not in ('prise_en_charge','terminee','refusee','annulee') then raise exception 'Statut inconnu'; end if;
  if p_status = 'annulee' and r.direction <> 'sortante' then raise exception 'Seule une référence envoyée peut être annulée'; end if;
  if p_status = 'annulee' and r.status <> 'envoyee' then raise exception 'La référence est déjà accueillie : elle ne peut plus être annulée'; end if;
  if p_status = 'refusee' and length(trim(coalesce(p_refusal, ''))) < 4 then raise exception 'Indiquez le motif du refus'; end if;
  if p_status = 'terminee' and length(trim(coalesce(p_counter, ''))) < 10 then raise exception 'Rédigez la contre-référence (diagnostic retenu, traitement, suivi)'; end if;
  if p_status = 'terminee' and nullif(p_counter_icd, '') is not null and not exists (select 1 from icd10 where code = p_counter_icd) then
    raise exception 'Code CIM-10 inconnu : %', p_counter_icd;
  end if;
  if r.direction = 'entrante' and r.status = 'envoyee' and p_status in ('prise_en_charge','terminee') then raise exception 'Accueillez d''abord le patient'; end if;
  -- une référence sortante vers un établissement de la plateforme est mise à jour par lui
  if r.direction = 'sortante' and r.target_referral_id is not null and p_status <> 'annulee' then
    raise exception 'L''établissement d''accueil renseigne lui-même la suite de cette référence';
  end if;
  update referrals set status = p_status,
         refusal_reason = case when p_status = 'refusee' then trim(p_refusal) else refusal_reason end,
         counter_summary = case when p_status = 'terminee' then trim(p_counter) else counter_summary end,
         counter_icd_code = case when p_status = 'terminee' then nullif(p_counter_icd, '') else counter_icd_code end,
         counter_by_name = case when p_status = 'terminee' and r.direction = 'entrante' then (select full_name from profiles where id = auth.uid())
                                when p_status = 'terminee' then coalesce(counter_by_name, 'Établissement d''accueil') else counter_by_name end,
         counter_at = case when p_status = 'terminee' then now() else counter_at end,
         received_at = case when r.direction = 'sortante' and p_status in ('prise_en_charge','terminee','refusee') then coalesce(received_at, now()) else received_at end
   where id = r.id;
  -- annulation : la copie chez l'établissement d'accueil est annulée aussi
  if p_status = 'annulee' and r.target_referral_id is not null then
    update referrals set status = 'annulee' where id = r.target_referral_id and status = 'envoyee';
  end if;
end $$;

-- ---------------------------------------------------------------- droits
alter table partner_facilities enable row level security;
alter table referrals enable row level security;
select apply_tenant_policies('partner_facilities', array['admin']::staff_role[]);
drop policy if exists referrals_select on referrals;
drop policy if exists referrals_insert on referrals;
drop policy if exists referrals_update on referrals;
create policy referrals_select on referrals for select using (clinic_id = current_clinic_id() and has_role('admin','direction','medecin','infirmier','accueil'));
create policy referrals_insert on referrals for insert with check (clinic_id = current_clinic_id() and source_referral_id is null
  and ((direction = 'sortante' and has_role('admin','medecin','infirmier')) or (direction = 'entrante' and has_role('admin','accueil','medecin','infirmier'))));
create policy referrals_update on referrals for update using (false);
grant select, insert on referrals to authenticated;
grant select, insert, update, delete on partner_facilities to authenticated;
revoke all on referrals, partner_facilities from anon;
grant all on referrals, partner_facilities to service_role;

revoke execute on function referrals_before(), referrals_after_insert(), referrals_sync_back() from public, anon, authenticated;
revoke execute on function platform_facilities(text), receive_referral(uuid, uuid), update_referral(uuid, text, text, text, text) from public, anon;
grant execute on function platform_facilities(text), receive_referral(uuid, uuid), update_referral(uuid, text, text, text, text) to authenticated;

do $$ declare t text; begin
  foreach t in array array['partner_facilities','referrals'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;
