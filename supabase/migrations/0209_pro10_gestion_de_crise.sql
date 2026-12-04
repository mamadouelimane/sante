-- PRO10 : gestion de crise autour du plan blanc existant (mci_events) :
-- main courante de la cellule de crise, fiches réflexes par fonction, exercices et retours d'expérience,
-- matériel et stocks de crise vérifiés périodiquement. Contenus de démonstration indicatifs.

create table if not exists crisis_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  event_id uuid references mci_events(id) on delete cascade,
  drill_id uuid,
  at timestamptz not null default now(),
  kind text not null default 'info' check (kind in ('info', 'decision', 'action', 'alerte', 'communication')),
  entry text not null check (length(trim(entry)) > 0),
  author_id uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists crisis_log_event on crisis_log(event_id, at);

create table if not exists crisis_cards (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  crisis_kind text not null default 'afflux' check (crisis_kind in ('afflux', 'epidemie', 'incendie', 'coupure_energie', 'inondation', 'cyberattaque', 'autre')),
  role_name text not null check (length(trim(role_name)) > 0),
  title text not null check (length(trim(title)) > 0),
  steps text not null check (length(trim(steps)) > 0),
  phone text,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists crisis_drills (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  drill_date date not null,
  crisis_kind text not null default 'afflux' check (crisis_kind in ('afflux', 'epidemie', 'incendie', 'coupure_energie', 'inondation', 'cyberattaque', 'autre')),
  format text not null default 'sur_table' check (format in ('sur_table', 'simulation', 'grandeur_nature')),
  scenario text not null check (length(trim(scenario)) > 0),
  participants integer check (participants >= 0),
  recall_minutes integer check (recall_minutes >= 0),
  strengths text, improvements text,
  status text not null default 'prevu' check (status in ('prevu', 'realise', 'annule')),
  created_by uuid references profiles(id) default auth.uid(),
  created_at timestamptz not null default now()
);
alter table crisis_log drop constraint if exists crisis_log_drill_fk;
alter table crisis_log add constraint crisis_log_drill_fk foreign key (drill_id) references crisis_drills(id) on delete cascade;

create table if not exists crisis_supplies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  location text,
  quantity integer not null default 0 check (quantity >= 0),
  target integer not null default 0 check (target >= 0),
  expires_on date,
  checked_on date,
  check_every_days integer not null default 90 check (check_every_days between 1 and 730),
  notes text
);

do $$ declare t text; begin
  foreach t in array array['crisis_log', 'crisis_cards', 'crisis_drills', 'crisis_supplies'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_read', t);
    execute format('create policy %I on %I for select to authenticated using (clinic_id = (select current_clinic_id()))', t || '_read', t);
    execute format('grant select, insert, update, delete on %I to authenticated, service_role', t);
  end loop;
end $$;
-- main courante : toute personne mobilisée écrit ; personne ne réécrit l'historique
drop policy if exists crisis_log_insert on crisis_log;
create policy crisis_log_insert on crisis_log for insert to authenticated with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction', 'medecin', 'infirmier', 'accueil', 'qualite', 'technique', 'communication'));
revoke update, delete on crisis_log from authenticated;
do $$ declare t text; begin
  foreach t in array array['crisis_cards', 'crisis_drills', 'crisis_supplies'] loop
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''qualite'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'', ''direction'', ''qualite''))', t || '_write', t);
  end loop;
end $$;
-- la vérification du matériel est aussi faite par les soignants et la technique
drop policy if exists crisis_supplies_check on crisis_supplies;
create policy crisis_supplies_check on crisis_supplies for update to authenticated
  using (clinic_id = (select current_clinic_id()) and has_role('infirmier', 'technique', 'pharmacie'))
  with check (clinic_id = (select current_clinic_id()) and has_role('infirmier', 'technique', 'pharmacie'));

