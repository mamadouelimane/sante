-- Imagerie approfondie : radiographie et IRM.
--  * Radiographie : clichés réalisés et rejetés (motif), paramètres d'exposition, taux de rejet par appareil, manipulateur et motif.
--  * IRM et scanner : bibliothèque de protocoles (séquences et durées) appliquée en un clic à la demande.
--  * Comptes rendus : modèles structurés par examen (technique, résultats, conclusion).
--  * IRM : registre des implants du patient (statut IRM et conditions d'utilisation), cumul des injections de gadolinium,
--    relevés de l'aimant (hélium, tête froide, bouton d'arrêt d'urgence) avec seuil d'alerte réglable.
-- Aucun seuil ni protocole officiel n'est imposé : seuils vides par défaut, protocoles et modèles de démonstration indicatifs.
-- Aucune colonne ajoutée à imaging_orders (table scellée par le registre d'intégrité).

create table if not exists imaging_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  reject_target_pct numeric check (reject_target_pct is null or reject_target_pct between 0 and 100),
  helium_alert_pct numeric check (helium_alert_pct is null or helium_alert_pct between 0 and 100),
  updated_at timestamptz not null default now()
);

create table if not exists xray_acquisitions (
  order_id uuid primary key references imaging_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  device_id uuid references imaging_devices(id) on delete set null,
  images_count int not null check (images_count between 1 and 200),
  rejected_count int not null default 0 check (rejected_count >= 0),
  reject_reasons text[] not null default '{}',
  kv numeric check (kv is null or kv between 20 and 160),
  mas numeric check (mas is null or mas between 0.1 and 1000),
  technician_id uuid references profiles(id) on delete set null default auth.uid(),
  recorded_at timestamptz not null default now(),
  check (rejected_count < images_count),
  check (rejected_count = 0 or cardinality(reject_reasons) > 0),
  check (reject_reasons <@ array['positionnement', 'mouvement', 'sous_exposition', 'sur_exposition', 'artefact', 'collimation', 'mauvaise_incidence', 'identification', 'panne']::text[])
);
create index if not exists xray_acq_clinic on xray_acquisitions (clinic_id, recorded_at);

create table if not exists imaging_protocols (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  modality text not null check (modality in ('irm', 'scanner')),
  name text not null check (length(trim(name)) >= 3),
  region text,
  indication text,
  field text check (field is null or field in ('1,5 T', '3 T', 'tous')),
  sequences jsonb not null default '[]',          -- [{ "name": "T2 FLAIR axial", "min": 4 }]
  contrast text not null default 'aucun' check (contrast in ('aucun', 'gadolinium', 'iode', 'selon_indication')),
  notes text,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, modality, name)
);

create table if not exists imaging_report_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  modality text not null check (modality in ('radiographie', 'scanner', 'irm', 'echographie', 'mammographie')),
  name text not null check (length(trim(name)) >= 3),
  technique text,
  findings text not null,
  conclusion text not null,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, modality, name)
);

create table if not exists patient_implants (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  kind text not null check (kind in ('stimulateur', 'defibrillateur', 'neurostimulateur', 'implant_cochleaire', 'valve_cardiaque', 'stent', 'clip_anevrisme',
                                      'prothese_articulaire', 'materiel_osteosynthese', 'pompe', 'eclats_metalliques', 'autre')),
  label text not null check (length(trim(label)) >= 2),
  mr_status text not null check (mr_status in ('mr_safe', 'mr_conditionnel', 'mr_dangereux', 'inconnu')),
  conditions text,
  implanted_on date,
  card_seen boolean not null default false,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (mr_status <> 'mr_conditionnel' or length(trim(coalesce(conditions, ''))) >= 3)
);
create index if not exists patient_implants_patient on patient_implants (patient_id) where active;

