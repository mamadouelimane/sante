-- Lot 26 : gestion des lits (demandes, sorties prévues, nettoyage) et conciliation médicamenteuse (entrée, sortie).

-- ---------------------------------------------------------------- historique des états de lit (durée de nettoyage)
alter table beds add column if not exists status_since timestamptz not null default now();
create table if not exists bed_status_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  bed_id uuid not null references beds(id) on delete cascade,
  from_status text, to_status text not null,
  at timestamptz not null default now(),
  by_user uuid default auth.uid()
);
create index if not exists bed_status_log_bed on bed_status_log(bed_id, at desc);
create index if not exists bed_status_log_clinic on bed_status_log(clinic_id, at desc);
alter table bed_status_log enable row level security;
drop policy if exists bed_status_log_read on bed_status_log;
create policy bed_status_log_read on bed_status_log for select using (clinic_id = current_clinic_id());
grant select on bed_status_log to authenticated;
revoke all on bed_status_log from anon;
grant all on bed_status_log to service_role;

create or replace function beds_status_track() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.status_since := now();
    insert into bed_status_log(clinic_id, bed_id, from_status, to_status) values (new.clinic_id, new.id, old.status, new.status);
  end if;
  return new;
end $$;
drop trigger if exists beds_status_track_trg on beds;
create trigger beds_status_track_trg before update of status on beds for each row execute function beds_status_track();
revoke execute on function beds_status_track() from public, anon, authenticated;

-- ---------------------------------------------------------------- sortie prévue
alter table admissions add column if not exists expected_discharge date;

-- ---------------------------------------------------------------- demandes de lit
create table if not exists bed_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  ward_id uuid references wards(id) on delete set null,
  origin text not null default 'urgences' check (origin in ('urgences', 'consultation', 'bloc', 'transfert', 'reference', 'autre')),
  priority text not null default 'normale' check (priority in ('urgente', 'normale')),
  reason text not null check (length(trim(reason)) >= 3),
  status text not null default 'en_attente' check (status in ('en_attente', 'attribuee', 'annulee')),
  admission_id uuid references admissions(id) on delete set null,
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  handled_by uuid references profiles(id) on delete set null,
  handled_at timestamptz,
  note text
);
create unique index if not exists bed_requests_one_open on bed_requests(patient_id) where status = 'en_attente';
create index if not exists bed_requests_clinic on bed_requests(clinic_id, status, requested_at);
alter table bed_requests enable row level security;
drop policy if exists bed_requests_select on bed_requests;
drop policy if exists bed_requests_insert on bed_requests;
drop policy if exists bed_requests_update on bed_requests;
create policy bed_requests_select on bed_requests for select using (clinic_id = current_clinic_id());
create policy bed_requests_insert on bed_requests for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'));
create policy bed_requests_update on bed_requests for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil'))
  with check (clinic_id = current_clinic_id());
grant select, insert, update on bed_requests to authenticated;
revoke all on bed_requests from anon;
grant all on bed_requests to service_role;
drop trigger if exists bed_requests_audit on bed_requests;
create trigger bed_requests_audit after insert or update or delete on bed_requests for each row execute function trg_audit();

-- une admission satisfait la demande en attente du patient
create or replace function admissions_fulfil_bed_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update bed_requests set status = 'attribuee', admission_id = new.id, handled_by = auth.uid(), handled_at = now()
  where patient_id = new.patient_id and status = 'en_attente';
  return new;
end $$;
drop trigger if exists admissions_fulfil_bed_request_trg on admissions;
create trigger admissions_fulfil_bed_request_trg after insert on admissions for each row execute function admissions_fulfil_bed_request();
revoke execute on function admissions_fulfil_bed_request() from public, anon, authenticated;

-- tableau de gestion des lits
create or replace function bed_management() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'demandes', (select count(*) from bed_requests where clinic_id = current_clinic_id() and status = 'en_attente'),
    'attente_mediane', (select round(percentile_cont(0.5) within group (order by extract(epoch from (handled_at - requested_at)) / 60))::int
                        from bed_requests where clinic_id = current_clinic_id() and status = 'attribuee' and handled_at > now() - interval '30 days'),
    'sorties_aujourdhui', (select count(*) from admissions where clinic_id = current_clinic_id() and status = 'en_cours' and expected_discharge <= current_date),
    'sorties_demain', (select count(*) from admissions where clinic_id = current_clinic_id() and status = 'en_cours' and expected_discharge = current_date + 1),
    'sans_prevision', (select count(*) from admissions where clinic_id = current_clinic_id() and status = 'en_cours' and expected_discharge is null),
    'nettoyage_long', (select count(*) from beds where clinic_id = current_clinic_id() and status = 'nettoyage' and status_since < now() - interval '2 hours'),
    'nettoyage_moyen', (select round(avg(extract(epoch from (l2.at - l1.at)) / 60))::int from bed_status_log l1
        join lateral (select at from bed_status_log x where x.bed_id = l1.bed_id and x.at > l1.at order by x.at limit 1) l2 on true
        where l1.clinic_id = current_clinic_id() and l1.to_status = 'nettoyage' and l1.at > now() - interval '30 days')
  );
$$;
revoke execute on function bed_management() from public, anon;
grant execute on function bed_management() to authenticated;