create or replace function seed_demo_crisis(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from crisis_cards where clinic_id = p_clinic) then return 0; end if;
  insert into crisis_cards(clinic_id, crisis_kind, role_name, title, steps, sort) values
    (p_clinic, 'afflux', 'Directeur de crise', 'Déclencher et piloter', E'Confirmer l''alerte et déclencher le plan blanc\nRéunir la cellule de crise en salle de réunion\nDésigner un responsable de la main courante\nInformer l''autorité sanitaire\nFaire le point toutes les heures', 1),
    (p_clinic, 'afflux', 'Médecin régulateur des urgences', 'Trier et orienter', E'Installer la zone de tri à l''entrée des urgences\nTrier selon les catégories (UA, UR, impliqués)\nOrienter vers le bloc, la réanimation ou les unités', 2),
    (p_clinic, 'afflux', 'Cadre de santé de garde', 'Libérer des lits', E'Recenser les lits libres\nOrganiser les sorties anticipées\nRappeler le personnel selon la liste', 3),
    (p_clinic, 'afflux', 'Accueil et admissions', 'Identifier les victimes', E'Attribuer une identité provisoire à chaque victime\nTenir la liste des victimes à jour\nOrienter les familles vers l''espace d''accueil', 4),
    (p_clinic, 'incendie', 'Agent de sécurité', 'Premier intervenant', E'Donner l''alerte et appeler les sapeurs-pompiers (18)\nAttaquer le feu si possible avec l''extincteur adapté\nGuider l''évacuation horizontale\nAccueillir les secours', 5),
    (p_clinic, 'coupure_energie', 'Service technique', 'Coupure électrique', E'Vérifier le démarrage du groupe électrogène\nContrôler les équipements vitaux (réanimation, bloc)\nSuivre le niveau de gasoil', 6);
  insert into crisis_drills(clinic_id, drill_date, crisis_kind, format, scenario, participants, recall_minutes, strengths, improvements, status) values
    (p_clinic, current_date - 120, 'afflux', 'simulation', 'Accident d''autocar sur la route nationale, 25 victimes (exercice de démonstration)', 42, 35, 'Tri rapide, bonne coordination avec le SAMU', 'Liste de rappel du personnel à mettre à jour ; signalétique de la zone de tri', 'realise'),
    (p_clinic, current_date - 40, 'incendie', 'grandeur_nature', 'Départ de feu en lingerie, évacuation du bâtiment B', 18, null, 'Évacuation en 6 minutes', 'Deux extincteurs à recharger', 'realise'),
    (p_clinic, current_date + 45, 'epidemie', 'sur_table', 'Afflux de cas de fièvre hémorragique suspectée', null, null, null, null, 'prevu');
  insert into crisis_log(clinic_id, drill_id, at, kind, entry) select p_clinic, d.id, d.drill_date + time '09:00', 'decision', 'Déclenchement de l''exercice par le directeur de crise' from crisis_drills d where d.clinic_id = p_clinic and d.status = 'realise';
  insert into crisis_supplies(clinic_id, name, location, quantity, target, expires_on, checked_on, check_every_days) values
    (p_clinic, 'Fiches de tri et bracelets d''identification provisoire', 'Urgences, armoire de crise', 120, 200, null, current_date - 30, 90),
    (p_clinic, 'Brancards pliants', 'Garage SAMU', 8, 10, null, current_date - 100, 90),
    (p_clinic, 'Lots de pansements compressifs', 'Urgences, armoire de crise', 60, 50, current_date + 200, current_date - 20, 90),
    (p_clinic, 'Solutés de remplissage', 'Pharmacie, réserve de crise', 80, 100, current_date + 25, current_date - 10, 60),
    (p_clinic, 'Gilets de fonction (directeur, régulateur, tri)', 'Bureau de la direction', 6, 6, null, current_date - 200, 180);
  return 1;
end $$;
revoke execute on function seed_demo_crisis(uuid) from public, anon, authenticated;
grant execute on function seed_demo_crisis(uuid) to service_role;
select seed_demo_crisis(id) from clinics where is_demo;
