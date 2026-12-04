-- Lot CPT8 : notes annexes. Les tableaux chiffrés sont calculés à partir de la balance ; les informations
-- rédigées (méthodes comptables, engagements, événements postérieurs à la clôture…) sont saisies par exercice. Rejouable.
create table if not exists annex_texts (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  year integer not null check (year between 2000 and 2100),
  key text not null check (key in ('methodes','engagements','evenements','autres')),
  body text not null default '',
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (clinic_id, year, key)
);
alter table annex_texts enable row level security;
drop policy if exists annex_texts_select on annex_texts;
drop policy if exists annex_texts_write on annex_texts;
create policy annex_texts_select on annex_texts for select using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable','direction'));
create policy annex_texts_write on annex_texts for all using (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','comptable'));
grant select, insert, update on annex_texts to authenticated;
grant all on annex_texts to service_role;