-- ---------------------------------------------------------------- conciliation médicamenteuse
create table if not exists med_reconciliations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  kind text not null check (kind in ('entree', 'sortie')),
  status text not null default 'en_cours' check (status in ('en_cours', 'validee')),
  sources text[] not null default '{}',
  notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  validated_by uuid references profiles(id) on delete set null,
  validated_at timestamptz,
  unique (admission_id, kind)
);
create table if not exists med_reconciliation_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  reconciliation_id uuid not null references med_reconciliations(id) on delete cascade,
  drug_id uuid references drugs(id) on delete set null,
  label text not null check (length(trim(label)) >= 2),
  dose text, frequency text,
  source text not null default 'patient' check (source in ('patient', 'famille', 'ordonnance', 'dossier', 'medecin_traitant', 'hospitalisation')),
  decision text check (decision in ('poursuivre', 'modifier', 'suspendre', 'arreter', 'nouveau')),
  new_dose text,
  unintended boolean not null default false,
  comment text,
  created_at timestamptz not null default now()
);
create index if not exists med_reconciliation_items_rec on med_reconciliation_items(reconciliation_id);
alter table med_reconciliations enable row level security;
alter table med_reconciliation_items enable row level security;
drop policy if exists med_reconciliations_select on med_reconciliations;
drop policy if exists med_reconciliations_write on med_reconciliations;
drop policy if exists med_reconciliations_update on med_reconciliations;
drop policy if exists med_reconciliation_items_select on med_reconciliation_items;
drop policy if exists med_reconciliation_items_write on med_reconciliation_items;
drop policy if exists med_reconciliation_items_update on med_reconciliation_items;
drop policy if exists med_reconciliation_items_delete on med_reconciliation_items;
create policy med_reconciliations_select on med_reconciliations for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','pharmacie'));
create policy med_reconciliations_write on med_reconciliations for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','pharmacie'));
create policy med_reconciliations_update on med_reconciliations for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','pharmacie'))
  with check (clinic_id = current_clinic_id());
-- une conciliation validée ne se modifie plus
create policy med_reconciliation_items_select on med_reconciliation_items for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','pharmacie'));
create policy med_reconciliation_items_write on med_reconciliation_items for insert with check (clinic_id = current_clinic_id() and has_role('admin','medecin','pharmacie')
  and exists (select 1 from med_reconciliations r where r.id = reconciliation_id and r.status = 'en_cours'));
create policy med_reconciliation_items_update on med_reconciliation_items for update using (clinic_id = current_clinic_id() and has_role('admin','medecin','pharmacie')
  and exists (select 1 from med_reconciliations r where r.id = reconciliation_id and r.status = 'en_cours')) with check (clinic_id = current_clinic_id());
create policy med_reconciliation_items_delete on med_reconciliation_items for delete using (clinic_id = current_clinic_id() and has_role('admin','medecin','pharmacie')
  and exists (select 1 from med_reconciliations r where r.id = reconciliation_id and r.status = 'en_cours'));
grant select, insert, update on med_reconciliations to authenticated;
grant select, insert, update, delete on med_reconciliation_items to authenticated;
revoke all on med_reconciliations, med_reconciliation_items from anon;
grant all on med_reconciliations, med_reconciliation_items to service_role;
do $$ declare t text; begin
  foreach t in array array['med_reconciliations','med_reconciliation_items'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;

-- validation par un médecin : chaque ligne doit avoir une décision
create or replace function validate_reconciliation(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r med_reconciliations;
begin
  if not has_role('admin', 'medecin') then raise exception 'La validation revient au médecin'; end if;
  select * into r from med_reconciliations where id = p_id and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Conciliation introuvable'; end if;
  if r.status = 'validee' then raise exception 'Conciliation déjà validée'; end if;
  if exists (select 1 from med_reconciliation_items where reconciliation_id = p_id and decision is null) then
    raise exception 'Chaque médicament doit avoir une décision (poursuivre, modifier, suspendre, arrêter)';
  end if;
  update med_reconciliations set status = 'validee', validated_by = auth.uid(), validated_at = now() where id = p_id;
end $$;
revoke execute on function validate_reconciliation(uuid) from public, anon;
grant execute on function validate_reconciliation(uuid) to authenticated;

-- indicateurs : part des séjours conciliés à l'entrée dans les 24 h, divergences non intentionnelles
create or replace function reconciliation_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select id, admitted_at from admissions where clinic_id = current_clinic_id() and admitted_at >= p_from and admitted_at < p_to + 1),
       r as (select m.* from med_reconciliations m join a on a.id = m.admission_id)
  select jsonb_build_object(
    'sejours', (select count(*) from a),
    'conciliees_24h', (select count(*) from a join r on r.admission_id = a.id and r.kind = 'entree' and r.status = 'validee' and r.validated_at <= a.admitted_at + interval '24 hours'),
    'entree', (select count(*) from r where kind = 'entree' and status = 'validee'),
    'sortie', (select count(*) from r where kind = 'sortie' and status = 'validee'),
    'divergences', (select count(*) from med_reconciliation_items i join r on r.id = i.reconciliation_id where i.unintended),
    'lignes', (select count(*) from med_reconciliation_items i join r on r.id = i.reconciliation_id)
  );
$$;
revoke execute on function reconciliation_indicators(date, date) from public, anon;
grant execute on function reconciliation_indicators(date, date) to authenticated;
