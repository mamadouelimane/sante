-- Lot 134 : paramétrage des tarifs.
--   - Lettres clés (C, CS, K, B, Z, SF, AMI…) : la valeur de la lettre est fixée par l'établissement ; un acte, une
--     analyse, un examen d'imagerie ou une prestation peut être tarifé « lettre × coefficient » au lieu d'un prix fixe,
--     et son prix suit automatiquement toute révision de la valeur de la lettre. Aucune valeur officielle n'est préremplie.
--   - Consultations : grille par type de consultation (1re visite, contrôle, urgence, téléconsultation, domicile…),
--     par service (spécialité), par niveau du praticien (généraliste, spécialiste, professeur) ou par praticien ;
--     contrôle gratuit dans un délai réglable ; majorations de nuit, de week-end et de jour férié.
--   - Analyses par famille (biochimie, hématologie…) ; frais de prélèvement par demande ; majoration d'urgence des
--     analyses et de l'imagerie.
--   - Les consultations terminées remontent dans « À facturer » au tarif calculé, une fois cette option activée
--     (seules les consultations postérieures à l'activation, pour ne pas refacturer l'historique).

create table if not exists tariff_key_letters (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  letter text not null check (letter ~ '^[A-Z]{1,4}$'),
  label text not null check (length(trim(label)) between 2 and 120),
  value integer not null default 0 check (value >= 0),
  updated_at timestamptz not null default now(),
  primary key (clinic_id, letter)
);
select apply_tenant_policies('tariff_key_letters', array['admin']::staff_role[]);
grant select, insert, update, delete on tariff_key_letters to authenticated;
grant all on tariff_key_letters to service_role;
insert into tariff_key_letters(clinic_id, letter, label) select c.id, v.l, v.t from clinics c cross join (values
  ('C', 'Consultation de médecine générale'), ('CS', 'Consultation de spécialiste'), ('K', 'Actes médicaux et chirurgicaux'),
  ('B', 'Actes de biologie'), ('Z', 'Actes de radiologie et d''imagerie'), ('SF', 'Actes de sage-femme'), ('AMI', 'Actes infirmiers')) v(l, t)
on conflict do nothing;

-- Tarification par lettre clé sur les catalogues existants (le prix reste la référence lue par la facturation).
alter table lab_tests add column if not exists category text not null default 'autre' check (category in
  ('biochimie', 'hematologie', 'immunologie', 'microbiologie', 'parasitologie', 'hormonologie', 'biologie_moleculaire', 'anatomopathologie', 'autre'));
do $$ declare t text; begin
  foreach t in array array['lab_tests', 'imaging_exams', 'billable_acts', 'services'] loop
    execute format('alter table %I add column if not exists key_letter text', t);
    execute format('alter table %I add column if not exists coefficient numeric(8,2) check (coefficient is null or coefficient > 0)', t);
  end loop;
end $$;
update lab_tests set category = case
  when name ~* 'goutte|paludis|tdr|parasit|selles|kaop' then 'parasitologie'
  when name ~* 'ecbu|culture|antibiogramme|bact|crach|hémoculture|hemoculture' then 'microbiologie'
  when name ~* 'nfs|numération|hémoglob|hemoglob|groupe|rhésus|vs |vitesse|tp|tca|plaquett|frottis sanguin|électrophorèse de l''hémo' then 'hematologie'
  when name ~* 'vih|hiv|hépatite|hepatite|ag hbs|serolog|sérolog|widal|crp|aslo|toxo|rubéole|syphil|tpha|vdrl' then 'immunologie'
  when name ~* 'tsh|t3|t4|hcg|bêta|beta|prolact|cortis|fsh|lh|testost|œstra|oestra|insulin' then 'hormonologie'
  when name ~* 'pcr|charge virale|génotyp|genotyp|xpert' then 'biologie_moleculaire'
  when name ~* 'biopsie|cytolog|anapath|frottis cervico' then 'anatomopathologie'
  when name ~* 'glyc|créat|creat|urée|uree|transamin|asat|alat|cholest|triglyc|bilirub|ionogr|calc|albumin|protéin|protein|acide urique|hba1c|ggt|phosphat' then 'biochimie'
  else category end
