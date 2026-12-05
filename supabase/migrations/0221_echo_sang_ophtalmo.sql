-- Approfondissement : échographie obstétricale, banque de sang (qualification biologique, chaîne du froid, rappel des receveurs),
-- ophtalmologie (glaucome, cataracte, dépistage de la rétinopathie diabétique).
-- Les calculs reprennent des formules publiées (Robinson pour la longueur cranio-caudale, Hadlock pour le poids et le terme) :
-- ce sont des estimations indicatives, la conduite à tenir reste celle du praticien. Aucun seuil réglementaire n'est imposé.

-- ================================================================ ÉCHOGRAPHIE OBSTÉTRICALE
create table if not exists obstetric_scans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  scanned_at timestamptz not null default now(),
  kind text not null check (kind in ('datation', 'morphologie', 'croissance', 'urgence')),
  fetuses int not null default 1 check (fetuses between 1 and 4),
  cardiac_activity boolean,
  fhr int check (fhr is null or fhr between 40 and 250),
  crl_mm numeric check (crl_mm is null or crl_mm between 2 and 90),
  bpd_mm numeric check (bpd_mm is null or bpd_mm between 10 and 110),
  hc_mm numeric check (hc_mm is null or hc_mm between 50 and 400),
  ac_mm numeric check (ac_mm is null or ac_mm between 40 and 450),
  fl_mm numeric check (fl_mm is null or fl_mm between 5 and 90),
  presentation text check (presentation is null or presentation in ('cephalique', 'siege', 'transverse', 'variable')),
  placenta text check (placenta is null or placenta in ('anterieur', 'posterieur', 'fundique', 'lateral', 'bas_insere', 'praevia_recouvrant')),
  amniotic text check (amniotic is null or amniotic in ('normal', 'oligoamnios', 'anamnios', 'hydramnios')),
  cervix_mm numeric check (cervix_mm is null or cervix_mm between 0 and 70),
  anomalies text,
  conclusion text,
  ga_days_lmp int,          -- terme d'après la grossesse (DPA) le jour de l'examen
  ga_days_scan int,         -- terme estimé par la biométrie
  efw_g int,                -- poids fœtal estimé (Hadlock)
  flags text[] not null default '{}',
  edd_applied boolean not null default false,
  performed_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists obstetric_scans_preg on obstetric_scans (pregnancy_id, scanned_at);

