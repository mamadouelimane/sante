-- Lot TEC6 : matériovigilance. Incidents mettant en cause un dispositif médical (équipement du parc ou dispositif
-- à usage unique), suivi jusqu'à la déclaration à l'autorité compétente ; alertes et rappels des fabricants
-- rapprochés du parc, avec la mesure prise pour chaque équipement concerné. Rejouable.
create table if not exists device_incidents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text,
  equipment_id uuid references equipment(id) on delete set null,
  device_name text,
  manufacturer text,
  lot_number text,
  occurred_at timestamptz not null,
  location text,
  description text not null check (length(trim(description)) >= 10),
  consequence text not null check (consequence in ('aucune','sans_gravite','grave','deces')),
  patient_involved boolean not null default false,
  device_withdrawn boolean not null default false,
  status text not null default 'declare' check (status in ('declare','en_analyse','declare_autorite','clos')),
  analysis text,
  authority_declared_on date,
  authority_reference text,
  reported_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (equipment_id is not null or length(trim(coalesce(device_name, ''))) >= 2),
  check (status <> 'declare_autorite' or authority_declared_on is not null)
);
create table if not exists device_recalls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  manufacturer text not null,
  model text not null check (length(trim(model)) >= 2),
  reference text,
  title text not null,
  issued_on date not null,
  action_required text not null,
  source text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists device_recall_actions (
  recall_id uuid not null references device_recalls(id) on delete cascade,
  equipment_id uuid not null references equipment(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  done_on date not null,
  action text not null check (length(trim(action)) >= 3),
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  primary key (recall_id, equipment_id)
);
do $$ declare t text; begin
  foreach t in array array['device_incidents','device_recalls','device_recall_actions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''qualite''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Déclaration par tout soignant ou technicien : numéro, retrait éventuel de l'équipement, alerte qualité et technique.
drop function if exists declare_device_incident(jsonb);
create or replace function declare_device_incident(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare c uuid := (select current_clinic_id()); v_id uuid; v_num text; e equipment; u uuid; withdraw boolean := coalesce((p->>'device_withdrawn')::boolean, false); lvl text;
begin
  if not has_role('admin','technique','qualite','medecin','infirmier','pharmacie','labo','imagerie') then raise exception 'Non autorisé'; end if;
  if nullif(p->>'equipment_id', '') is not null then
    select * into e from equipment where equipment.id = (p->>'equipment_id')::uuid and equipment.clinic_id = c;
    if e.id is null then raise exception 'Équipement introuvable'; end if;
  end if;
  insert into device_incidents (clinic_id, number, equipment_id, device_name, manufacturer, lot_number, occurred_at, location, description, consequence, patient_involved, device_withdrawn)
  values (c, 'MV' || to_char(now(), 'YY') || '-' || lpad(next_counter(c, 'materiovigilance')::text, 4, '0'), e.id, nullif(trim(p->>'device_name'), ''), nullif(trim(p->>'manufacturer'), ''),
    nullif(trim(p->>'lot_number'), ''), coalesce(nullif(p->>'occurred_at', '')::timestamptz, now()), coalesce(nullif(trim(p->>'location'), ''), e.location), p->>'description',
    p->>'consequence', coalesce((p->>'patient_involved')::boolean, false), withdraw)
  returning device_incidents.id, device_incidents.number into v_id, v_num;
  if withdraw and e.id is not null and e.status in ('en_service','en_maintenance','en_panne') then update equipment set status = 'hors_service' where equipment.id = e.id; end if;
  lvl := case when p->>'consequence' in ('grave','deces') then 'critical' else 'warn' end;
  for u in select pr.id from profiles pr where pr.clinic_id = c and pr.active and pr.role in ('qualite','technique') and pr.id is distinct from auth.uid() loop
    insert into notifications (clinic_id, user_id, level, title, body, link)
    values (c, u, lvl, 'Incident de matériovigilance', coalesce(e.name, p->>'device_name') || ' : ' || left(p->>'description', 160), '/maintenance/materiovigilance');
  end loop;
  return v_num;
end $$;
grant execute on function declare_device_incident(jsonb) to authenticated;

-- Démonstration : un dispositif identifié par sa marque et son modèle, un rappel fabricant et deux incidents.
create or replace function seed_demo_vigilance(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare e uuid; r uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from device_recalls where clinic_id = p_clinic) then return 0; end if;
  update equipment set brand = coalesce(brand, 'CardioMed'), model = coalesce(model, 'DefiPro 300') where clinic_id = p_clinic and name like 'Défibrillateur%';
  update equipment set brand = coalesce(brand, 'NeoCare'), model = coalesce(model, 'Incu 2000') where clinic_id = p_clinic and name like 'Couveuse%';
  insert into device_recalls (clinic_id, manufacturer, model, reference, title, issued_on, action_required, source)
  values (p_clinic, 'NeoCare', 'Incu 2000', 'FSN-2026-014', 'Risque de surchauffe du capteur de température cutanée', current_date - 20,
    'Vérifier la version du logiciel et installer la mise à jour 3.2 ; contrôler le capteur de chaque couveuse', 'Avis de sécurité du fabricant (fictif)') returning id into r;
  select id into e from equipment where clinic_id = p_clinic and name like 'Couveuse%' order by acquired_on limit 1;
  if e is not null then insert into device_recall_actions (recall_id, equipment_id, clinic_id, done_on, action) values (r, e, p_clinic, current_date - 15, 'Logiciel mis à jour en version 3.2, capteur contrôlé'); end if;
  select id into e from equipment where clinic_id = p_clinic and name like 'Défibrillateur%' limit 1;
  insert into device_incidents (clinic_id, number, equipment_id, occurred_at, location, description, consequence, patient_involved, status, analysis, authority_declared_on, authority_reference)
  values (p_clinic, 'MV' || to_char(now(), 'YY') || '-' || lpad(next_counter(p_clinic, 'materiovigilance')::text, 4, '0'), e, now() - interval '40 days', 'Urgences',
    'Message d''erreur de charge pendant un choc, délivré au second essai', 'sans_gravite', true, 'declare_autorite', 'Batterie en fin de vie : remplacée, contrôle de sécurité électrique conforme', current_date - 35, 'Déclaration fictive n° 2026-117');
  insert into device_incidents (clinic_id, number, device_name, manufacturer, lot_number, occurred_at, location, description, consequence, patient_involved, status)
  values (p_clinic, 'MV' || to_char(now(), 'YY') || '-' || lpad(next_counter(p_clinic, 'materiovigilance')::text, 4, '0'), 'Cathéter veineux périphérique 20G', 'Fabricant fictif', 'L2611-08', now() - interval '6 days', 'Médecine interne',
    'Rupture de l''ailette à la pose, sans conséquence pour le patient ; lot isolé à la pharmacie', 'aucune', true, 'en_analyse');
  return 3;
end $$;
revoke execute on function seed_demo_vigilance(uuid) from public, anon, authenticated;
grant execute on function seed_demo_vigilance(uuid) to service_role;
select seed_demo_vigilance(id) from clinics where is_demo;
