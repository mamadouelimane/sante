-- Lot TEC2 : contrôles réglementaires et étalonnages (sécurité électrique, contrôle qualité en imagerie,
-- radioprotection, métrologie, incendie, ascenseurs, gaz médicaux…). La périodicité est fixée par l'établissement
-- (aucune valeur imposée). Un résultat non conforme ouvre un ordre de travail. Rejouable.
create table if not exists regulatory_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  equipment_id uuid references equipment(id) on delete set null,
  installation text,
  domain text not null check (domain in ('securite_electrique','controle_qualite_imagerie','radioprotection','etalonnage','incendie','ascenseur','gaz_medicaux','groupe_electrogene','eau','climatisation','autre')),
  label text not null check (length(trim(label)) >= 3),
  provider text,
  frequency_months integer not null check (frequency_months between 1 and 120),
  last_done_on date,
  next_due_on date not null,
  last_result text check (last_result in ('conforme','reserves','non_conforme')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (equipment_id is not null or length(trim(coalesce(installation, ''))) >= 2)
);
create table if not exists regulatory_check_results (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  check_id uuid not null references regulatory_checks(id) on delete cascade,
  done_on date not null,
  result text not null check (result in ('conforme','reserves','non_conforme')),
  provider text,
  observations text,
  certificate_ref text,
  cost integer not null default 0 check (cost >= 0),
  work_order_id uuid references work_orders(id) on delete set null,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (result = 'conforme' or length(trim(coalesce(observations, ''))) >= 3)
);
create index if not exists regulatory_checks_due on regulatory_checks (clinic_id, next_due_on) where active;
create index if not exists regulatory_check_results_c on regulatory_check_results (check_id, done_on desc);
do $$ declare t text; begin
  foreach t in array array['regulatory_checks','regulatory_check_results'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''direction'',''qualite'',''imagerie''))', t || '_select', t);
    execute format('create policy %I on %I for insert with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique''))', t || '_write', t);
    execute format('grant select, insert on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
drop policy if exists regulatory_checks_update on regulatory_checks;
create policy regulatory_checks_update on regulatory_checks for update using (clinic_id = (select current_clinic_id()) and has_role('admin','technique'));
grant update on regulatory_checks to authenticated;

-- Un résultat met à jour l'échéance ; une non-conformité ou des réserves ouvrent un ordre de travail.
create or replace function regulatory_results_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare c regulatory_checks; w uuid;
begin
  select * into c from regulatory_checks where id = new.check_id;
  update regulatory_checks set last_done_on = greatest(coalesce(last_done_on, new.done_on), new.done_on), last_result = new.result,
    next_due_on = (greatest(coalesce(last_done_on, new.done_on), new.done_on) + make_interval(months => frequency_months))::date
  where id = c.id;
  if new.result <> 'conforme' then
    insert into work_orders (clinic_id, equipment_id, kind, priority, title, description, equipment_down, location, due_on)
    values (c.clinic_id, c.equipment_id, 'corrective', case when new.result = 'non_conforme' then 'haute' else 'normale' end,
      case when new.result = 'non_conforme' then 'Non-conformité : ' else 'Levée de réserves : ' end || c.label,
      'Contrôle du ' || to_char(new.done_on, 'DD/MM/YYYY') || coalesce(' (' || new.provider || ')', '') || ' : ' || new.observations,
      false, c.installation, new.done_on + case when new.result = 'non_conforme' then 15 else 60 end)
    returning id into w;
    update regulatory_check_results set work_order_id = w where id = new.id;
  end if;
  return null;
end $$;
drop trigger if exists regulatory_results_after on regulatory_check_results;
create trigger regulatory_results_after after insert on regulatory_check_results for each row execute function regulatory_results_after();

-- Démonstration : contrôles usuels d'un hôpital, avec périodicités indicatives saisies comme par l'établissement.
create or replace function seed_demo_regulatory(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; c uuid; n integer := 0; eq uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from regulatory_checks where clinic_id = p_clinic) then return 0; end if;
  for r in select * from (values
    ('Scanner%', null, 'controle_qualite_imagerie', 'Contrôle qualité du scanner', 'Imagerie Services Dakar', 12, 300, 'conforme'),
    ('Radiographie%', null, 'radioprotection', 'Contrôle de radioprotection de la salle de radiologie', 'Organisme agréé (radioprotection)', 12, 400, 'reserves'),
    ('Défibrillateur%', null, 'securite_electrique', 'Sécurité électrique et énergie délivrée', 'Biomed Afrique', 12, 200, 'conforme'),
    ('Respirateur de réanimation%', null, 'securite_electrique', 'Contrôle de sécurité électrique', 'Biomed Afrique', 12, 380, 'conforme'),
    ('Analyseur de biochimie%', null, 'etalonnage', 'Étalonnage et contrôle métrologique', 'LaboTech Sénégal', 6, 170, 'conforme'),
    ('Autoclave%', null, 'etalonnage', 'Qualification de l''autoclave (température, pression)', 'Biomed Afrique', 12, 100, 'conforme'),
    ('Groupe électrogène%', null, 'groupe_electrogene', 'Essai en charge du groupe électrogène', 'Service technique', 1, 40, 'conforme'),
    (null, 'Ensemble des bâtiments', 'incendie', 'Vérification des extincteurs et du système d''alarme incendie', 'Prestataire incendie', 12, 330, 'conforme'),
    (null, 'Ascenseur du bâtiment principal', 'ascenseur', 'Visite réglementaire de l''ascenseur', 'Ascensoriste', 6, 200, 'non_conforme'),
    (null, 'Centrale et réseau d''oxygène', 'gaz_medicaux', 'Contrôle du réseau de gaz médicaux (étanchéité, alarmes)', 'Fournisseur de gaz médicaux', 12, 50, 'conforme'),
    (null, 'Réseau d''eau chaude', 'eau', 'Analyse de l''eau (légionelles)', 'Laboratoire d''analyses des eaux', 6, 190, 'conforme')
  ) as t(eq_like, installation, domain, label, provider, months, ago, result) loop
    eq := null;
    if r.eq_like is not null then select id into eq from equipment where clinic_id = p_clinic and name like r.eq_like and status <> 'reforme' order by acquired_on limit 1; end if;
    if r.eq_like is not null and eq is null then continue; end if;
    insert into regulatory_checks (clinic_id, equipment_id, installation, domain, label, provider, frequency_months, next_due_on)
    values (p_clinic, eq, r.installation, r.domain, r.label, r.provider, r.months, current_date) returning id into c;
    insert into regulatory_check_results (clinic_id, check_id, done_on, result, provider, observations, certificate_ref)
    values (p_clinic, c, current_date - r.ago, r.result, r.provider,
      case r.result when 'reserves' then 'Signalisation de la zone contrôlée à compléter' when 'non_conforme' then 'Défaut du système de parachute : mise à l''arrêt jusqu''à réparation' end,
      'RAP-' || left(md5(c::text), 6));
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_regulatory(uuid) from public, anon, authenticated;
grant execute on function seed_demo_regulatory(uuid) to service_role;
select seed_demo_regulatory(id) from clinics where is_demo;