where category = 'autre';

create or replace function key_letter_price() returns trigger
language plpgsql security definer set search_path = public as $$
declare v integer;
begin
  if new.key_letter is not null and new.coefficient is not null then
    select value into v from tariff_key_letters where clinic_id = new.clinic_id and letter = new.key_letter;
    if v is null then raise exception 'Lettre clé % inconnue', new.key_letter; end if;
    if v > 0 then new.price := round(new.coefficient * v)::integer; end if;
  elsif new.key_letter is not null or new.coefficient is not null then
    raise exception 'Indiquez la lettre clé et le coefficient, ou un prix fixe';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['lab_tests', 'imaging_exams', 'billable_acts', 'services'] loop
    execute format('drop trigger if exists %I on %I', t || '_key_letter', t);
    execute format('create trigger %I before insert or update of key_letter, coefficient, price on %I for each row execute function key_letter_price()', t || '_key_letter', t);
  end loop;
end $$;

-- Révision de la valeur d'une lettre : tous les éléments tarifés avec elle sont recalculés.
create or replace function key_letter_revalue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.value > 0 and new.value is distinct from old.value then
    update lab_tests set price = round(coefficient * new.value)::integer where clinic_id = new.clinic_id and key_letter = new.letter;
    update imaging_exams set price = round(coefficient * new.value)::integer where clinic_id = new.clinic_id and key_letter = new.letter;
    update billable_acts set price = round(coefficient * new.value)::integer where clinic_id = new.clinic_id and key_letter = new.letter;
    update services set price = round(coefficient * new.value)::integer where clinic_id = new.clinic_id and key_letter = new.letter;
    update consultation_tariffs set updated_at = now() where clinic_id = new.clinic_id and key_letter = new.letter;
  end if;
  return null;
end $$;

-- Consultations -------------------------------------------------------------------------------------------------
alter table profiles add column if not exists practitioner_level text check (practitioner_level in ('generaliste', 'specialiste', 'professeur'));
alter table opd_visits add column if not exists visit_type text not null default 'premiere' check (visit_type in
  ('premiere', 'controle', 'urgence', 'teleconsultation', 'domicile', 'pre_anesthesique', 'prenatale', 'certificat'));

create table if not exists consultation_tariffs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  visit_type text not null check (visit_type in ('premiere', 'controle', 'urgence', 'teleconsultation', 'domicile', 'pre_anesthesique', 'prenatale', 'certificat')),
  department_id uuid references departments(id) on delete cascade,
  level text check (level in ('generaliste', 'specialiste', 'professeur')),
  doctor_id uuid references profiles(id) on delete cascade,
  price integer check (price is null or price >= 0),
  key_letter text,
  coefficient numeric(8,2) check (coefficient is null or coefficient > 0),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  check (price is not null or (key_letter is not null and coefficient is not null))
);
create unique index if not exists consultation_tariffs_rule on consultation_tariffs(clinic_id, visit_type,
  coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(level, ''), coalesce(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid));
select apply_tenant_policies('consultation_tariffs', array['admin']::staff_role[]);
grant select, insert, update, delete on consultation_tariffs to authenticated;
grant all on consultation_tariffs to service_role;

drop trigger if exists tariff_key_letters_revalue on tariff_key_letters;
create trigger tariff_key_letters_revalue after update of value on tariff_key_letters for each row execute function key_letter_revalue();

create table if not exists tariff_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  control_free_days integer not null default 0 check (control_free_days between 0 and 90),
  night_from integer not null default 20 check (night_from between 0 and 23),
  night_until integer not null default 7 check (night_until between 0 and 23),
  sampling_fee integer not null default 0 check (sampling_fee >= 0),
  consult_billing_since timestamptz,   -- facturation automatique des consultations terminées depuis cette date (désactivée si vide)
  updated_at timestamptz not null default now()
);
select apply_tenant_policies('tariff_settings', array['admin']::staff_role[]);
grant select, insert, update on tariff_settings to authenticated;
grant all on tariff_settings to service_role;

