-- Lot 22 : prescription — ordonnances types, bon usage des antibiotiques, ordonnance vérifiable par QR code,
-- indicateurs de prescription de l'OMS.

-- ---------------------------------------------------------------- ordonnance vérifiable
alter table prescriptions add column if not exists verification_code text unique default upper(substr(md5(gen_random_uuid()::text), 1, 10));
update prescriptions set verification_code = upper(substr(md5(gen_random_uuid()::text), 1, 10)) where verification_code is null;
alter table prescriptions alter column verification_code set not null;

-- indication obligatoire pour un antibiotique (contrôlée par l'application ; suivie par les indicateurs)
alter table prescription_items add column if not exists indication text;

-- Vérification publique : une officine authentifie l'ordonnance et voit ce qui a déjà été délivré à l'hôpital.
-- Seules les initiales du patient sont renvoyées ; le code aléatoire de 10 caractères n'est imprimé que sur l'ordonnance.
create or replace function verify_prescription(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', r.number, 'issued_at', r.created_at, 'clinic', c.name, 'prescriber', pr.full_name,
    'patient_initials', upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.',
    'birth_year', extract(year from p.birth_date)::int,
    'status', r.status, 'expires_on', (r.created_at at time zone 'Africa/Dakar')::date + 90,
    'items', (select coalesce(jsonb_agg(jsonb_build_object('dci', d.dci, 'strength', d.strength, 'form', d.form, 'unit', d.unit,
                'quantity', i.quantity, 'dispensed', i.dispensed, 'posology', i.dose || ', ' || i.frequency || ', ' || i.duration_days || ' j') order by i.created_at), '[]')
              from prescription_items i join drugs d on d.id = i.drug_id where i.prescription_id = r.id))
  from prescriptions r join clinics c on c.id = r.clinic_id join patients p on p.id = r.patient_id
  left join profiles pr on pr.id = r.prescriber_id
  where r.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;
revoke execute on function verify_prescription(text) from public;
grant execute on function verify_prescription(text) to anon, authenticated;

-- ---------------------------------------------------------------- ordonnances types
create table if not exists prescription_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 3 and 80),
  description text,
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 15),
  shared boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);
alter table prescription_templates enable row level security;
drop policy if exists prescription_templates_select on prescription_templates;
drop policy if exists prescription_templates_write on prescription_templates;
create policy prescription_templates_select on prescription_templates for select
  using (clinic_id = current_clinic_id() and has_role('admin','medecin') and (shared or created_by = auth.uid()));
-- chacun gère ses modèles ; l'administrateur gère tous ceux de l'établissement
create policy prescription_templates_write on prescription_templates for all
  using (clinic_id = current_clinic_id() and (has_role('admin') or (has_role('medecin') and created_by = auth.uid())))
  with check (clinic_id = current_clinic_id() and (has_role('admin') or (has_role('medecin') and created_by = auth.uid())));
grant select, insert, update, delete on prescription_templates to authenticated;
revoke all on prescription_templates from anon;
grant all on prescription_templates to service_role;
drop trigger if exists prescription_templates_audit on prescription_templates;
create trigger prescription_templates_audit after insert or update or delete on prescription_templates for each row execute function trg_audit();

-- ---------------------------------------------------------------- indicateurs de prescription (OMS/INRUD)
-- Nombre moyen de médicaments par ordonnance (référence 1,6-1,8), % d'ordonnances avec antibiotique (≤ 30 %),
-- avec injectable (≤ 20 %), % prescrits en DCI et % sur la liste des médicaments essentiels (100 %),
-- plus le détail des antibiotiques (ATC J01) et la part des lignes d'antibiotique avec indication.
create or replace function prescribing_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as (
    select x.id, x.prescriber_id, x.admission_id from prescriptions x
    where x.clinic_id = current_clinic_id() and x.status <> 'annulee'
      and x.created_at >= p_from and x.created_at < p_to + 1
      and has_role('admin','direction','medecin','pharmacie')
  ), l as (
    select i.*, d.dci, d.name, d.atc, d.essential, d.form, coalesce(d.atc, '') like 'J01%' as abx,
           d.form in ('injectable','perfusion') or i.route in ('intraveineuse','intramusculaire','sous-cutanée') as inj, r.prescriber_id, r.admission_id
    from prescription_items i join r on r.id = i.prescription_id join drugs d on d.id = i.drug_id
  )
  select jsonb_build_object(
    'ordonnances', (select count(*) from r),
    'ambulatoires', (select count(*) from r where admission_id is null),
    'lignes', (select count(*) from l),
    'moyenne', (select round(count(*)::numeric / nullif((select count(*) from r), 0), 2) from l),
    'pct_antibiotique', (select round(100.0 * count(distinct prescription_id) filter (where abx) / nullif((select count(*) from r), 0), 1) from l),
    'pct_injectable', (select round(100.0 * count(distinct prescription_id) filter (where inj) / nullif((select count(*) from r), 0), 1) from l),
    'pct_essentiels', (select round(100.0 * count(*) filter (where essential) / nullif(count(*), 0), 1) from l),
    'pct_dci', (select round(100.0 * count(*) filter (where name is null or name = '' or lower(name) = lower(dci)) / nullif(count(*), 0), 1) from l),
    'pct_indication', (select round(100.0 * count(*) filter (where abx and nullif(trim(indication), '') is not null) / nullif(count(*) filter (where abx), 0), 1) from l),
    'antibiotiques', (select coalesce(jsonb_agg(a order by a.ordonnances desc), '[]') from (
        select dci, atc, count(distinct prescription_id) as ordonnances, sum(quantity)::int as quantite, sum(dispensed)::int as delivre,
               round(avg(duration_days), 1) as duree_moyenne,
               count(*) filter (where nullif(trim(indication), '') is not null) as avec_indication
        from l where abx group by dci, atc) a),
    'indications', (select coalesce(jsonb_agg(jsonb_build_object('indication', indication, 'n', n) order by n desc), '[]') from (
        select upper(left(trim(indication), 1)) || lower(substr(trim(indication), 2)) as indication, count(*) n from l where abx and nullif(trim(indication), '') is not null group by 1 order by 2 desc limit 10) x),
    'prescripteurs', (select coalesce(jsonb_agg(x order by x.ordonnances desc), '[]') from (
        select coalesce(pf.full_name, '—') as nom, count(distinct l.prescription_id) as ordonnances,
               round(count(*)::numeric / nullif(count(distinct l.prescription_id), 0), 2) as moyenne,
               round(100.0 * count(distinct l.prescription_id) filter (where abx) / nullif(count(distinct l.prescription_id), 0), 1) as pct_antibiotique
        from l left join profiles pf on pf.id = l.prescriber_id group by pf.full_name) x)
  );
$$;
revoke execute on function prescribing_indicators(date, date) from public, anon;
grant execute on function prescribing_indicators(date, date) to authenticated;
