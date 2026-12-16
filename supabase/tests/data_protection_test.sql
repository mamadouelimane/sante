-- Recette de la protection des données : archivage du dossier patient, copies de sauvegarde, alerte, habilitations, clés.
begin;
insert into clinics(id, name) values ('00316000-0000-4000-8000-000000000001', 'Recette protection');
insert into auth.users(id, email) values
  ('00316000-0000-4000-8000-000000000002', 'admin.protection@example.invalid'),
  ('00316000-0000-4000-8000-000000000003', 'caisse.protection@example.invalid');
insert into profiles(id, clinic_id, role, full_name) values
  ('00316000-0000-4000-8000-000000000002', '00316000-0000-4000-8000-000000000001', 'admin', 'Administrateur de recette'),
  ('00316000-0000-4000-8000-000000000003', '00316000-0000-4000-8000-000000000001', 'caisse', 'Caisse de recette');
insert into patients(id, clinic_id, first_name, last_name, sex, birth_date, created_at) values
  ('00316000-0000-4000-8000-000000000010', '00316000-0000-4000-8000-000000000001', 'Ancien', 'Dossier', 'M', '1960-01-01', now() - interval '5 years'),
  ('00316000-0000-4000-8000-000000000011', '00316000-0000-4000-8000-000000000001', 'Récent', 'Dossier', 'F', '1990-01-01', now() - interval '5 years');
insert into opd_visits(clinic_id, patient_id, visit_date, queue_number, status) values
  ('00316000-0000-4000-8000-000000000001', '00316000-0000-4000-8000-000000000011', current_date - 30, 1, 'terminee');
insert into data_protection_settings(clinic_id, inactive_years, record_retention_years, backup_max_age_hours)
  values ('00316000-0000-4000-8000-000000000001', 3, 20, 24);
insert into backup_runs(clinic_id, kind, ok, total_rows, sha256, backup_created_at, created_at)
  values ('00316000-0000-4000-8000-000000000001', 'sauvegarde', true, 10, repeat('a', 64), now() - interval '3 days', now() - interval '3 days');

-- surveillance des sauvegardes (tâche du matin, sans utilisateur) : une seule alerte par jour
select backup_watch(); select backup_watch();
do $$ begin
  if (select count(*) from notifications where clinic_id = '00316000-0000-4000-8000-000000000001' and title = 'Sauvegarde en retard') <> 1 then
    raise exception 'Alerte de sauvegarde absente ou répétée';
  end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00316000-0000-4000-8000-000000000002', true);
