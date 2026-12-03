-- Lot 159 : hospitalisation — sortie anticipée (plan de sortie, check-list, salon de sortie) et transferts entre services
-- (demande, acceptation avec lit réservé, réalisation). Rejouable. Aucune colonne ajoutée à admissions (registre d'intégrité).

create table if not exists discharge_plans (
  admission_id uuid primary key references admissions(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  items text[] not null default '{}',
  lounge_at timestamptz,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create table if not exists ward_transfers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  from_ward_id uuid references wards(id),
  to_ward_id uuid not null references wards(id),
  reason text not null check (length(trim(reason)) >= 3),
  handover text,
  status text not null default 'demandee' check (status in ('demandee', 'acceptee', 'refusee', 'effectuee', 'annulee')),
  bed_id uuid references beds(id),
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  answered_by uuid references profiles(id) on delete set null, answered_at timestamptz, refusal_reason text,
  done_by uuid references profiles(id) on delete set null, done_at timestamptz
);
create unique index if not exists ward_transfers_open on ward_transfers (admission_id) where status in ('demandee', 'acceptee');
alter table discharge_plans enable row level security;
alter table ward_transfers enable row level security;
drop policy if exists discharge_plans_rw on discharge_plans;
drop policy if exists ward_transfers_select on ward_transfers;
drop policy if exists ward_transfers_insert on ward_transfers;
create policy discharge_plans_rw on discharge_plans for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil'));
create policy ward_transfers_select on ward_transfers for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil','direction'));
create policy ward_transfers_insert on ward_transfers for insert with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier') and status = 'demandee');
grant select, insert, update on discharge_plans to authenticated;
grant select, insert on ward_transfers to authenticated;
revoke all on discharge_plans, ward_transfers from anon;
grant all on discharge_plans, ward_transfers to service_role;
drop trigger if exists ward_transfers_audit on ward_transfers;
create trigger ward_transfers_audit after insert or update or delete on ward_transfers for each row execute function trg_audit();

-- la demande part du service actuel du patient hospitalisé
create or replace function ward_transfers_before() returns trigger language plpgsql security definer set search_path = public as $$
declare a admissions;
begin
  if tg_op = 'INSERT' then
    select * into a from admissions where id = new.admission_id;
    if a.status <> 'en_cours' then raise exception 'Patient non hospitalisé'; end if;
    new.from_ward_id := a.ward_id;
    if new.to_ward_id = a.ward_id then raise exception 'Le patient est déjà dans ce service'; end if;
  end if;
  return new;
end $$;
drop trigger if exists ward_transfers_before on ward_transfers;
create trigger ward_transfers_before before insert on ward_transfers for each row execute function ward_transfers_before();

-- réponse du service receveur : acceptation avec un lit libre réservé (bloqué), ou refus motivé
create or replace function ward_transfer_answer(p_id uuid, p_accept boolean, p_bed uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t ward_transfers; b beds;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into t from ward_transfers where id = p_id and clinic_id = (select current_clinic_id()) for update;
  if t.id is null or t.status <> 'demandee' then raise exception 'Demande introuvable ou déjà traitée'; end if;
  if p_accept then
    select * into b from beds where id = p_bed and clinic_id = t.clinic_id for update;
    if b.id is null or b.ward_id <> t.to_ward_id then raise exception 'Choisissez un lit du service receveur'; end if;
    if b.status <> 'libre' then raise exception 'Ce lit n''est pas libre'; end if;
    update beds set status = 'bloque' where id = b.id;
    update ward_transfers set status = 'acceptee', bed_id = b.id, answered_by = auth.uid(), answered_at = now() where id = t.id;
  else
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif du refus obligatoire'; end if;
    update ward_transfers set status = 'refusee', refusal_reason = trim(p_reason), answered_by = auth.uid(), answered_at = now() where id = t.id;
  end if;
end $$;

-- réalisation : le patient rejoint le lit réservé (changement de service, ancien lit en nettoyage) ; annulation : lit rendu
create or replace function ward_transfer_close(p_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t ward_transfers;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into t from ward_transfers where id = p_id and clinic_id = (select current_clinic_id()) for update;
  if t.id is null or t.status not in ('demandee', 'acceptee') then raise exception 'Transfert introuvable ou déjà clos'; end if;
  if p_done then
    if t.status <> 'acceptee' then raise exception 'Le service receveur doit d''abord accepter et réserver un lit'; end if;
    update beds set status = 'libre' where id = t.bed_id and status = 'bloque';
    update admissions set bed_id = t.bed_id where id = t.admission_id and status = 'en_cours';
    if not found then raise exception 'Patient non hospitalisé'; end if;
    update ward_transfers set status = 'effectuee', done_by = auth.uid(), done_at = now() where id = t.id;
  else
    if t.bed_id is not null then update beds set status = 'libre' where id = t.bed_id and status = 'bloque'; end if;
    update ward_transfers set status = 'annulee', done_by = auth.uid(), done_at = now() where id = t.id;
  end if;
end $$;
revoke all on function ward_transfer_answer(uuid, boolean, uuid, text), ward_transfer_close(uuid, boolean) from public, anon;
grant execute on function ward_transfer_answer(uuid, boolean, uuid, text), ward_transfer_close(uuid, boolean) to authenticated;
