-- Lot 170 : santé mentale — soins sans consentement : types de mesures définis par l'établissement selon le droit applicable
-- (aucune règle légale pré-remplie : échéances des certificats en heures, durée maximale, tout est paramétrable et vide par défaut),
-- mesures, certificats dus et rédigés, sorties de courte durée, registre. Rejouable.
create table if not exists mh_measure_types (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(name) between 2 and 120),
  certificate_hours integer[] not null default '{}',
  renewal_days integer check (renewal_days between 1 and 365),
  active boolean not null default true,
  unique (clinic_id, name)
);
create table if not exists mh_measures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  type_id uuid not null references mh_measure_types(id),
  started_at timestamptz not null default now(),
  requester text,
  reason text not null check (length(reason) >= 5),
  decided_by uuid references profiles(id) on delete set null default auth.uid(),
  ended_at timestamptz, end_reason text
);
create unique index if not exists mh_measures_one_open on mh_measures (patient_id) where ended_at is null;
create table if not exists mh_certificates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  measure_id uuid not null references mh_measures(id) on delete cascade,
  label text not null,
  due_at timestamptz not null,
  written_at timestamptz, written_by uuid references profiles(id) on delete set null, summary text
);
create table if not exists mh_leaves (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  measure_id uuid not null references mh_measures(id) on delete cascade,
  out_at timestamptz not null default now(),
  back_planned timestamptz not null,
  back_at timestamptz,
  companion text,
  authorized_by uuid references profiles(id) on delete set null default auth.uid(),
  check (back_planned > out_at)
);
do $$ declare t text; begin
  foreach t in array array['mh_measure_types', 'mh_measures', 'mh_certificates', 'mh_leaves'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Ouverture d'une mesure : certificats dus créés selon le type
create or replace function mh_measure_open(p_patient uuid, p_type uuid, p_requester text, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare t mh_measure_types; v uuid; h integer;
begin
  if not has_role('admin', 'medecin') then raise exception 'Décision médicale'; end if;
  select * into t from mh_measure_types where id = p_type and clinic_id = (select current_clinic_id()) and active;
  if t.id is null then raise exception 'Type de mesure inconnu'; end if;
  insert into mh_measures (clinic_id, patient_id, type_id, requester, reason) values (t.clinic_id, p_patient, t.id, nullif(trim(p_requester), ''), trim(p_reason)) returning id into v;
  foreach h in array t.certificate_hours loop
    insert into mh_certificates (clinic_id, measure_id, label, due_at) values (t.clinic_id, v, 'Certificat à ' || h || ' h', now() + make_interval(hours => h));
  end loop;
  return v;
exception when unique_violation then raise exception 'Une mesure est déjà en cours pour ce patient';
end $$;
revoke all on function mh_measure_open(uuid, uuid, text, text) from public, anon;
grant execute on function mh_measure_open(uuid, uuid, text, text) to authenticated;

-- Certificat rédigé ; le dernier certificat dû d'un type à renouvellement fait naître le suivant
create or replace function mh_certificate_write(p_cert uuid, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
declare c mh_certificates; m mh_measures; t mh_measure_types;
begin
  if not has_role('admin', 'medecin') then raise exception 'Certificat médical'; end if;
  select * into c from mh_certificates where id = p_cert and clinic_id = (select current_clinic_id()) for update;
  if c.id is null or c.written_at is not null then raise exception 'Certificat introuvable ou déjà rédigé'; end if;
  if length(trim(coalesce(p_summary, ''))) < 10 then raise exception 'Résumé de l''examen obligatoire (10 caractères au moins)'; end if;
  update mh_certificates set written_at = now(), written_by = auth.uid(), summary = trim(p_summary) where id = c.id;
  select * into m from mh_measures where id = c.measure_id;
  select * into t from mh_measure_types where id = m.type_id;
  if m.ended_at is null and t.renewal_days is not null and not exists (select 1 from mh_certificates where measure_id = m.id and written_at is null) then
    insert into mh_certificates (clinic_id, measure_id, label, due_at) values (m.clinic_id, m.id, 'Certificat de renouvellement', greatest(c.due_at, now()) + make_interval(days => t.renewal_days));
  end if;
end $$;
revoke all on function mh_certificate_write(uuid, text) from public, anon;
grant execute on function mh_certificate_write(uuid, text) to authenticated;