do $$
declare old uuid := '00316000-0000-4000-8000-000000000010'; rec uuid := '00316000-0000-4000-8000-000000000011'; rv uuid; s jsonb;
begin
  -- archivage : seul le dossier sans activité depuis 3 ans
  if archive_inactive_records(null) <> 1 then raise exception 'Archivage des dossiers inactifs incorrect'; end if;
  if (select status || '|' || reason from patient_record_archives where patient_id = old) is distinct from 'archive|inactivite'
     or exists (select 1 from patient_record_archives where patient_id = rec) then raise exception 'Mauvais dossiers archivés'; end if;
  if (select retention_until from patient_record_archives where patient_id = old) <> (select last_activity + interval '20 years' from patient_record_archives where patient_id = old)::date then
    raise exception 'Terme de conservation mal calculé';
  end if;
  begin
    perform patient_record_action(old, 'prolonge', '', 5);
    raise exception 'Prolongation sans motif acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Motif de la prolongation obligatoire' then raise; end if;
  end;
  perform patient_record_action(old, 'gel', 'Contentieux', null);
  if not (select legal_hold from patient_record_archives where patient_id = old) then raise exception 'Gel non enregistré'; end if;
  -- retour du patient : réactivation automatique
  insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, status)
    values ('00316000-0000-4000-8000-000000000001', old, '00316000-0000-4000-8000-000000000002', now() + interval '1 day', now() + interval '1 day 20 minutes', 'prevu');
  if (select status from patient_record_archives where patient_id = old) <> 'reactive'
     or (select count(*) from patient_record_events where patient_id = old and action = 'reactive') <> 1 then raise exception 'Réactivation automatique absente'; end if;

  -- copie complète du dossier : motif obligatoire, toutes les tables du patient, tracée
  begin
    perform patient_record_export(rec, '');
    raise exception 'Export sans motif accepté' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm not like 'Motif de l''export obligatoire%' then raise; end if;
  end;
  s := patient_record_export(rec, 'Demande du patient');
  if s->'data'->'patient'->>'id' <> rec::text or jsonb_array_length(s->'data'->'opd_visits') <> 1 then raise exception 'Copie du dossier incomplète : %', s; end if;
  if not exists (select 1 from patient_record_events where patient_id = rec and action = 'export') then raise exception 'Export non tracé'; end if;

  -- copies : règle 3-2-1
  insert into backup_copies(backup_sha256, backup_date, medium, location, offsite, offline) values
    (repeat('a', 64), current_date, 'serveur', 'Serveur', false, false), (repeat('a', 64), current_date, 'disque_externe', 'Coffre', false, true);
  s := backup_status();
  if (s->>'copies')::int <> 2 or (s->>'offsite')::int <> 0 then raise exception 'État des copies incorrect : %', s; end if;
  insert into backup_copies(backup_sha256, backup_date, medium, location, offsite) values (repeat('a', 64), current_date, 'nuage', 'Hébergeur', true);
  s := backup_status();
  if (s->>'copies')::int <> 3 or (s->>'media')::int <> 3 or (s->>'offsite')::int <> 1 then raise exception 'Règle 3-2-1 non reconnue : %', s; end if;

  -- revue des habilitations
  rv := open_access_review();
  if (select count(*) from access_review_items where review_id = rv) <> 2 then raise exception 'Revue incomplète'; end if;
  if not exists (select 1 from access_review_items where review_id = rv and profile_id = auth.uid() and 'sans_double_auth' = any(flags)) then raise exception 'Administrateur sans double authentification non signalé'; end if;
  begin
    perform decide_access_review(rv, auth.uid(), 'desactive', 'Essai');
    raise exception 'Désactivation de son propre compte acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Vous ne pouvez pas désactiver votre propre compte' then raise; end if;
  end;
  begin
    perform close_access_review(rv, null);
    raise exception 'Clôture avec des comptes non examinés' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Des comptes restent à examiner' then raise; end if;
  end;
  perform decide_access_review(rv, '00316000-0000-4000-8000-000000000003', 'desactive', 'Départ');
  perform decide_access_review(rv, auth.uid(), 'maintenu', null);
  perform close_access_review(rv, 'Revue annuelle');
  if (select active from profiles where id = '00316000-0000-4000-8000-000000000003') then raise exception 'Compte non désactivé'; end if;

  -- registre des clés : jamais de valeur
  begin
    insert into security_keys(name, purpose, location, custodians) values ('Clé', 'Essai', 'aGVsbG8gd29ybGQgdGhpcyBpcyBhIHNlY3JldCBrZXkgdmFsdWU=', 'Informatique');
    raise exception 'Valeur de clé acceptée' using errcode = '23514';
  exception when check_violation then null;
  end;
end $$;

reset role;
update profiles set active = true where id = '00316000-0000-4000-8000-000000000003';
set local role authenticated;
-- la caisse ne voit ni les copies, ni les clés, et ne peut pas archiver
select set_config('request.jwt.claim.sub', '00316000-0000-4000-8000-000000000003', true);
do $$ begin
  if (select count(*) from backup_copies) <> 0 or (select count(*) from security_keys) <> 0 then raise exception 'Données de sécurité visibles par la caisse'; end if;
  begin
    perform patient_record_export('00316000-0000-4000-8000-000000000011', 'Essai');
    raise exception 'Export accepté pour la caisse' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Réservé aux archives et à l''administrateur' then raise; end if;
  end;
  begin
    perform archive_inactive_records(null);
    raise exception 'Archivage accepté pour la caisse' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Réservé aux archives et à l''administrateur' then raise; end if;
  end;
end $$;
rollback;