create table if not exists tariff_surcharges (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  applies_to text not null check (applies_to in ('consultation', 'examen')),
  kind text not null check (kind in ('nuit', 'weekend', 'ferie', 'urgence')),
  percent integer not null default 0 check (percent between 0 and 300),
  amount integer not null default 0 check (amount >= 0),
  primary key (clinic_id, applies_to, kind)
);
select apply_tenant_policies('tariff_surcharges', array['admin']::staff_role[]);
grant select, insert, update, delete on tariff_surcharges to authenticated;
grant all on tariff_surcharges to service_role;

create table if not exists public_holidays (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  day date not null,
  label text not null check (length(trim(label)) between 2 and 80),
  primary key (clinic_id, day)
);
select apply_tenant_policies('public_holidays', array['admin']::staff_role[]);
grant select, insert, update, delete on public_holidays to authenticated;
grant all on public_holidays to service_role;

-- Majoration applicable à une date : la plus forte des majorations réunies (elles ne se cumulent pas).
create or replace function tariff_surcharge(p_clinic uuid, p_applies text, p_at timestamptz, p_urgent boolean, p_base integer)
returns table(kind text, extra integer)
language sql stable security definer set search_path = public as $$
  with s as (select coalesce((select night_from from tariff_settings where clinic_id = p_clinic), 20) nf,
                    coalesce((select night_until from tariff_settings where clinic_id = p_clinic), 7) nu),
  t as (select (p_at at time zone 'Africa/Dakar') as l),
  k as (
    select x.kind from s, t, (values ('nuit'), ('weekend'), ('ferie'), ('urgence')) x(kind)
    where (x.kind = 'nuit' and (case when s.nf > s.nu then extract(hour from t.l) >= s.nf or extract(hour from t.l) < s.nu
                                      else extract(hour from t.l) >= s.nf and extract(hour from t.l) < s.nu end))
       or (x.kind = 'weekend' and extract(isodow from t.l) in (6, 7))
       or (x.kind = 'ferie' and exists (select 1 from public_holidays h where h.clinic_id = p_clinic and h.day = t.l::date))
       or (x.kind = 'urgence' and p_urgent))
  select r.kind, (round(p_base * r.percent / 100.0) + r.amount)::integer
  from tariff_surcharges r join k on k.kind = r.kind
  where r.clinic_id = p_clinic and r.applies_to = p_applies and (r.percent > 0 or r.amount > 0)
  order by 2 desc limit 1
$$;

create or replace function visit_type_label(t text) returns text language sql immutable as $$
  select case t when 'premiere' then 'Consultation' when 'controle' then 'Consultation de contrôle' when 'urgence' then 'Consultation d''urgence'
    when 'teleconsultation' then 'Téléconsultation' when 'domicile' then 'Visite à domicile' when 'pre_anesthesique' then 'Consultation pré-anesthésique'
    when 'prenatale' then 'Consultation prénatale' when 'certificat' then 'Visite et certificat médical' else 'Consultation' end
$$;