create or replace function obstetric_scans_before() returns trigger language plpgsql security definer set search_path = public as $$
declare pg pregnancies; ga numeric; gs numeric; f text[] := '{}';
begin
  select * into pg from pregnancies where id = new.pregnancy_id;
  if pg.id is null or pg.clinic_id <> new.clinic_id then raise exception 'Grossesse introuvable'; end if;
  new.patient_id := pg.patient_id;
  if new.kind = 'datation' and new.crl_mm is null then raise exception 'Échographie de datation : mesurez la longueur cranio-caudale (LCC)'; end if;
  if new.kind in ('morphologie', 'croissance') and (new.hc_mm is null or new.ac_mm is null or new.fl_mm is null) then
    raise exception 'Biométrie incomplète : périmètre crânien, périmètre abdominal et longueur fémorale sont nécessaires'; end if;
  -- terme d'après la DPA (280 jours) ou la date des dernières règles
  if pg.edd is not null then new.ga_days_lmp := 280 - (pg.edd - new.scanned_at::date);
  elsif pg.lmp is not null then new.ga_days_lmp := new.scanned_at::date - pg.lmp; end if;
  -- terme échographique : LCC (Robinson) au 1er trimestre, sinon biométrie composite (Hadlock, en cm)
  if new.crl_mm is not null then gs := 8.052 * sqrt(new.crl_mm) + 23.73;
  elsif new.hc_mm is not null and new.ac_mm is not null and new.fl_mm is not null and new.bpd_mm is not null then
    gs := 7 * (10.85 + 0.060 * (new.hc_mm / 10) * (new.fl_mm / 10) + 0.6700 * (new.bpd_mm / 10) + 0.1680 * (new.ac_mm / 10));
  end if;
  new.ga_days_scan := round(gs);
  if new.hc_mm is not null and new.ac_mm is not null and new.fl_mm is not null then
    new.efw_g := round(power(10, 1.326 - 0.00326 * (new.ac_mm / 10) * (new.fl_mm / 10) + 0.0107 * (new.hc_mm / 10) + 0.0438 * (new.ac_mm / 10) + 0.158 * (new.fl_mm / 10)));
  end if;
  ga := coalesce(new.ga_days_lmp, new.ga_days_scan);
  -- points d'attention
  if new.cardiac_activity = false then f := f || text 'activite_cardiaque_absente'; end if;
  if new.fhr is not null and (new.fhr < 110 or new.fhr > 160) and coalesce(ga, 0) >= 140 then f := f || text 'rythme_cardiaque'; end if;
  if new.amniotic in ('oligoamnios', 'anamnios') then f := f || text 'oligoamnios'; end if;
  if new.amniotic = 'hydramnios' then f := f || text 'hydramnios'; end if;
  if new.placenta in ('bas_insere', 'praevia_recouvrant') and coalesce(ga, 0) >= 196 then f := f || text 'placenta_bas'; end if;
  if new.presentation in ('siege', 'transverse') and coalesce(ga, 0) >= 252 then f := f || text 'presentation'; end if;
  if new.cervix_mm is not null and new.cervix_mm < 25 and coalesce(ga, 999) < 238 then f := f || text 'col_court'; end if;
  if new.fetuses > 1 then f := f || text 'grossesse_multiple'; end if;
  if new.ga_days_lmp is not null and new.ga_days_scan is not null then
    if new.kind = 'datation' and abs(new.ga_days_scan - new.ga_days_lmp) > 5 then f := f || text 'terme_a_corriger';
    elsif new.kind <> 'datation' and new.ga_days_scan < new.ga_days_lmp - 14 then f := f || text 'biometrie_petite';
    elsif new.kind <> 'datation' and new.ga_days_scan > new.ga_days_lmp + 14 then f := f || text 'biometrie_grande'; end if;
  end if;
  if coalesce(trim(new.anomalies), '') <> '' then f := f || text 'anomalie'; end if;
  new.flags := f;
  return new;
end $$;
drop trigger if exists obstetric_scans_before on obstetric_scans;
create trigger obstetric_scans_before before insert or update of crl_mm, bpd_mm, hc_mm, ac_mm, fl_mm, fhr, cardiac_activity, amniotic, placenta, presentation, cervix_mm, anomalies, fetuses, kind
  on obstetric_scans for each row execute function obstetric_scans_before();

create or replace function obstetric_scans_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.flags && array['activite_cardiaque_absente', 'oligoamnios', 'placenta_bas', 'col_court', 'rythme_cardiaque', 'anomalie']::text[] then
    perform notify_staff(new.clinic_id, array['medecin']::staff_role[], 'warn', 'Échographie obstétricale à revoir',
      'Points d''attention relevés à l''échographie : avis médical.', '/maternite/' || new.pregnancy_id || '/echographies', new.patient_id, null);
  end if;
  return new;
end $$;
drop trigger if exists obstetric_scans_after on obstetric_scans;
create trigger obstetric_scans_after after insert on obstetric_scans for each row execute function obstetric_scans_after();

-- datation : retenir le terme échographique (DPA recalculée), décision tracée sur l'examen
create or replace function apply_scan_edd(p_scan uuid) returns date language plpgsql security definer set search_path = public as $$
declare s obstetric_scans; d date;
begin
  if not has_role('admin', 'medecin') then raise exception 'Décision médicale'; end if;
  select * into s from obstetric_scans where id = p_scan and clinic_id = (select current_clinic_id());
  if s.id is null or s.kind <> 'datation' or s.ga_days_scan is null then raise exception 'Seule une échographie de datation permet de corriger le terme'; end if;
  d := s.scanned_at::date + (280 - s.ga_days_scan);
  update pregnancies set edd = d, updated_at = now() where id = s.pregnancy_id;
  update obstetric_scans set edd_applied = true where id = s.id;
  return d;
end $$;
revoke execute on function apply_scan_edd(uuid) from public, anon;
grant execute on function apply_scan_edd(uuid) to authenticated;

