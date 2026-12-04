-- Lot CPT5 : échéancier des tiers et lettres de relance. Les lignes non lettrées d'un tiers ont une échéance (date de
-- l'écriture + délai de paiement du tiers) ; les clients en retard reçoivent une lettre de relance à trois niveaux
-- (rappel, relance, mise en demeure), conservée avec le détail des pièces. Rejouable.
create table if not exists dunning_letters (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  third_party_id uuid not null references third_parties(id) on delete cascade,
  level integer not null check (level between 1 and 3),
  sent_on date not null default current_date,
  amount bigint not null check (amount > 0),
  items jsonb not null default '[]'::jsonb,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists dunning_letters_tiers on dunning_letters (third_party_id, sent_on desc);
alter table dunning_letters enable row level security;
drop policy if exists dunning_letters_select on dunning_letters;
drop policy if exists dunning_letters_insert on dunning_letters;
create policy dunning_letters_select on dunning_letters for select using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable','direction'));
create policy dunning_letters_insert on dunning_letters for insert with check (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'));
grant select, insert on dunning_letters to authenticated;
grant all on dunning_letters to service_role;

-- Pièces non lettrées des tiers avec leur échéance. Côté clients : débits ; côté fournisseurs : crédits.
create or replace function tiers_due_items(p_side text, p_date date)
returns table (third_party_id uuid, code text, name text, kind text, line_id uuid, entry_id uuid, number text, entry_date date, label text, amount bigint, due_date date, days_late integer)
language sql stable security invoker set search_path = public as $$
  select t.id, t.code, t.name, t.kind, l.id, j.id, j.number, j.entry_date, coalesce(l.label, j.label),
    (case when p_side = 'fournisseurs' then l.credit else l.debit end)::bigint,
    (j.entry_date + t.payment_terms_days)::date, (p_date - (j.entry_date + t.payment_terms_days))::integer
  from entry_lines l
  join third_parties t on t.id = l.third_party_id
  join journal_entries j on j.id = l.entry_id and j.status = 'validee'
  where l.clinic_id = (select current_clinic_id()) and l.lettrage is null and j.entry_date <= p_date
    and ((p_side = 'fournisseurs' and t.kind = 'fournisseur' and l.credit > 0) or (p_side = 'clients' and t.kind <> 'fournisseur' and t.kind <> 'personnel' and l.debit > 0))
$$;
grant execute on function tiers_due_items(text, date) to authenticated;

-- Solde de chaque tiers à une date (pour plafonner ce qui est réclamé quand des règlements ne sont pas encore lettrés).
create or replace function tiers_solde_at(p_date date)
returns table (third_party_id uuid, solde bigint)
language sql stable security invoker set search_path = public as $$
  select l.third_party_id, sum(l.debit - l.credit)::bigint
  from entry_lines l join journal_entries j on j.id = l.entry_id and j.status = 'validee'
  where l.clinic_id = (select current_clinic_id()) and l.third_party_id is not null and j.entry_date <= p_date
  group by l.third_party_id
$$;
grant execute on function tiers_solde_at(date) to authenticated;