create table if not exists mri_magnet_logs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  device_id uuid not null references imaging_devices(id) on delete cascade,
  logged_at timestamptz not null default now(),
  helium_pct numeric not null check (helium_pct between 0 and 100),
  cold_head_ok boolean not null default true,
  room_temp numeric check (room_temp is null or room_temp between 5 and 40),
  humidity_pct numeric check (humidity_pct is null or humidity_pct between 0 and 100),
  quench_button_checked boolean not null default false,
  note text,
  logged_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists mri_magnet_logs_dev on mri_magnet_logs (device_id, logged_at desc);

-- droits : lecture par l'établissement ; écriture par l'imagerie et les radiologues ; implants lus par les soignants seulement
do $$ declare t text; begin
  foreach t in array array['imaging_settings', 'xray_acquisitions', 'imaging_protocols', 'imaging_report_templates', 'mri_magnet_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''imagerie'',''medecin'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''imagerie'',''medecin''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
alter table patient_implants enable row level security;
drop policy if exists patient_implants_select on patient_implants;
drop policy if exists patient_implants_write on patient_implants;
create policy patient_implants_select on patient_implants for select using (clinic_id = (select current_clinic_id()) and has_role('admin', 'imagerie', 'medecin', 'infirmier'));
create policy patient_implants_write on patient_implants for all using (clinic_id = (select current_clinic_id()) and has_role('admin', 'imagerie', 'medecin', 'infirmier'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'imagerie', 'medecin', 'infirmier'));
grant select, insert, update on patient_implants to authenticated;
grant all on patient_implants to service_role;
-- les seuils sont l'affaire de l'administrateur
drop policy if exists imaging_settings_write on imaging_settings;
create policy imaging_settings_write on imaging_settings for all using (clinic_id = (select current_clinic_id()) and has_role('admin'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin'));

-- clichés : uniquement sur une radiographie ou une mammographie réalisée ; l'appareil est repris de l'examen
create or replace function xray_acquisitions_before() returns trigger language plpgsql security definer set search_path = public as $$
declare o imaging_orders;
begin
  select * into o from imaging_orders where id = new.order_id;
  if o.id is null or o.clinic_id <> new.clinic_id then raise exception 'Examen introuvable'; end if;
  if o.modality not in ('radiographie', 'mammographie') then raise exception 'Le relevé des clichés concerne la radiographie et la mammographie'; end if;
  if o.status not in ('realisee', 'validee') then raise exception 'Enregistrez les clichés une fois l''examen réalisé'; end if;
  new.device_id := coalesce(new.device_id, o.device_id);
  new.reject_reasons := array(select distinct unnest(new.reject_reasons) order by 1);
  return new;
end $$;
drop trigger if exists xray_acquisitions_before on xray_acquisitions;
create trigger xray_acquisitions_before before insert or update on xray_acquisitions for each row execute function xray_acquisitions_before();

-- relevé de l'aimant : seulement sur un appareil d'IRM ; alerte si l'hélium passe sous le seuil de l'établissement
create or replace function mri_magnet_logs_before() returns trigger language plpgsql security definer set search_path = public as $$
declare d imaging_devices; s numeric;
begin
  select * into d from imaging_devices where id = new.device_id;
  if d.id is null or d.clinic_id <> new.clinic_id or d.modality <> 'irm' then raise exception 'Choisissez un appareil d''IRM de l''établissement'; end if;
  select helium_alert_pct into s from imaging_settings where clinic_id = new.clinic_id;
  if (s is not null and new.helium_pct < s) or not new.cold_head_ok then
    perform notify_staff(new.clinic_id, array['admin', 'imagerie']::staff_role[], 'critical', 'IRM : ' || d.name || ' — aimant à surveiller',
      case when not new.cold_head_ok then 'Tête froide en défaut. ' else '' end || 'Hélium ' || replace(new.helium_pct::text, '.', ',') || ' %' ||
      case when s is not null then ' (seuil ' || replace(s::text, '.', ',') || ' %)' else '' end || '. Prévenir le constructeur.', '/imagerie/irm', null, null);
  end if;
  return new;
end $$;
drop trigger if exists mri_magnet_logs_before on mri_magnet_logs;
create trigger mri_magnet_logs_before before insert on mri_magnet_logs for each row execute function mri_magnet_logs_before();

-- protocole de la bibliothèque appliqué à une demande : texte du protocole et durée du créneau
create or replace function apply_imaging_protocol(p_order uuid, p_protocol uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o imaging_orders; pr imaging_protocols; txt text; mins int;
begin
  if not has_role('admin', 'medecin') then raise exception 'Le protocole est fixé par le radiologue'; end if;
  select * into o from imaging_orders where id = p_order and clinic_id = (select current_clinic_id());
  select * into pr from imaging_protocols where id = p_protocol and clinic_id = (select current_clinic_id()) and active;
  if o.id is null or pr.id is null then raise exception 'Demande ou protocole introuvable'; end if;
  if o.modality <> pr.modality then raise exception 'Ce protocole concerne une autre modalité'; end if;
  if o.status not in ('demandee', 'planifiee') then raise exception 'Le protocole se fixe avant l''examen'; end if;
  select string_agg((s ->> 'name') || coalesce(' (' || (s ->> 'min') || ' min)', ''), ', ' order by ord), coalesce(sum((s ->> 'min')::int), 0)
    into txt, mins from jsonb_array_elements(pr.sequences) with ordinality as x(s, ord);
  txt := pr.name || coalesce(' · ' || pr.field, '') || E'\n' || coalesce(txt, '') ||
    case pr.contrast when 'gadolinium' then E'\nInjection de gadolinium.' when 'iode' then E'\nInjection de produit iodé.' when 'selon_indication' then E'\nInjection selon l''indication.' else '' end ||
    coalesce(E'\n' || pr.notes, '');
  update imaging_orders set protocol = txt, protocoled_by = auth.uid(), protocoled_at = now(),
    duration_min = case when mins > 0 then least(240, greatest(5, mins + 10)) else duration_min end
  where id = p_order;
end $$;
revoke execute on function apply_imaging_protocol(uuid, uuid) from public, anon;
grant execute on function apply_imaging_protocol(uuid, uuid) to authenticated;

-- qualité des clichés sur une période : global, par appareil, par manipulateur, par motif
create or replace function xray_reject_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (
    select x.*, coalesce(d.name, 'Sans appareil') dev, coalesce(pr.full_name, '—') tech
    from xray_acquisitions x left join imaging_devices d on d.id = x.device_id left join profiles pr on pr.id = x.technician_id
    where x.clinic_id = (select current_clinic_id()) and x.recorded_at >= p_from and x.recorded_at < p_to + 1
  )
  select jsonb_build_object(
    'exams', (select count(*) from a),
    'images', (select coalesce(sum(images_count), 0) from a),
    'rejected', (select coalesce(sum(rejected_count), 0) from a),
    'by_device', (select coalesce(jsonb_agg(r order by r->>'name'), '[]') from (select jsonb_build_object('name', dev, 'images', sum(images_count), 'rejected', sum(rejected_count)) r from a group by dev) z),
    'by_tech', (select coalesce(jsonb_agg(r order by r->>'name'), '[]') from (select jsonb_build_object('name', tech, 'images', sum(images_count), 'rejected', sum(rejected_count)) r from a group by tech) z),
    'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'exams', n) order by n desc), '[]') from (select unnest(reject_reasons) reason, count(*) n from a group by 1) z)
  );
$$;
revoke execute on function xray_reject_stats(date, date) from public, anon;
grant execute on function xray_reject_stats(date, date) to authenticated;

-- ---------------------------------------------------------------- démonstration
create or replace function seed_demo_imaging_more(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n int := 0; dev uuid; d record; r record; i int; tech uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from imaging_protocols where clinic_id = p_clinic) then return 0; end if;
  insert into imaging_protocols(clinic_id, modality, name, region, indication, field, sequences, contrast, notes) values
    (p_clinic, 'irm', 'Encéphale standard', 'Encéphale', 'Céphalées atypiques, épilepsie, bilan neurologique', 'tous',
     '[{"name":"T1 sagittal","min":3},{"name":"T2 axial","min":3},{"name":"FLAIR axial","min":4},{"name":"Diffusion","min":2},{"name":"T2* ou SWI","min":4}]', 'selon_indication', 'Exemple de démonstration, à adapter par le radiologue.'),
    (p_clinic, 'irm', 'Encéphale avec injection', 'Encéphale', 'Tumeur, infection, sclérose en plaques', 'tous',
     '[{"name":"T1 sagittal","min":3},{"name":"T2 axial","min":3},{"name":"FLAIR 3D","min":5},{"name":"Diffusion","min":2},{"name":"T1 3D après gadolinium","min":5}]', 'gadolinium', 'Exemple de démonstration, à adapter par le radiologue.'),
    (p_clinic, 'irm', 'Genou', 'Genou', 'Traumatisme, lésion méniscale ou ligamentaire', 'tous',
     '[{"name":"DP fat-sat sagittal","min":4},{"name":"DP fat-sat coronal","min":4},{"name":"DP fat-sat axial","min":4},{"name":"T1 sagittal","min":3}]', 'aucun', 'Exemple de démonstration.'),
    (p_clinic, 'irm', 'Rachis lombaire', 'Rachis lombaire', 'Lombosciatique, canal lombaire étroit', 'tous',
     '[{"name":"T1 sagittal","min":3},{"name":"T2 sagittal","min":3},{"name":"STIR sagittal","min":4},{"name":"T2 axial","min":5}]', 'aucun', 'Exemple de démonstration.'),
    (p_clinic, 'scanner', 'Thorax sans injection', 'Thorax', 'Bilan pulmonaire, suivi de nodule', null, '[{"name":"Acquisition hélicoïdale basse dose","min":5}]', 'aucun', 'Exemple de démonstration.'),
    (p_clinic, 'scanner', 'Abdomen et pelvis, temps portal', 'Abdomen', 'Douleur abdominale, bilan d''extension', null, '[{"name":"Acquisition portale","min":10}]', 'iode', 'Exemple de démonstration.');
  insert into imaging_report_templates(clinic_id, modality, name, technique, findings, conclusion) values
    (p_clinic, 'radiographie', 'Thorax de face normal', 'Radiographie thoracique de face, debout, en inspiration.',
     'Parenchyme pulmonaire sans opacité ni nodule visible. Culs-de-sac pleuraux libres. Médiastin de taille normale. Index cardiothoracique inférieur à 0,5. Cadre osseux sans anomalie.',
     'Radiographie thoracique sans anomalie.'),
    (p_clinic, 'radiographie', 'Genou face et profil', 'Genou face en charge et profil.',
     'Interlignes fémoro-tibiaux conservés. Pas de lésion osseuse traumatique visible. Pas d''épanchement intra-articulaire décelable. Rotule centrée.',
     'Pas d''anomalie radiologique du genou.'),
    (p_clinic, 'irm', 'Encéphale normal', 'IRM encéphalique : T1, T2, FLAIR, diffusion, T2*.',
     'Pas d''anomalie de signal du parenchyme cérébral. Pas de restriction de la diffusion. Système ventriculaire de taille normale, médian. Pas de lésion hémorragique. Pas de processus expansif.',
     'IRM encéphalique sans anomalie.'),
    (p_clinic, 'irm', 'Genou', 'IRM du genou : séquences DP fat-sat dans les trois plans, T1 sagittal.',
     'Ménisques : pas d''hypersignal atteignant la surface articulaire. Ligaments croisés et collatéraux continus. Cartilage d''épaisseur et de signal normaux. Pas d''épanchement significatif. Pas d''œdème osseux.',
     'IRM du genou sans lésion méniscale ni ligamentaire.'),
    (p_clinic, 'irm', 'Rachis lombaire', 'IRM du rachis lombaire : T1, T2 et STIR sagittaux, T2 axial.',
     'Alignement conservé. Disques intervertébraux : préciser étage par étage la hauteur, le signal et un éventuel débord. Canal rachidien et foramens : préciser. Cône médullaire de signal normal.',
     'Préciser l''étage et le retentissement radiculaire.'),
    (p_clinic, 'scanner', 'Thorax normal', 'Scanner thoracique sans injection, coupes fines.',
     'Pas de nodule ni de condensation pulmonaire. Pas d''épanchement pleural ni péricardique. Pas d''adénomégalie médiastinale.',
     'Scanner thoracique sans anomalie.');
  n := n + 12;
  -- clichés des radiographies déjà réalisées
  select id into tech from profiles where clinic_id = p_clinic and role = 'imagerie' limit 1;
  for r in select o.id, o.created_at, row_number() over (order by o.created_at) k from imaging_orders o
           where o.clinic_id = p_clinic and o.modality in ('radiographie', 'mammographie') and o.status in ('realisee', 'validee') order by o.created_at desc limit 120 loop
    i := (r.k % 13)::int;
    insert into xray_acquisitions(order_id, clinic_id, images_count, rejected_count, reject_reasons, kv, mas, technician_id, recorded_at)
      values (r.id, p_clinic, 2 + (r.k % 3)::int, case when i in (0, 5) then 1 else 0 end,
              case i when 0 then array['positionnement'] when 5 then array[(array['mouvement', 'sous_exposition', 'collimation'])[1 + (r.k % 3)::int]] else '{}' end,
              110 - (r.k % 4) * 15, 2 + (r.k % 5), tech, r.created_at + interval '30 minutes')
      on conflict do nothing;
    n := n + 1;
  end loop;
  -- relevés de l'aimant sur trente jours
  for dev in select id from imaging_devices where clinic_id = p_clinic and modality = 'irm' and active loop
    for i in 0..29 loop
      insert into mri_magnet_logs(clinic_id, device_id, logged_at, helium_pct, cold_head_ok, room_temp, humidity_pct, quench_button_checked, logged_by)
        values (p_clinic, dev, date_trunc('day', now()) - (i || ' days')::interval + interval '7 hours 30 minutes', round(78 - i * 0.05 + (i % 3) * 0.1, 1), true, 20 + (i % 3), 45 + (i % 7), i % 7 = 0, tech);
    end loop;
    n := n + 30;
  end loop;
  -- quelques implants déclarés chez des patients ayant eu une IRM
  for d in select z.patient_id, row_number() over (order by z.patient_id) k from (select distinct o.patient_id from imaging_orders o where o.clinic_id = p_clinic and o.modality = 'irm') z limit 3 loop
    insert into patient_implants(clinic_id, patient_id, kind, label, mr_status, conditions, implanted_on, card_seen)
    values (p_clinic, d.patient_id, (array['prothese_articulaire', 'stimulateur', 'materiel_osteosynthese'])[d.k],
            (array['Prothèse totale de hanche droite', 'Stimulateur cardiaque double chambre', 'Plaque vissée du radius gauche'])[d.k],
            (array['mr_safe', 'mr_conditionnel', 'mr_safe'])[d.k], case when d.k = 2 then '1,5 T uniquement, mode IRM programmé par le cardiologue (exemple de démonstration)' end,
            current_date - (d.k * 400)::int, d.k = 2);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_imaging_more(uuid) from public, anon, authenticated;
grant execute on function seed_demo_imaging_more(uuid) to service_role;
select seed_demo_imaging_more(id) from clinics where is_demo;

-- prepare_demo_day (0219) : l'établissement courant calculé une seule fois, comme partout ailleurs
do $$ begin
  -- et les demandes de laboratoire du jour restent datées du jour, même juste après minuit
  execute replace(replace(pg_get_functiondef('prepare_demo_day(uuid, boolean)'::regprocedure), '= current_clinic_id()', '= (select current_clinic_id())'),
    'now() - ((i * 20) || '' minutes'')::interval)', 'greatest(now() - ((i * 20) || '' minutes'')::interval, d0))');
end $$;
