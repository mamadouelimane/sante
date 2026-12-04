-- Lot CPT2 : comptes de tiers (comptes auxiliaires). Chaque ligne d'écriture sur un compte de tiers (classe 4 : patients,
-- organismes, État, fournisseurs, personnel) est rattachée à une fiche tiers, créée automatiquement à partir du nom du
-- partenaire. Extrait de compte, grand livre et balance des tiers en découlent. Rejouable.
create table if not exists third_parties (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null check (length(trim(name)) >= 2),
  kind text not null check (kind in ('patient','organisme','etat','fournisseur','personnel','autre')),
  collective_account text,
  ninea text, phone text, email text, address text,
  payment_terms_days integer not null default 30 check (payment_terms_days between 0 and 365),
  supplier_id uuid references suppliers(id) on delete set null,
  payer_id uuid references payers(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, code),
  unique (clinic_id, kind, name)
);
create index if not exists third_parties_name on third_parties (clinic_id, lower(name));
alter table third_parties enable row level security;
drop policy if exists third_parties_select on third_parties;
drop policy if exists third_parties_write on third_parties;
create policy third_parties_select on third_parties for select using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable','direction'));
create policy third_parties_write on third_parties for all using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'));
grant select, insert, update on third_parties to authenticated;
grant all on third_parties to service_role;

alter table entry_lines add column if not exists third_party_id uuid references third_parties(id) on delete set null;
create index if not exists entry_lines_tiers on entry_lines (third_party_id) where third_party_id is not null;

-- Type de tiers selon le compte collectif (SYSCOHADA : 40 fournisseurs, 41 clients, 42 personnel, 44 État).
create or replace function tiers_kind(p_account text) returns text language sql immutable as $$
  select case when p_account like '40%' then 'fournisseur' when p_account like '4113%' then 'etat' when p_account like '4112%' then 'organisme'
              when p_account like '41%' then 'patient' when p_account like '42%' then 'personnel' when p_account like '44%' then 'etat'
              when p_account like '4%' then 'autre' end
$$;

-- Code du tiers : préfixe selon le type, puis numéro (F00012, C01024…).
create or replace function third_parties_code() returns trigger language plpgsql security definer set search_path = public as $$
declare pre text := case new.kind when 'fournisseur' then 'F' when 'patient' then 'C' when 'organisme' then 'O' when 'etat' then 'E' when 'personnel' then 'P' else 'T' end;
begin
  if new.code is null or new.code = '' then
    new.code := pre || lpad(next_counter(new.clinic_id, 'tiers_' || pre)::text, 5, '0');
  end if;
  if new.collective_account is null then
    new.collective_account := case new.kind when 'fournisseur' then '401' when 'patient' then '4111' when 'organisme' then '4112' when 'etat' then '4113' when 'personnel' then '421' else null end;
  end if;
  return new;
end $$;
drop trigger if exists third_parties_code on third_parties;
create trigger third_parties_code before insert on third_parties for each row execute function third_parties_code();
alter table third_parties alter column code set default '';

-- Rattachement d'une ligne à son tiers (création de la fiche au besoin).
create or replace function tiers_for(p_clinic uuid, p_account text, p_partner text) returns uuid
language plpgsql security definer set search_path = public as $$
declare k text := tiers_kind(p_account); t uuid;
begin
  if k is null or p_partner is null or length(trim(p_partner)) < 2 then return null; end if;
  select id into t from third_parties where clinic_id = p_clinic and kind = k and name = trim(p_partner);
  if t is null then
    insert into third_parties (clinic_id, name, kind) values (p_clinic, trim(p_partner), k)
    on conflict (clinic_id, kind, name) do nothing returning id into t;
    if t is null then select id into t from third_parties where clinic_id = p_clinic and kind = k and name = trim(p_partner); end if;
  end if;
  return t;
end $$;
revoke execute on function tiers_for(uuid, text, text) from public, anon, authenticated;

create or replace function entry_lines_tiers() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.third_party_id is null and new.partner is not null and new.account like '4%' then
    new.third_party_id := tiers_for(new.clinic_id, new.account, new.partner);
  end if;
  return new;
end $$;
drop trigger if exists entry_lines_tiers on entry_lines;
create trigger entry_lines_tiers before insert on entry_lines for each row execute function entry_lines_tiers();

-- Fiches des fournisseurs et organismes existants, puis reprise des lignes déjà passées.
insert into third_parties (clinic_id, name, kind, ninea, phone, email, address, supplier_id)
  select clinic_id, trim(name), 'fournisseur', ninea, phone, email, address, id from suppliers where length(trim(name)) >= 2
  on conflict (clinic_id, kind, name) do update set supplier_id = excluded.supplier_id;
insert into third_parties (clinic_id, name, kind, ninea, phone, email, address, payer_id, payment_terms_days)
  select clinic_id, trim(name), 'organisme', ninea, contact_phone, contact_email, address, id, least(greatest(delay_days, 0), 365) from payers where length(trim(name)) >= 2
  on conflict (clinic_id, kind, name) do update set payer_id = excluded.payer_id;
update entry_lines set third_party_id = tiers_for(clinic_id, account, partner)
  where third_party_id is null and partner is not null and account like '4%';

-- Balance des tiers : solde d'ouverture, mouvements de la période, solde de clôture (écritures validées).
create or replace function tiers_balance(p_du date, p_au date, p_kind text default null)
returns table (id uuid, code text, name text, kind text, collective_account text, ouverture bigint, debit bigint, credit bigint, solde bigint)
language sql stable security invoker set search_path = public as $$
  select t.id, t.code, t.name, t.kind, t.collective_account,
    coalesce(sum(l.debit - l.credit) filter (where j.entry_date < p_du), 0)::bigint,
    coalesce(sum(l.debit) filter (where j.entry_date between p_du and p_au), 0)::bigint,
    coalesce(sum(l.credit) filter (where j.entry_date between p_du and p_au), 0)::bigint,
    coalesce(sum(l.debit - l.credit) filter (where j.entry_date <= p_au), 0)::bigint
  from third_parties t
  join entry_lines l on l.third_party_id = t.id
  join journal_entries j on j.id = l.entry_id and j.status = 'validee'
  where t.clinic_id = (select current_clinic_id()) and (p_kind is null or t.kind = p_kind) and j.entry_date <= p_au
  group by t.id
$$;
grant execute on function tiers_balance(date, date, text) to authenticated;
