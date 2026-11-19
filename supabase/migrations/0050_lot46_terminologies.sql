-- Lot 46 : terminologies (CIM-10, LOINC, ATC, SNOMED CT).
-- Les correspondances CIM-10 → SNOMED CT sont livrées avec l'application (src/lib/terminology.ts) ;
-- chaque établissement les valide ou les rejette ici. Une correspondance rejetée n'est plus
-- transmise dans les échanges FHIR. Les médicaments sans code ATC peuvent être complétés depuis le
-- catalogue national (même code national, sinon même DCI avec un seul code ATC possible).

create table if not exists terminology_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  system text not null default 'snomed' check (system in ('snomed', 'loinc', 'atc')),
  source_code text not null check (length(source_code) between 1 and 20),
  target_code text not null check (length(target_code) between 1 and 20),
  status text not null check (status in ('valide', 'rejete')),
  note text check (note is null or length(note) <= 300),
  reviewed_by uuid references profiles(id) on delete set null default auth.uid(),
  reviewed_at timestamptz not null default now(),
  unique (clinic_id, system, source_code)
);
alter table terminology_reviews enable row level security;
drop policy if exists terminology_reviews_select on terminology_reviews;
drop policy if exists terminology_reviews_write on terminology_reviews;
create policy terminology_reviews_select on terminology_reviews for select using (clinic_id = current_clinic_id());
create policy terminology_reviews_write on terminology_reviews for all
  using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'direction'))
  with check (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'direction'));
grant select, insert, update, delete on terminology_reviews to authenticated;
revoke all on terminology_reviews from anon;
grant all on terminology_reviews to service_role;
drop trigger if exists terminology_reviews_audit on terminology_reviews;
create trigger terminology_reviews_audit after insert or update or delete on terminology_reviews for each row execute function trg_audit();

-- complète drugs.atc depuis le catalogue national ; renvoie le nombre de médicaments complétés
create or replace function fill_atc_from_catalog()
returns integer language plpgsql security definer set search_path = public as $$
declare n1 integer; n2 integer;
begin
  if auth.role() is not null and auth.role() <> 'service_role' and not has_role('admin', 'pharmacie') then
    raise exception 'Réservé à l''administrateur ou à la pharmacie';
  end if;
  -- 1) même code national
  update drugs d set atc = n.atc
    from national_drugs n
   where d.clinic_id = current_clinic_id() and (d.atc is null or d.atc = '')
     and d.national_code is not null and n.code = d.national_code and n.atc is not null;
  get diagnostics n1 = row_count;
  -- 2) même DCI (sans accents ni casse), si le catalogue ne propose qu'un seul code ATC
  with m as (
    select name_key(dci) k, min(atc) atc from national_drugs
     where atc is not null and active group by name_key(dci) having count(distinct atc) = 1
  )
  update drugs d set atc = m.atc from m
   where d.clinic_id = current_clinic_id() and (d.atc is null or d.atc = '') and name_key(d.dci) = m.k;
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;
revoke all on function fill_atc_from_catalog() from public, anon;
grant execute on function fill_atc_from_catalog() to authenticated, service_role;