-- Tarif d'une consultation : règle la plus précise (praticien > service > niveau), à défaut le tarif propre du
-- praticien ; contrôle gratuit dans le délai réglé ; majoration de nuit, week-end ou jour férié.
create or replace function consultation_quote(p_clinic uuid, p_department uuid, p_doctor uuid, p_type text, p_at timestamptz,
                                              p_patient uuid default null, p_visit uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d profiles%rowtype; r consultation_tariffs%rowtype; base integer; src text; s record; free integer; lv integer;
begin
  select * into d from profiles where id = p_doctor;
  select * into r from consultation_tariffs t
   where t.clinic_id = p_clinic and t.active and t.visit_type = p_type
     and (t.doctor_id is null or t.doctor_id = p_doctor)
     and (t.department_id is null or t.department_id = p_department)
     and (t.level is null or t.level = d.practitioner_level)
   order by (t.doctor_id is not null) desc, (t.department_id is not null) desc, (t.level is not null) desc limit 1;
  if found then
    if r.price is not null then base := r.price;
    else select value into lv from tariff_key_letters where clinic_id = p_clinic and letter = r.key_letter; base := round(r.coefficient * coalesce(lv, 0))::integer; end if;
    src := 'grille';
  elsif coalesce(d.consultation_fee, 0) > 0 then base := d.consultation_fee; src := 'praticien';
  else base := 0; src := 'aucun'; end if;
  free := coalesce((select control_free_days from tariff_settings where clinic_id = p_clinic), 0);
  if p_type = 'controle' and free > 0 and p_patient is not null and exists (
       select 1 from opd_visits v where v.patient_id = p_patient and v.id is distinct from p_visit and v.status = 'terminee' and v.visit_type <> 'controle'
         and v.department_id is not distinct from p_department and v.visit_date between (p_at at time zone 'Africa/Dakar')::date - free and (p_at at time zone 'Africa/Dakar')::date - 1) then
    return jsonb_build_object('base', base, 'total', 0, 'source', src, 'free_control', true, 'label', visit_type_label(p_type) || ' (gratuite, dans les ' || free || ' jours)');
  end if;
  select * into s from tariff_surcharge(p_clinic, 'consultation', p_at, false, base);
  return jsonb_build_object('base', base, 'total', base + coalesce(s.extra, 0), 'source', src, 'free_control', false,
    'surcharge', s.kind, 'surcharge_amount', coalesce(s.extra, 0),
    'label', visit_type_label(p_type) || coalesce(' — ' || d.full_name, '') || case s.kind when 'nuit' then ' (nuit)' when 'weekend' then ' (week-end)' when 'ferie' then ' (jour férié)' else '' end);
end $$;

-- Éléments à facturer : consultations terminées, frais de prélèvement et majorations d'urgence en plus de l'existant.
create or replace function unbilled_items(p_patient uuid, p_admission uuid)
returns table(kind text, ref_id uuid, label text, quantity int, unit_price int, done_at timestamptz, source text)
language sql stable security definer set search_path = public as $$
  with billed as (
    select ii.ref_id from invoice_items ii join invoices i on i.id = ii.invoice_id
     where i.patient_id = p_patient and i.status <> 'annulee' and ii.ref_id is not null
  ), stay as (
    select admitted_at, coalesce(discharged_at, now()) as until from admissions where id = p_admission and patient_id = p_patient
  ), stays as (
    select admitted_at, coalesce(discharged_at, now()) as until from admissions where patient_id = p_patient
  ), labs as (
    select lo.* from lab_orders lo
     where lo.patient_id = p_patient and lo.status <> 'annulee'
       and not exists (select 1 from invoices i where i.lab_order_id = lo.id and i.status <> 'annulee')
       and case when p_admission is null then not exists (select 1 from stays s where lo.created_at between s.admitted_at and s.until)
                else exists (select 1 from stay s where lo.created_at between s.admitted_at and s.until) end
  )
  select * from (
    select 'examen'::text, li.id, 'Analyse — ' || li.test_name || case when lo.urgency = 'urgent' and u.extra > 0 then ' (urgence)' else '' end, 1,
           (li.price + coalesce(u.extra, 0))::int, lo.created_at, 'labo'::text
      from lab_order_items li join labs lo on lo.id = li.order_id
      left join lateral tariff_surcharge(lo.clinic_id, 'examen', lo.created_at, lo.urgency = 'urgent', li.price::int) u on u.kind = 'urgence'
     where not exists (select 1 from billed b where b.ref_id = li.id)
    union all
    select 'service', lo.id, 'Frais de prélèvement', 1, t.sampling_fee, lo.created_at, 'labo'
      from labs lo join tariff_settings t on t.clinic_id = lo.clinic_id and t.sampling_fee > 0
     where not exists (select 1 from billed b where b.ref_id = lo.id)
       and exists (select 1 from lab_order_items li where li.order_id = lo.id and not exists (select 1 from billed b where b.ref_id = li.id))
    union all
    select 'examen', o.id, 'Imagerie — ' || o.exam_name || case when o.urgency = 'urgente' and u.extra > 0 then ' (urgence)' else '' end, 1,
           (coalesce(o.price, 0) + coalesce(u.extra, 0))::int, o.created_at, 'imagerie'
      from imaging_orders o
      left join lateral tariff_surcharge(o.clinic_id, 'examen', o.created_at, o.urgency = 'urgente', coalesce(o.price, 0)::int) u on u.kind = 'urgence'
     where o.patient_id = p_patient and o.status <> 'annulee'
       and not exists (select 1 from billed b where b.ref_id = o.id)
       and not exists (select 1 from invoices i where i.imaging_order_id = o.id and i.status <> 'annulee')
       and case when p_admission is null then o.admission_id is null else o.admission_id = p_admission end
    union all
    select 'acte', s.id, 'Intervention — ' || s.procedure, 1, s.price, coalesce(s.ended_at, s.scheduled_at), 'bloc'
      from surgeries s
     where s.patient_id = p_patient and s.status = 'terminee' and s.price is not null
       and not exists (select 1 from billed b where b.ref_id = s.id)
       and case when p_admission is null then s.admission_id is null else s.admission_id = p_admission end
    union all
    select 'acte', a.id, a.label, a.quantity, a.unit_price, a.performed_at, 'acte'
      from performed_acts a
     where a.patient_id = p_patient and a.cancelled_at is null
       and not exists (select 1 from billed b where b.ref_id = a.id)
       and case when p_admission is null then a.admission_id is null else a.admission_id = p_admission end
    union all
    select 'consultation', v.id, q.r ->> 'label', 1, (q.r ->> 'total')::int, coalesce(v.started_at, v.created_at), 'consultation'
      from opd_visits v
      cross join lateral (select consultation_quote(v.clinic_id, v.department_id, v.doctor_id, v.visit_type, coalesce(v.started_at, v.created_at), v.patient_id, v.id) as r) q
      join tariff_settings ts on ts.clinic_id = v.clinic_id and ts.consult_billing_since is not null
     where p_admission is null and v.patient_id = p_patient and v.status = 'terminee' and v.created_at > now() - interval '120 days'
       and v.created_at >= ts.consult_billing_since
       and not exists (select 1 from billed b where b.ref_id = v.id)
       and not exists (select 1 from invoices i where i.visit_id = v.id and i.status <> 'annulee')
  ) x
  where exists (select 1 from patients p where p.id = p_patient and p.clinic_id = current_clinic_id())
    and has_role('admin', 'accueil', 'caisse', 'comptable', 'direction')
  order by 6
$$;

create or replace function unbilled_patients() returns table(patient_id uuid, file_number text, full_name text, items bigint, amount bigint, oldest timestamptz)
language sql stable security definer set search_path = public as $$
  with c as (
    select distinct patient_id from (
      select lo.patient_id from lab_orders lo where lo.clinic_id = current_clinic_id() and lo.created_at > now() - interval '120 days' and lo.status <> 'annulee'
      union select o.patient_id from imaging_orders o where o.clinic_id = current_clinic_id() and o.created_at > now() - interval '120 days' and o.status <> 'annulee'
      union select s.patient_id from surgeries s where s.clinic_id = current_clinic_id() and s.status = 'terminee' and s.price is not null and s.scheduled_at > now() - interval '120 days'
      union select a.patient_id from performed_acts a where a.clinic_id = current_clinic_id() and a.cancelled_at is null and a.performed_at > now() - interval '120 days'
      union select v.patient_id from opd_visits v join tariff_settings ts on ts.clinic_id = v.clinic_id and ts.consult_billing_since is not null
             where v.clinic_id = current_clinic_id() and v.status = 'terminee' and v.created_at > now() - interval '120 days' and v.created_at >= ts.consult_billing_since) z
  )
  select p.id, p.file_number, p.first_name || ' ' || p.last_name, count(*), sum(u.quantity * u.unit_price)::bigint, min(u.done_at)
    from c join patients p on p.id = c.patient_id
    cross join lateral unbilled_items(p.id, null) u
   where has_role('admin', 'accueil', 'caisse', 'comptable', 'direction')
   group by p.id, p.file_number, p.first_name, p.last_name
   order by min(u.done_at)
$$;

revoke all on function tariff_surcharge(uuid, text, timestamptz, boolean, integer), consultation_quote(uuid, uuid, uuid, text, timestamptz, uuid, uuid) from public, anon;
grant execute on function tariff_surcharge(uuid, text, timestamptz, boolean, integer), consultation_quote(uuid, uuid, uuid, text, timestamptz, uuid, uuid), visit_type_label(text) to authenticated;
