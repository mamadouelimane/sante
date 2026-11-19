-- Lot 28 : décès — certificat médical de décès (modèle international de l'OMS, causes codées CIM-10),
-- morgue (casiers, levée de corps), statistiques de mortalité, vérification publique pour l'état civil.

alter table patients add column if not exists deceased_at timestamptz;

create table if not exists death_certificates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  admission_id uuid references admissions(id) on delete set null,
  er_visit_id uuid references er_visits(id) on delete set null,
  died_at timestamptz not null,
  place text not null default 'hospitalisation' check (place in ('hospitalisation', 'urgences', 'bloc', 'arrive_decede', 'domicile', 'autre')),
  -- partie I : enchaînement causal (a = cause immédiate ... d = cause initiale), avec intervalle
  cause_a text, cause_a_icd text references icd10(code), interval_a text,
  cause_b text, cause_b_icd text references icd10(code), interval_b text,
  cause_c text, cause_c_icd text references icd10(code), interval_c text,
  cause_d text, cause_d_icd text references icd10(code), interval_d text,
  -- partie II : autres états morbides ayant contribué
  contributing text,
  underlying_icd text references icd10(code),
  manner text not null default 'naturelle' check (manner in ('naturelle', 'accident', 'suicide', 'homicide', 'indeterminee', 'enquete')),
  autopsy text not null default 'non' check (autopsy in ('non', 'demandee', 'realisee')),
  pregnancy text check (pregnancy in ('non', 'enceinte', 'moins_42j', '43j_1an', 'inconnu')),
  medicolegal_obstacle boolean not null default false,
  status text not null default 'brouillon' check (status in ('brouillon', 'certifie')),
  certified_by uuid references profiles(id) on delete set null,
  certifier_name text,
  certified_at timestamptz,
  verification_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists death_certificates_one_per_patient on death_certificates(patient_id);
create index if not exists death_certificates_clinic on death_certificates(clinic_id, died_at desc);

create or replace function death_certificates_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := next_counter(new.clinic_id, 'deces');
    new.status := 'brouillon'; new.certified_by := null; new.certified_at := null;
  end if;
  if new.died_at > now() + interval '5 minutes' then raise exception 'La date du décès ne peut pas être dans le futur'; end if;
  -- cause initiale : la dernière ligne renseignée de la partie I (règle générale de l'OMS)
  new.underlying_icd := coalesce(new.cause_d_icd, new.cause_c_icd, new.cause_b_icd, new.cause_a_icd);
  if tg_op = 'UPDATE' and old.status = 'certifie' then
    if row(new.died_at, new.cause_a, new.cause_a_icd, new.cause_b, new.cause_b_icd, new.cause_c, new.cause_c_icd, new.cause_d, new.cause_d_icd,
           new.contributing, new.manner, new.status, new.certified_by, new.certified_at, new.verification_code, new.number, new.place)
       is distinct from row(old.died_at, old.cause_a, old.cause_a_icd, old.cause_b, old.cause_b_icd, old.cause_c, old.cause_c_icd, old.cause_d, old.cause_d_icd,
           old.contributing, old.manner, old.status, old.certified_by, old.certified_at, old.verification_code, old.number, old.place) then
      raise exception 'Certificat de décès signé : il ne peut plus être modifié';
    end if;
  elsif new.status = 'certifie' and current_setting('app.certifying', true) is distinct from 'on' then
    raise exception 'La certification passe par la procédure de signature';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists death_certificates_before_trg on death_certificates;
create trigger death_certificates_before_trg before insert or update on death_certificates for each row execute function death_certificates_before();
revoke execute on function death_certificates_before() from public, anon, authenticated;

alter table death_certificates enable row level security;
drop policy if exists death_certificates_select on death_certificates;
drop policy if exists death_certificates_insert on death_certificates;
drop policy if exists death_certificates_update on death_certificates;
drop policy if exists death_certificates_delete on death_certificates;
create policy death_certificates_select on death_certificates for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction','accueil'));
create policy death_certificates_insert on death_certificates for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin'));
create policy death_certificates_update on death_certificates for update using (clinic_id = current_clinic_id() and has_role('admin','medecin')) with check (clinic_id = current_clinic_id());
create policy death_certificates_delete on death_certificates for delete using (clinic_id = current_clinic_id() and status = 'brouillon' and has_role('admin','medecin'));
grant select, insert, update, delete on death_certificates to authenticated;
revoke all on death_certificates from anon;
grant all on death_certificates to service_role;
drop trigger if exists death_certificates_audit on death_certificates;
create trigger death_certificates_audit after insert or update or delete on death_certificates for each row execute function trg_audit();

-- Certification par un médecin : cause renseignée et codée ; le décès est reporté sur le dossier, le séjour et le passage aux urgences
create or replace function certify_death(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d death_certificates; v_name text;
begin
  if not has_role('admin', 'medecin') then raise exception 'Certification réservée au médecin'; end if;
  select * into d from death_certificates where id = p_id and clinic_id = current_clinic_id() for update;
  if d.id is null then raise exception 'Certificat introuvable'; end if;
  if d.status = 'certifie' then raise exception 'Certificat déjà signé'; end if;
  if d.cause_a is null or d.cause_a_icd is null then raise exception 'La cause immédiate (ligne a) doit être renseignée et codée en CIM-10'; end if;
  if coalesce(d.cause_d, d.cause_c, d.cause_b) is not null and coalesce(d.cause_d_icd, d.cause_c_icd, d.cause_b_icd) is null then
    raise exception 'Chaque cause de la partie I doit être codée en CIM-10';
  end if;
  select full_name into v_name from profiles where id = auth.uid();
  perform set_config('app.certifying', 'on', true);
  update death_certificates set status = 'certifie', certified_by = auth.uid(), certifier_name = v_name, certified_at = now() where id = p_id;
  perform set_config('app.certifying', 'off', true);
  update patients set deceased_at = d.died_at where id = d.patient_id and deceased_at is null;
  if d.admission_id is not null then
    update admissions set status = 'decede', icd_code = coalesce(icd_code, d.underlying_icd),
      discharge_summary = coalesce(discharge_summary, 'Décès le ' || to_char(d.died_at at time zone 'Africa/Dakar', 'DD/MM/YYYY à HH24:MI') || ' — certificat n° ' || d.number)
    where id = d.admission_id and status = 'en_cours';
  end if;
  if d.er_visit_id is not null then
    update er_visits set status = 'sorti', orientation = 'decede' where id = d.er_visit_id and status <> 'sorti';
  end if;
end $$;
revoke execute on function certify_death(uuid) from public, anon;
grant execute on function certify_death(uuid) to authenticated;

-- Vérification publique (état civil) : authenticité et éléments administratifs, jamais les causes
create or replace function verify_death(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', d.number, 'clinic', c.name, 'died_at', d.died_at, 'certifier', d.certifier_name, 'certified_at', d.certified_at,
    'deceased', upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.', 'birth_year', extract(year from p.birth_date)::int,
    'sex', p.sex, 'status', d.status, 'obstacle', d.medicolegal_obstacle)
  from death_certificates d join clinics c on c.id = d.clinic_id join patients p on p.id = d.patient_id
  where d.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;
revoke execute on function verify_death(text) from public;
grant execute on function verify_death(text) to anon, authenticated;

-- ---------------------------------------------------------------- morgue
create table if not exists mortuary_stays (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  death_id uuid references death_certificates(id) on delete set null,
  patient_id uuid references patients(id) on delete restrict,
  external_name text,
  drawer text not null,
  received_at timestamptz not null default now(),
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  released_at timestamptz,
  released_to text,
  relationship text,
  id_document text,
  destination text,
  released_by uuid references profiles(id) on delete set null,
  notes text,
  check (patient_id is not null or length(trim(coalesce(external_name, ''))) > 2),
  check (released_at is null or (released_at >= received_at and length(trim(coalesce(released_to, ''))) > 2 and length(trim(coalesce(id_document, ''))) > 2))
);
create unique index if not exists mortuary_one_per_drawer on mortuary_stays(clinic_id, drawer) where released_at is null;
create index if not exists mortuary_clinic on mortuary_stays(clinic_id, released_at, received_at desc);
alter table mortuary_stays enable row level security;
drop policy if exists mortuary_select on mortuary_stays;
drop policy if exists mortuary_write on mortuary_stays;
drop policy if exists mortuary_update on mortuary_stays;
create policy mortuary_select on mortuary_stays for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction','accueil','technique'));
create policy mortuary_write on mortuary_stays for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','technique'));
create policy mortuary_update on mortuary_stays for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','technique')) with check (clinic_id = current_clinic_id());
grant select, insert, update on mortuary_stays to authenticated;
revoke all on mortuary_stays from anon;
grant all on mortuary_stays to service_role;
drop trigger if exists mortuary_stays_audit on mortuary_stays;
create trigger mortuary_stays_audit after insert or update or delete on mortuary_stays for each row execute function trg_audit();

-- levée de corps : refusée tant qu'un obstacle médico-légal est signalé
create or replace function mortuary_release_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.released_at is not null and old.released_at is null then
    if exists (select 1 from death_certificates d where d.id = new.death_id and d.medicolegal_obstacle) and coalesce(new.notes, '') !~* 'autorisation|réquisition|procureur' then
      raise exception 'Obstacle médico-légal : la levée de corps exige l''autorisation du procureur (à mentionner dans les observations)';
    end if;
    new.released_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists mortuary_release_check_trg on mortuary_stays;
create trigger mortuary_release_check_trg before update on mortuary_stays for each row execute function mortuary_release_check();
revoke execute on function mortuary_release_check() from public, anon, authenticated;

-- ---------------------------------------------------------------- statistiques de mortalité
create or replace function mortality_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select x.*, p.sex, p.birth_date, extract(year from age(x.died_at, p.birth_date))::int as age_y
             from death_certificates x join patients p on p.id = x.patient_id
             where x.clinic_id = current_clinic_id() and x.status = 'certifie' and x.died_at >= p_from and x.died_at < p_to + 1
               and has_role('admin','medecin','direction'))
  select jsonb_build_object(
    'deces', (select count(*) from d),
    'hospitaliers', (select count(*) from d where place in ('hospitalisation', 'bloc')),
    'sorties', (select count(*) from admissions where clinic_id = current_clinic_id() and discharged_at >= p_from and discharged_at < p_to + 1),
    'avant_48h', (select count(*) from d join admissions a on a.id = d.admission_id where d.died_at < a.admitted_at + interval '48 hours'),
    'maternels', (select count(*) from d where pregnancy in ('enceinte', 'moins_42j')),
    'enfants_moins5', (select count(*) from d where age_y < 5),
    'causes', (select coalesce(jsonb_agg(x order by x.n desc), '[]') from (
        select d.underlying_icd as code, i.label, count(*) n from d left join icd10 i on i.code = d.underlying_icd group by 1, 2 order by 3 desc limit 10) x),
    'par_mode', (select coalesce(jsonb_object_agg(manner, n), '{}') from (select manner, count(*) n from d group by 1) x)
  );
$$;
revoke execute on function mortality_stats(date, date) from public, anon;
grant execute on function mortality_stats(date, date) to authenticated;
