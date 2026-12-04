-- Lot CPT1 : journaux comptables paramétrables (comme dans un logiciel de comptabilité du marché) et saisie au kilomètre
-- par journal et par mois, avec brouillard. Les six journaux historiques (VT, CA, BQ, MM, AC, OD) sont créés pour chaque
-- établissement, ainsi que le journal des à-nouveaux (AN). Rejouable.
create table if not exists account_journals (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (code ~ '^[A-Z0-9]{2,4}$'),
  label text not null check (length(trim(label)) >= 3),
  kind text not null check (kind in ('ventes','achats','tresorerie','od','a_nouveaux','situation')),
  counterpart_account text,
  active boolean not null default true,
  sort integer not null default 100,
  created_at timestamptz not null default now(),
  primary key (clinic_id, code)
);
alter table account_journals enable row level security;
drop policy if exists account_journals_select on account_journals;
drop policy if exists account_journals_write on account_journals;
create policy account_journals_select on account_journals for select using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable','direction'));
create policy account_journals_write on account_journals for all using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'));
grant select, insert, update on account_journals to authenticated;
grant all on account_journals to service_role;

create or replace function seed_account_journals(p_clinic uuid) returns void
language sql security definer set search_path = public as $$
  insert into account_journals (clinic_id, code, label, kind, counterpart_account, sort) values
    (p_clinic, 'VT', 'Ventes (facturation)', 'ventes', null, 10),
    (p_clinic, 'AC', 'Achats', 'achats', null, 20),
    (p_clinic, 'CA', 'Caisse', 'tresorerie', '571', 30),
    (p_clinic, 'BQ', 'Banque', 'tresorerie', '521', 40),
    (p_clinic, 'MM', 'Monnaie électronique', 'tresorerie', null, 50),
    (p_clinic, 'OD', 'Opérations diverses', 'od', null, 60),
    (p_clinic, 'AN', 'À-nouveaux', 'a_nouveaux', null, 70)
  on conflict (clinic_id, code) do nothing
$$;
revoke execute on function seed_account_journals(uuid) from public, anon, authenticated;
select seed_account_journals(id) from clinics;

-- Le journal d'une écriture doit exister et être actif (les journaux par défaut sont créés au besoin).
alter table journal_entries drop constraint if exists journal_entries_journal_check;
create or replace function journal_entries_journal_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from account_journals where clinic_id = new.clinic_id) then perform seed_account_journals(new.clinic_id); end if;
  if not exists (select 1 from account_journals where clinic_id = new.clinic_id and code = new.journal and active) then
    raise exception 'Journal % inconnu ou fermé', new.journal;
  end if;
  return new;
end $$;
drop trigger if exists journal_entries_journal_check on journal_entries;
create trigger journal_entries_journal_check before insert on journal_entries for each row execute function journal_entries_journal_check();

-- Validation en bloc du brouillard d'un journal sur un mois : chaque écriture équilibrée est validée et numérotée.
create or replace function validate_brouillard(p_journal text, p_month date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c uuid := (select current_clinic_id()); e record; ok integer := 0; ko integer := 0;
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  for e in select id from journal_entries where clinic_id = c and journal = p_journal and status = 'brouillon'
           and entry_date >= date_trunc('month', p_month)::date and entry_date < (date_trunc('month', p_month) + interval '1 month')::date
           order by entry_date, created_at loop
    begin
      update journal_entries set status = 'validee' where id = e.id;
      ok := ok + 1;
    exception when others then ko := ko + 1;
    end;
  end loop;
  return jsonb_build_object('validees', ok, 'refusees', ko);
end $$;
grant execute on function validate_brouillard(text, date) to authenticated;

create or replace function clinics_seed_journals() returns trigger language plpgsql security definer set search_path = public as $$
begin perform seed_account_journals(new.id); return new; end $$;
drop trigger if exists clinics_seed_journals on clinics;
create trigger clinics_seed_journals after insert on clinics for each row execute function clinics_seed_journals();

create or replace function journal_entry_counts() returns table (journal text, n bigint)
language sql stable security invoker set search_path = public as $$
  select journal, count(*) from journal_entries where clinic_id = (select current_clinic_id()) group by journal
$$;
grant execute on function journal_entry_counts() to authenticated;
