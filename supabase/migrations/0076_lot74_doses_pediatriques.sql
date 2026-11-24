-- Lot 74 : contrôle de la dose pédiatrique au poids dans la prescription.
-- Référentiel commun (clinic_id nul) tiré de l'OMS : Pocket Book of Hospital Care for Children (2e éd., 2013)
-- et WHO Model Formulary for Children (2010). Chaque établissement peut le remplacer ligne par ligne (commission médicale).
-- L'application compare la dose prescrite (mg par prise et par jour) au poids récent de l'enfant (moins de 15 ans).

create table if not exists pediatric_dose_rules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references clinics(id) on delete cascade,             -- nul : référence OMS commune
  dci_key text not null check (dci_key ~ '^[a-z]{3,80}$'),              -- DCI sans accents ni séparateurs
  label text not null,
  route_group text not null default 'toutes' check (route_group in ('orale', 'parenterale', 'toutes')),
  kind text not null default 'mg_kg' check (kind in ('mg_kg', 'paliers')),
  min_mg_kg_dose numeric check (min_mg_kg_dose is null or min_mg_kg_dose > 0),
  max_mg_kg_dose numeric check (max_mg_kg_dose is null or max_mg_kg_dose > 0),
  max_mg_kg_day numeric check (max_mg_kg_day is null or max_mg_kg_day > 0),
  max_mg_dose numeric check (max_mg_dose is null or max_mg_dose > 0),
  max_mg_day numeric check (max_mg_day is null or max_mg_day > 0),
  min_age_months int check (min_age_months is null or min_age_months >= 0),
  bands jsonb,                                                          -- paliers : [{"min_kg":5,"max_kg":15,"units":1}]
  source text,
  note text,
  active boolean not null default true,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (kind = 'paliers' or (min_mg_kg_dose is not null and max_mg_kg_dose is not null and min_mg_kg_dose <= max_mg_kg_dose))
);
create unique index if not exists pediatric_dose_rules_key on pediatric_dose_rules(coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), dci_key, route_group);
alter table pediatric_dose_rules enable row level security;
drop policy if exists pediatric_dose_rules_select on pediatric_dose_rules;
create policy pediatric_dose_rules_select on pediatric_dose_rules for select using (clinic_id is null or clinic_id = current_clinic_id());
revoke all on pediatric_dose_rules from anon;
grant select on pediatric_dose_rules to authenticated;
grant all on pediatric_dose_rules to service_role;
drop trigger if exists pediatric_dose_rules_audit on pediatric_dose_rules;
drop trigger if exists pediatric_dose_rules_audit_del on pediatric_dose_rules;
-- la référence commune (clinic_id nul) n'est modifiée que par les migrations : seules les lignes d'établissement sont journalisées
create trigger pediatric_dose_rules_audit after insert or update on pediatric_dose_rules for each row when (new.clinic_id is not null) execute function trg_audit();
create trigger pediatric_dose_rules_audit_del after delete on pediatric_dose_rules for each row when (old.clinic_id is not null) execute function trg_audit();

