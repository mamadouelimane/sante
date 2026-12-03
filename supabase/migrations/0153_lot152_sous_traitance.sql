-- Lot 152 : sous-traitance des analyses (laboratoires de référence, envois, bordereaux, délais). Rejouable.
-- Aucun laboratoire n'est créé d'office : chaque établissement saisit ses partenaires.

create table if not exists lab_partners (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 2 and 120),
  city text,
  contact text,
  tat_days integer not null default 7 check (tat_days between 1 and 90),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);

create table if not exists lab_referrals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references lab_orders(id) on delete cascade,
  partner_id uuid not null references lab_partners(id),
  item_ids uuid[] not null check (cardinality(item_ids) between 1 and 30),
  bordereau text not null default ('ST-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5))),
  status text not null default 'envoye' check (status in ('envoye', 'resultat_recu', 'annule')),
  note text,
  sent_at timestamptz not null default now(),
  sent_by uuid references profiles(id) on delete set null default auth.uid(),
  expected_at date not null,
  received_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  unique (clinic_id, bordereau)
);
create index if not exists lab_referrals_open_idx on lab_referrals (clinic_id, status, expected_at);
create index if not exists lab_referrals_order_idx on lab_referrals (order_id);

alter table lab_partners enable row level security;
alter table lab_referrals enable row level security;
drop policy if exists lab_partners_select on lab_partners;
drop policy if exists lab_partners_write on lab_partners;
drop policy if exists lab_referrals_select on lab_referrals;
drop policy if exists lab_referrals_write on lab_referrals;
create policy lab_partners_select on lab_partners for select using (clinic_id = (select current_clinic_id()) and has_role('admin','labo','medecin','infirmier'));
create policy lab_partners_write on lab_partners for all using (clinic_id = (select current_clinic_id()) and has_role('admin','labo'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','labo'));
create policy lab_referrals_select on lab_referrals for select using (clinic_id = (select current_clinic_id()) and has_role('admin','labo','medecin','infirmier'));
create policy lab_referrals_write on lab_referrals for all using (clinic_id = (select current_clinic_id()) and has_role('admin','labo'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','labo'));
grant select, insert, update on lab_partners, lab_referrals to authenticated;
revoke all on lab_partners, lab_referrals from anon;
grant all on lab_partners, lab_referrals to service_role;
drop trigger if exists lab_referrals_audit on lab_referrals;
create trigger lab_referrals_audit after insert or update or delete on lab_referrals for each row execute function trg_audit();

-- les analyses envoyées doivent appartenir à la demande
create or replace function lab_referrals_check() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from unnest(new.item_ids) x where not exists (select 1 from lab_order_items i where i.id = x and i.order_id = new.order_id)) then
    raise exception 'Analyse hors de la demande';
  end if;
  if not exists (select 1 from lab_partners where id = new.partner_id and clinic_id = new.clinic_id) then raise exception 'Laboratoire de référence inconnu'; end if;
  return new;
end $$;
drop trigger if exists lab_referrals_check on lab_referrals;
create trigger lab_referrals_check before insert or update of item_ids, partner_id, order_id on lab_referrals for each row execute function lab_referrals_check();