-- ================================================================ BANQUE DE SANG
-- qualification biologique : une poche issue d'un don local reste en quarantaine jusqu'aux résultats
create table if not exists blood_unit_qualifications (
  unit_id uuid primary key references blood_units(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  donation_id uuid references blood_donations(id) on delete set null,
  status text not null default 'en_attente' check (status in ('en_attente', 'qualifiee', 'non_conforme')),
  hiv text check (hiv is null or hiv in ('negatif', 'positif', 'indetermine')),
  hbs text check (hbs is null or hbs in ('negatif', 'positif', 'indetermine')),
  hcv text check (hcv is null or hcv in ('negatif', 'positif', 'indetermine')),
  syphilis text check (syphilis is null or syphilis in ('negatif', 'positif', 'indetermine')),
  abo_confirmed boolean,
  tested_by uuid references profiles(id) on delete set null,
  tested_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function blood_donations_quarantine() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.outcome = 'prelevee' and new.unit_id is not null then
    insert into blood_unit_qualifications(unit_id, clinic_id, donation_id) values (new.unit_id, new.clinic_id, new.id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists blood_donations_quarantine on blood_donations;
create trigger blood_donations_quarantine after insert on blood_donations for each row execute function blood_donations_quarantine();

-- aucune poche en quarantaine ne peut être réservée, délivrée ou transfusée
create or replace function blood_units_quarantine_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare q text;
begin
  if new.status in ('reserve', 'delivre', 'transfuse') and old.status is distinct from new.status then
    select status into q from blood_unit_qualifications where unit_id = new.id;
    if q is not null and q <> 'qualifiee' then
      raise exception 'Poche % en quarantaine : qualification biologique du don non validée', new.unit_number;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists blood_units_quarantine_guard on blood_units;
create trigger blood_units_quarantine_guard before update of status on blood_units for each row execute function blood_units_quarantine_guard();

create or replace function qualify_blood_unit(p_unit uuid, p_hiv text, p_hbs text, p_hcv text, p_syphilis text, p_abo_ok boolean) returns text
language plpgsql security definer set search_path = public as $$
declare q blood_unit_qualifications; u blood_units; st text; dn uuid;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  select * into q from blood_unit_qualifications where unit_id = p_unit and clinic_id = (select current_clinic_id()) for update;
  if q.unit_id is null then raise exception 'Poche sans qualification à faire'; end if;
  if q.status <> 'en_attente' then raise exception 'Qualification déjà rendue'; end if;
  if p_hiv is null or p_hbs is null or p_hcv is null or p_syphilis is null or p_abo_ok is null then raise exception 'Les quatre dépistages et le contrôle du groupe sont obligatoires'; end if;
  st := case when p_hiv = 'negatif' and p_hbs = 'negatif' and p_hcv = 'negatif' and p_syphilis = 'negatif' and p_abo_ok then 'qualifiee' else 'non_conforme' end;
  update blood_unit_qualifications set status = st, hiv = p_hiv, hbs = p_hbs, hcv = p_hcv, syphilis = p_syphilis, abo_confirmed = p_abo_ok, tested_by = auth.uid(), tested_at = now() where unit_id = p_unit;
  if st = 'non_conforme' then
    select * into u from blood_units where id = p_unit;
    update blood_units set status = 'detruit', status_at = now(), destruction_reason = 'Qualification biologique non conforme' where id = p_unit and status = 'disponible';
    select donor_id into dn from blood_donations where id = q.donation_id;
    -- un marqueur infectieux positif ou indéterminé écarte le donneur jusqu'à l'avis médical ; le motif reste neutre
    if dn is not null and (p_hiv <> 'negatif' or p_hbs <> 'negatif' or p_hcv <> 'negatif' or p_syphilis <> 'negatif') then
      update blood_donors set deferred_until = 'infinity', deferral_reason = 'Ajournement en attente d''un avis médical (résultat confidentiel)' where id = dn;
      perform notify_staff(q.clinic_id, array['admin', 'medecin']::staff_role[], 'critical', 'Banque de sang : donneur à convoquer',
        'Une qualification biologique est non conforme. Convoquer le donneur pour l''annonce par un médecin et vérifier les poches de ses dons antérieurs.', '/banque-de-sang/qualification?vue=non_conformes', null, null);
    end if;
  end if;
  return st;
end $$;
revoke execute on function qualify_blood_unit(uuid, text, text, text, text, boolean) from public, anon;
grant execute on function qualify_blood_unit(uuid, text, text, text, text, boolean) to authenticated;

-- rappel des receveurs : poches des dons antérieurs du même donneur et ce qu'elles sont devenues
create or replace function blood_lookback(p_unit uuid) returns table(unit_number text, product text, donated_on date, unit_status text, patient_id uuid, patient_name text, transfused_at timestamptz)
language sql stable security definer set search_path = public as $$
  select bu.unit_number, bu.product, d.donated_on, bu.status, t.patient_id, p.first_name || ' ' || p.last_name, t.started_at
  from blood_unit_qualifications q
  join blood_donations d0 on d0.id = q.donation_id
  join blood_donations d on d.donor_id = d0.donor_id and d.id <> d0.id and d.outcome = 'prelevee' and d.unit_id is not null
  join blood_units bu on bu.id = d.unit_id
  left join transfusions t on t.unit_id = bu.id and t.started_at is not null
  left join patients p on p.id = t.patient_id
  where q.unit_id = p_unit and q.clinic_id = (select current_clinic_id()) and has_role('admin', 'labo', 'medecin')
  order by d.donated_on desc;
$$;
revoke execute on function blood_lookback(uuid) from public, anon;
grant execute on function blood_lookback(uuid) to authenticated;

-- chaîne du froid : enceintes de stockage et relevés de température
create table if not exists blood_storage_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 2),
  kind text not null check (kind in ('refrigerateur', 'congelateur', 'agitateur', 'glaciere')),
  min_c numeric not null,
  max_c numeric not null,
  location text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (min_c < max_c),
  unique (clinic_id, name)
);
create table if not exists blood_storage_readings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  device_id uuid not null references blood_storage_devices(id) on delete cascade,
  read_at timestamptz not null default now(),
  temp_c numeric not null check (temp_c between -90 and 60),
  out_of_range boolean not null default false,
  action_taken text,
  read_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists blood_storage_readings_dev on blood_storage_readings (device_id, read_at desc);

create or replace function blood_storage_readings_before() returns trigger language plpgsql security definer set search_path = public as $$
declare d blood_storage_devices;
begin
  select * into d from blood_storage_devices where id = new.device_id;
  if d.id is null or d.clinic_id <> new.clinic_id then raise exception 'Enceinte introuvable'; end if;
  new.out_of_range := new.temp_c < d.min_c or new.temp_c > d.max_c;
  if new.out_of_range and coalesce(trim(new.action_taken), '') = '' then
    raise exception 'Température hors plage (% à % °C) : indiquez la mesure prise (poches transférées, technicien prévenu…)', replace(d.min_c::text, '.', ','), replace(d.max_c::text, '.', ',');
  end if;
  if new.out_of_range then
    perform notify_staff(new.clinic_id, array['admin', 'labo']::staff_role[], 'critical', 'Banque de sang : ' || d.name || ' hors plage',
      replace(new.temp_c::text, '.', ',') || ' °C (plage ' || replace(d.min_c::text, '.', ',') || ' à ' || replace(d.max_c::text, '.', ',') || ' °C). Mesure : ' || new.action_taken, '/banque-de-sang/chaine-du-froid', null, null);
  end if;
  return new;
end $$;
drop trigger if exists blood_storage_readings_before on blood_storage_readings;
create trigger blood_storage_readings_before before insert on blood_storage_readings for each row execute function blood_storage_readings_before();

-- ================================================================ OPHTALMOLOGIE
create table if not exists glaucoma_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null default 'angle_ouvert' check (kind in ('angle_ouvert', 'angle_ferme', 'hypertonie', 'secondaire', 'congenital', 'suspect')),
  target_od numeric check (target_od is null or target_od between 5 and 30),
  target_og numeric check (target_og is null or target_og between 5 and 30),
  treatment text,
  follow_months int not null default 6 check (follow_months between 1 and 24),
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (target_od is not null or target_og is not null)
);
create unique index if not exists glaucoma_plans_active on glaucoma_plans (patient_id) where active;