insert into pediatric_dose_rules(clinic_id, dci_key, label, route_group, kind, min_mg_kg_dose, max_mg_kg_dose, max_mg_kg_day, max_mg_dose, max_mg_day, min_age_months, bands, source, note) values
  (null, 'paracetamol', 'Paracétamol', 'toutes', 'mg_kg', 10, 15, 60, 1000, 4000, null, null, 'OMS Pocket Book 2013', 'Toutes les 6 h au plus.'),
  (null, 'ibuprofene', 'Ibuprofène', 'orale', 'mg_kg', 5, 10, 30, 400, 1200, 3, null, 'OMS Model Formulary for Children 2010', 'Déconseillé avant 3 mois ; éviter en cas de déshydratation ou de dengue.'),
  (null, 'amoxicilline', 'Amoxicilline', 'orale', 'mg_kg', 25, 50, 100, null, 4000, null, null, 'OMS Pocket Book 2013', 'Pneumonie : 40 mg/kg deux fois par jour.'),
  (null, 'metronidazole', 'Métronidazole', 'toutes', 'mg_kg', 7.5, 15, 45, 800, 2400, null, null, 'OMS Model Formulary for Children 2010', 'Amibiase : jusqu''à 15 mg/kg trois fois par jour.'),
  (null, 'gentamicine', 'Gentamicine', 'parenterale', 'mg_kg', 3, 7.5, 7.5, null, null, null, null, 'OMS Pocket Book 2013', 'Une injection par jour ; nouveau-né : 3 à 5 mg/kg selon le poids et l''âge.'),
  (null, 'ceftriaxone', 'Ceftriaxone', 'parenterale', 'mg_kg', 50, 100, 100, 4000, 4000, null, null, 'OMS Pocket Book 2013', 'Méningite : 100 mg/kg une fois par jour.'),
  (null, 'ampicilline', 'Ampicilline', 'parenterale', 'mg_kg', 25, 50, 300, 2000, 12000, null, null, 'OMS Pocket Book 2013', 'Toutes les 6 h ; méningite néonatale : doses plus élevées.'),
  (null, 'artesunate', 'Artésunate', 'parenterale', 'mg_kg', 2.4, 3, 9, null, null, null, null, 'OMS Directives paludisme 2023', '3 mg/kg chez l''enfant de moins de 20 kg ; à 0, 12 et 24 h puis une fois par jour.'),
  (null, 'quinine', 'Quinine', 'parenterale', 'mg_kg', 10, 20, 40, null, null, null, null, 'OMS Pocket Book 2013', 'Dose de charge 20 mg/kg puis 10 mg/kg toutes les 8 h (sel).'),
  (null, 'diazepam', 'Diazépam', 'toutes', 'mg_kg', 0.2, 0.5, null, 10, null, null, null, 'OMS Pocket Book 2013', 'Convulsions : 0,5 mg/kg par voie rectale, 0,2 à 0,3 mg/kg par voie IV.'),
  (null, 'prednisolone', 'Prednisolone', 'orale', 'mg_kg', 0.5, 2, 2, 60, 60, null, null, 'OMS Pocket Book 2013', '1 à 2 mg/kg par jour.'),
  (null, 'furosemide', 'Furosémide', 'toutes', 'mg_kg', 0.5, 2, 6, 40, null, null, null, 'OMS Model Formulary for Children 2010', null),
  (null, 'artemetherlumefantrine', 'Artéméther + luméfantrine 20/120 mg', 'orale', 'paliers', null, null, null, null, null, null,
   '[{"min_kg":5,"max_kg":15,"units":1},{"min_kg":15,"max_kg":25,"units":2},{"min_kg":25,"max_kg":35,"units":3},{"min_kg":35,"max_kg":500,"units":4}]'::jsonb,
   'OMS Directives paludisme 2023', 'Deux prises par jour pendant 3 jours ; pas d''indication validée sous 5 kg.')
on conflict do nothing;

-- Remplacement local (commission médicale) : la ligne de l'établissement l'emporte sur la référence.
create or replace function save_dose_rule(p_dci_key text, p_label text, p_route text, p_min numeric, p_max numeric, p_max_day numeric,
  p_max_dose numeric, p_max_mg_day numeric, p_min_age int, p_note text, p_active boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie et à l''administrateur'; end if;
  if p_min is null or p_max is null or p_min > p_max then raise exception 'Fourchette de dose par prise invalide'; end if;
  insert into pediatric_dose_rules(clinic_id, dci_key, label, route_group, kind, min_mg_kg_dose, max_mg_kg_dose, max_mg_kg_day, max_mg_dose, max_mg_day, min_age_months,
                                   source, note, active, updated_by, updated_at)
  values (current_clinic_id(), p_dci_key, p_label, coalesce(p_route, 'toutes'), 'mg_kg', p_min, p_max, p_max_day, p_max_dose, p_max_mg_day, p_min_age,
          'Commission médicale de l''établissement', nullif(trim(p_note), ''), coalesce(p_active, true), auth.uid(), now())
  on conflict (coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), dci_key, route_group) do update set
    label = excluded.label, min_mg_kg_dose = excluded.min_mg_kg_dose, max_mg_kg_dose = excluded.max_mg_kg_dose, max_mg_kg_day = excluded.max_mg_kg_day,
    max_mg_dose = excluded.max_mg_dose, max_mg_day = excluded.max_mg_day, min_age_months = excluded.min_age_months, note = excluded.note,
    active = excluded.active, updated_by = auth.uid(), updated_at = now()
  returning id into v;
  return v;
end $$;

-- Retour à la référence OMS : supprime le remplacement local.
create or replace function reset_dose_rule(p_dci_key text, p_route text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie et à l''administrateur'; end if;
  delete from pediatric_dose_rules where clinic_id = current_clinic_id() and dci_key = p_dci_key and route_group = p_route;
end $$;

revoke all on function save_dose_rule(text, text, text, numeric, numeric, numeric, numeric, numeric, int, text, boolean), reset_dose_rule(text, text) from public, anon;
grant execute on function save_dose_rule(text, text, text, numeric, numeric, numeric, numeric, numeric, int, text, boolean), reset_dose_rule(text, text) to authenticated, service_role;
