-- Lot CPT7 : TVA paramétrable (désactivée par défaut : les soins sont en principe exonérés ; aucun taux n'est fixé
-- d'avance, l'établissement saisit les siens) et import d'écritures au brouillard. Rejouable.
create table if not exists vat_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  enabled boolean not null default false,
  regime text,
  nif text,
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create table if not exists vat_rates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  label text not null check (length(trim(label)) >= 2),
  rate numeric(5,2) not null check (rate >= 0 and rate <= 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['vat_settings','vat_rates'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''comptable'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''comptable'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''comptable''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Comptes de TVA du plan SYSCOHADA révisé, ajoutés à l'activation (443 TVA facturée, 444 TVA due ou crédit, 445 TVA récupérable).
create or replace function enable_vat(p_enabled boolean, p_regime text, p_nif text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := (select current_clinic_id());
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  insert into vat_settings (clinic_id, enabled, regime, nif, updated_by, updated_at) values (c, p_enabled, nullif(trim(p_regime), ''), nullif(trim(p_nif), ''), auth.uid(), now())
  on conflict (clinic_id) do update set enabled = excluded.enabled, regime = excluded.regime, nif = excluded.nif, updated_by = excluded.updated_by, updated_at = now();
  if p_enabled then
    insert into accounts (clinic_id, number, label) values
      (c, '4431', 'TVA facturée sur ventes'), (c, '4432', 'TVA facturée sur prestations de services'),
      (c, '4441', 'État, TVA due'), (c, '4449', 'État, crédit de TVA à reporter'),
      (c, '4451', 'TVA récupérable sur immobilisations'), (c, '4452', 'TVA récupérable sur achats'), (c, '4454', 'TVA récupérable sur services extérieurs')
    on conflict do nothing;
  end if;
end $$;
grant execute on function enable_vat(boolean, text, text) to authenticated;

-- Mouvements des comptes de TVA sur une période (écritures validées).
create or replace function vat_summary(p_du date, p_au date)
returns table (account text, label text, debit bigint, credit bigint)
language sql stable security invoker set search_path = public as $$
  select l.account, a.label, sum(l.debit)::bigint, sum(l.credit)::bigint
  from entry_lines l join journal_entries j on j.id = l.entry_id and j.status = 'validee'
  left join accounts a on a.clinic_id = l.clinic_id and a.number = l.account
  where l.clinic_id = (select current_clinic_id()) and (l.account like '443%' or l.account like '445%') and j.entry_date between p_du and p_au
  group by l.account, a.label order by l.account
$$;
grant execute on function vat_summary(date, date) to authenticated;

-- Écritures importées : origine tracée.
alter table journal_entries drop constraint if exists journal_entries_source_type_check;
alter table journal_entries add constraint journal_entries_source_type_check check (source_type in ('facture','annulation','paiement','reglement_organisme','depense','paiement_depense','manuel','paie','paiement_paie','avance','remboursement_avance','vente_comptoir','provision','rapprochement','amortissement','cession','stock','cloture','ouverture','affectation','echeancier','import'));