create table if not exists cataract_cases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  eye text not null check (eye in ('od', 'og')),
  preop_va numeric check (preop_va is null or preop_va between 0 and 2),
  iol_power numeric check (iol_power is null or iol_power between -10 and 40),
  technique text check (technique is null or technique in ('phaco', 'msics', 'ecce', 'autre')),
  surgery_on date,
  surgeon_id uuid references profiles(id) on delete set null,
  complications text[] not null default '{}',
  va_presenting numeric check (va_presenting is null or va_presenting between 0 and 2),
  va_best numeric check (va_best is null or va_best between 0 and 2),
  outcome_on date,
  status text not null default 'en_attente' check (status in ('en_attente', 'opere', 'suivi_fait', 'annule')),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (complications <@ array['rupture_capsulaire', 'perte_vitre', 'oedeme_corneen', 'hypertonie', 'endophtalmie', 'luxation_implant', 'decollement_retine', 'autre']::text[]),
  check (status <> 'suivi_fait' or (va_presenting is not null and outcome_on is not null and surgery_on is not null)),
  check (outcome_on is null or surgery_on is null or outcome_on >= surgery_on)
);
create index if not exists cataract_cases_clinic on cataract_cases (clinic_id, surgery_on);

-- droits
do $$ declare t text; begin
  foreach t in array array['obstetric_scans', 'glaucoma_plans', 'cataract_cases'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''imagerie'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''imagerie'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''imagerie''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
  foreach t in array array['blood_unit_qualifications', 'blood_storage_devices', 'blood_storage_readings'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo'',''medecin'',''infirmier'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
-- la qualification ne se modifie que par qualify_blood_unit
revoke insert, update on blood_unit_qualifications from authenticated;

-- ================================================================ démonstration
create or replace function seed_demo_echo_blood_eye(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; r record; dev uuid; i int; doc uuid; lab uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from blood_storage_devices where clinic_id = p_clinic) then return 0; end if;
  select id into doc from profiles where clinic_id = p_clinic and role = 'medecin' and active order by email limit 1;
  select id into lab from profiles where clinic_id = p_clinic and role = 'labo' and active limit 1;
  -- échographies : une datation et une croissance pour quelques grossesses en cours
  for r in select id, coalesce(edd, lmp + 280) edd from pregnancies where clinic_id = p_clinic and status = 'en_cours' and coalesce(edd, lmp + 280) is not null order by created_at limit 6 loop
    if r.edd - 280 + 84 <= current_date then
      insert into obstetric_scans(clinic_id, pregnancy_id, patient_id, scanned_at, kind, cardiac_activity, fhr, crl_mm, placenta, amniotic, conclusion, performed_by)
        select p_clinic, r.id, patient_id, (r.edd - 280 + 84)::timestamptz + interval '10 hours', 'datation', true, 158, 60, 'posterieur', 'normal', 'Grossesse intra-utérine évolutive, monofœtale. Terme concordant.', doc from pregnancies where id = r.id;
      n := n + 1;
    end if;
    if r.edd - 280 + 154 <= current_date then
      insert into obstetric_scans(clinic_id, pregnancy_id, patient_id, scanned_at, kind, cardiac_activity, fhr, bpd_mm, hc_mm, ac_mm, fl_mm, presentation, placenta, amniotic, conclusion, performed_by)
        select p_clinic, r.id, patient_id, (r.edd - 280 + 154)::timestamptz + interval '10 hours', 'morphologie', true, 148, 54, 200, 175, 38, 'variable', 'anterieur', 'normal', 'Morphologie sans anomalie décelée aux coupes réalisées. Biométrie concordante.', doc from pregnancies where id = r.id;
      n := n + 1;
    end if;
  end loop;
  -- chaîne du froid (plages usuelles, modifiables)
  insert into blood_storage_devices(clinic_id, name, kind, min_c, max_c, location) values
    (p_clinic, 'Réfrigérateur CGR n° 1', 'refrigerateur', 2, 6, 'Banque de sang'),
    (p_clinic, 'Congélateur plasma', 'congelateur', -40, -25, 'Banque de sang'),
    (p_clinic, 'Agitateur plaquettes', 'agitateur', 20, 24, 'Banque de sang');
  for dev in select id from blood_storage_devices where clinic_id = p_clinic loop
    for i in 0..13 loop
      insert into blood_storage_readings(clinic_id, device_id, read_at, temp_c, read_by)
        select p_clinic, dev, date_trunc('day', now()) - (i || ' days')::interval + h, (min_c + max_c) / 2 + ((i % 3) - 1) * 0.5, lab
        from blood_storage_devices, (values (interval '8 hours'), (interval '20 hours')) v(h) where id = dev and date_trunc('day', now()) - (i || ' days')::interval + h < now();
    end loop;
  end loop;
  n := n + 3;
  -- qualification : les dons locaux déjà en stock sont qualifiés, le plus récent attend ses résultats
  for r in select d.id, d.unit_id, row_number() over (order by d.donated_on desc) k from blood_donations d where d.clinic_id = p_clinic and d.outcome = 'prelevee' and d.unit_id is not null loop
    insert into blood_unit_qualifications(unit_id, clinic_id, donation_id, status, hiv, hbs, hcv, syphilis, abo_confirmed, tested_by, tested_at)
      values (r.unit_id, p_clinic, r.id, case when r.k = 1 then 'en_attente' else 'qualifiee' end,
              case when r.k > 1 then 'negatif' end, case when r.k > 1 then 'negatif' end, case when r.k > 1 then 'negatif' end, case when r.k > 1 then 'negatif' end,
              case when r.k > 1 then true end, case when r.k > 1 then lab end, case when r.k > 1 then now() - interval '1 day' end)
      on conflict do nothing;
    n := n + 1;
  end loop;
  -- ophtalmologie : glaucomes suivis et cataractes opérées
  for r in select id, row_number() over (order by id) k from patients where clinic_id = p_clinic and deceased_at is null and not confidential and birth_date < current_date - interval '50 years' order by id limit 14 loop
    if r.k <= 4 then
      insert into glaucoma_plans(clinic_id, patient_id, kind, target_od, target_og, treatment, follow_months, created_by)
        values (p_clinic, r.id, 'angle_ouvert', 18, 18, (array['Timolol 0,5 % matin et soir', 'Latanoprost le soir', 'Latanoprost le soir et timolol', 'Trabéculectomie OD'])[r.k], 6, doc);
      insert into specialty_exams(clinic_id, patient_id, specialty, form, data, results, alerts, level, created_by, created_at)
        values (p_clinic, r.id, 'ophtalmologie', 'oph_examen', jsonb_build_object('av_od', 0.8, 'av_og', 0.7, 'pio_od', 16 + r.k * 2, 'pio_og', 17 + r.k, 'retinopathie', 'aucune'), '{}', '{}', 'normal', doc, now() - (r.k * 40 || ' days')::interval);
    else
      insert into cataract_cases(clinic_id, patient_id, eye, preop_va, iol_power, technique, surgery_on, surgeon_id, complications, va_presenting, va_best, outcome_on, status, created_by)
        values (p_clinic, r.id, case when r.k % 2 = 0 then 'od' else 'og' end, 0.05, 21 + (r.k % 3) * 0.5, case when r.k % 3 = 0 then 'phaco' else 'msics' end,
                case when r.k <= 12 then current_date - (r.k * 9)::int end, doc, case when r.k = 7 then array['rupture_capsulaire'] else '{}' end,
                case when r.k <= 11 then (array[0.5, 0.6, 0.8, 0.4, 0.2, 0.7, 0.06])[r.k - 4] end, case when r.k <= 11 then (array[0.8, 0.8, 1.0, 0.6, 0.3, 0.9, 0.1])[r.k - 4] end,
                case when r.k <= 11 then current_date - (r.k * 9)::int + 30 end,
                case when r.k <= 11 then 'suivi_fait' when r.k = 12 then 'opere' else 'en_attente' end, doc);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_echo_blood_eye(uuid) from public, anon, authenticated;
grant execute on function seed_demo_echo_blood_eye(uuid) to service_role;
select seed_demo_echo_blood_eye(id) from clinics where is_demo;
