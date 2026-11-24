-- Données fictives des modules récents dans l'établissement de démonstration (lots 62 à 89).
-- Chaque opération passe par les fonctions métier, sous l'identité du compte de démonstration du rôle concerné,
-- comme dans l'application. Chaque section est indépendante : une erreur est notée et n'empêche pas les suivantes.
-- Réservé au serveur, et seulement pour un établissement marqué « démonstration ».

create or replace function seed_demo_modules(p_clinic uuid) returns text
language plpgsql security definer set search_path = public as $fn$
declare
  u jsonb := '{}';
  r record; r2 record; v uuid; v2 uuid; i int; k int; n int;
  rep text[] := '{}';
  t0 date := current_date;
  pats uuid[]; adms uuid[];
  acts uuid[]; docs uuid[];
  orgs text[] := array['Escherichia Coli', 'Klebsiella Pneumoniae', 'Staphylococcus Aureus', 'Pseudomonas Aeruginosa', 'Acinetobacter Baumannii', 'Salmonella Typhi'];
  spec text[] := array['urine', 'urine', 'sang', 'pus', 'sang', 'sang'];
  res jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Établissement de démonstration introuvable'; end if;
  if exists (select 1 from cancer_cases where clinic_id = p_clinic) then return 'déjà fait'; end if;
  perform setseed(0.2026);
  -- comptes de démonstration : demo@… (administrateur) et demo.<clé>@…
  for r in select id, coalesce(substring(email from '^demo\.([a-z0-9]+)@'), 'admin') k from profiles where clinic_id = p_clinic and email like 'demo%' loop
    u := u || jsonb_build_object(r.k, r.id);
  end loop;
  if u ? 'admin' is false then raise exception 'Comptes de démonstration introuvables'; end if;
  docs := array[(u->>'medecin1')::uuid, (u->>'medecin2')::uuid, (u->>'medecin3')::uuid];

  -- ================================================= référentiels, connecteurs, appareils
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'admin', 'role', 'authenticated')::text, true);
    perform seed_billable_acts();
    perform seed_shift_types();
    update clinics set facility_code = coalesce(facility_code, 'SN-DK-DEMO-01'), dhis2_org_unit = coalesce(dhis2_org_unit, 'DkDemoGrv01') where id = p_clinic;
    insert into national_connectors(clinic_id, kind, mode) select p_clinic, kk, 'simulation' from unnest(array['csu', 'registre_patients', 'sencsu', 'dhis2']) kk on conflict do nothing;
    insert into dhis2_mappings(clinic_id, indicator, data_element)
    select p_clinic, x, 'DE' || upper(substr(md5(x), 1, 9)) from unnest(array['consultations', 'nouveaux_patients', 'urgences', 'urgences_graves', 'admissions', 'sorties', 'deces', 'transferts', 'journees', 'ordonnances', 'examens']) x
    on conflict do nothing;
    insert into dhis2_submissions(clinic_id, period, mode, trigger, status, imported, conflicts)
    select p_clinic, to_char(date_trunc('month', t0) - make_interval(months => m), 'YYYYMM'), 'simulation', 'auto', 'accepte', 11, '[]' from generate_series(1, 2) m;
    insert into cost_settings(clinic_id) values (p_clinic) on conflict do nothing;
    insert into staff_devices(clinic_id, user_id, device_hash, label, status, first_seen, last_seen)
    select p_clinic, id, encode(sha256(convert_to(id::text || 'poste', 'UTF8')), 'hex'), (array['Chrome sur Windows', 'Chrome sur Android', 'Safari sur iPhone/iPad', 'Edge sur Windows'])[1 + (random() * 3)::int],
           'autorise', now() - interval '20 days', now() - make_interval(hours => (random() * 30)::int)
      from profiles where clinic_id = p_clinic on conflict do nothing;
    insert into command_settings(clinic_id) values (p_clinic) on conflict do nothing;
    rep := array_append(rep, 'référentiels');
  exception when others then rep := array_append(rep, 'référentiels : ' || sqlerrm); end;

  -- ================================================= constantes du jour et sorties prévues (patients à risque, centre de commande)
  begin
    select array_agg(id order by admitted_at) into adms from admissions where clinic_id = p_clinic and status = 'en_cours';
    for i in 1 .. coalesce(array_length(adms, 1), 0) loop
      insert into vitals(clinic_id, patient_id, admission_id, taken_at, sys, dia, hr, rr, spo2, temp, consciousness, taken_by)
      select p_clinic, a.patient_id, a.id, now() - make_interval(hours => case when i % 9 = 0 then 15 else 1 + (random() * 5)::int end),
             case when i % 11 = 0 then 88 else 110 + (random() * 25)::int end, 70 + (random() * 15)::int,
             case when i % 11 = 0 then 128 else 72 + (random() * 25)::int end, case when i % 11 = 0 then 27 else 14 + (random() * 6)::int end,
             case when i % 11 = 0 then 89 else 95 + (random() * 4)::int end, case when i % 11 = 0 then 39.4 else 36.6 + round((random() * 1.2)::numeric, 1) end, 'A', (u->>'infirmier')::uuid
        from admissions a where a.id = adms[i];
      update admissions set expected_discharge = case when i % 4 = 0 then t0 - 2 when i % 4 = 1 then t0 when i % 4 = 2 then t0 + 1 else t0 + 4 end where id = adms[i] and expected_discharge is null;
    end loop;
    rep := array_append(rep, 'constantes');
  exception when others then rep := array_append(rep, 'constantes : ' || sqlerrm); end;

  -- ================================================= actes réalisés (facturation des actes)
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    select array_agg(id) into acts from billable_acts where clinic_id = p_clinic and category in ('soins', 'autre');
    for i in 1 .. least(40, coalesce(array_length(adms, 1), 0) * 2) loop
      perform record_act((select patient_id from admissions where id = adms[1 + (i % array_length(adms, 1))]), acts[1 + (i % array_length(acts, 1))], 1 + (i % 2), adms[1 + (i % array_length(adms, 1))], null, null);
    end loop;
    rep := array_append(rep, 'actes');
  exception when others then rep := array_append(rep, 'actes : ' || sqlerrm); end;

  -- ================================================= réanimation, kinésithérapie, nutrition
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for r in select a.id, a.patient_id from admissions a join wards w on w.id = a.ward_id where a.clinic_id = p_clinic and a.status = 'en_cours' and w.kind = 'reanimation' limit 3 loop
      for k in 0 .. 11 loop
        perform add_icu_obs(r.id, now() - make_interval(hours => k * 2), jsonb_build_object('gcs_e', 3, 'gcs_v', 4, 'gcs_m', 6, 'rass', -1, 'sys', 105 + (random() * 20)::int, 'dia', 60 + (random() * 10)::int,
          'hr', 95 + (random() * 20)::int, 'spo2', 93 + (random() * 5)::int, 'temp', 37.5 + round((random())::numeric, 1), 'rr', 18 + (random() * 6)::int, 'vent_mode', case when k > 6 then 'vs_ai' else 'vni' end,
          'fio2', 40, 'peep', 6, 'glycemia', 1.2 + round((random() * 0.6)::numeric, 2), 'intake_ml', 150, 'urine_ml', 60 + (random() * 40)::int));
      end loop;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin1', 'role', 'authenticated')::text, true);
    for r in select a.id, a.patient_id, w.kind from admissions a join wards w on w.id = a.ward_id where a.clinic_id = p_clinic and a.status = 'en_cours' and w.kind in ('chirurgie', 'reanimation') limit 4 loop
      perform prescribe_kine(r.patient_id, r.id, case when r.kind = 'reanimation' then 'respiratoire' else 'post_operatoire' end,
        case when r.kind = 'reanimation' then 'Encombrement bronchique, sevrage ventilatoire' else 'Rééducation à la marche après chirurgie' end, 10, '1 séance par jour');
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for r in select id from kine_prescriptions where clinic_id = p_clinic loop
      for k in 1 .. 3 loop perform record_kine_session(r.id, 30, 'Désencombrement, exercices respiratoires et lever au fauteuil', 4, 2, 'bonne'); end loop;
    end loop;
    for i in 1 .. least(15, coalesce(array_length(adms, 1), 0)) loop
      if (select birth_date from patients where id = (select patient_id from admissions where id = adms[i])) > t0 - interval '15 years' then continue; end if;
      perform assess_nutrition((select patient_id from admissions where id = adms[i]), adms[i], 48 + (random() * 30)::numeric, 155 + (random() * 25)::numeric, null,
        case when i % 4 = 0 then 9 else 2 end, i % 3 = 0, i % 5 = 0, case when i % 4 = 0 then 'Compléments oraux, pesée hebdomadaire' else 'Alimentation normale' end, null, null, null);
    end loop;
    rep := array_append(rep, 'réa-kiné-nutrition');
  exception when others then rep := array_append(rep, 'réa-kiné-nutrition : ' || sqlerrm); end;

  -- ================================================= planning des gardes (deux semaines)
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'rh', 'role', 'authenticated')::text, true);
    n := 0;
    for r in select e.id, e.department_id, row_number() over (order by e.matricule) rn from employees e where e.clinic_id = p_clinic and e.status = 'actif' limit 24 loop
      for k in 0 .. 13 loop
        if (k + r.rn) % 7 in (5, 6) then continue; end if;
        begin
          perform assign_shift(r.id, t0 + k, (select id from shift_types where clinic_id = p_clinic and code = (array['M', 'S', 'J', 'N'])[1 + ((k + r.rn) % 4)::int]), r.department_id, null, null);
          n := n + 1;
        exception when others then null; end;
      end loop;
    end loop;
    rep := array_append(rep, 'planning ' || n);
  exception when others then rep := array_append(rep, 'planning : ' || sqlerrm); end;

  -- ================================================= audits qualité et hygiène des mains
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'qualite', 'role', 'authenticated')::text, true);
    for r in select id, code, items from audit_templates where code in ('dossier_patient', 'identitovigilance', 'medicaments_service') loop
      v := plan_audit(r.id, (select id from departments where clinic_id = p_clinic order by name limit 1), t0 - 10, 10);
      res := '[]';
      for k in 1 .. 10 loop
        select res || coalesce(jsonb_agg(jsonb_build_object('sample', k, 'key', i2->>'key', 'value', case when random() < 0.82 then 'oui' else 'non' end)), '[]') into res from jsonb_array_elements(r.items) i2;
      end loop;
      perform save_audit_answers(v, res);
      perform close_audit(v, 'Résultats présentés en comité qualité ; actions correctives sur les items non conformes.');
    end loop;
    v := plan_audit((select id from audit_templates where code = 'hygiene_mains'), (select id from departments where clinic_id = p_clinic order by name limit 1), t0 - 3, 30);
    for k in 1 .. 40 loop
      perform add_hand_obs(v, (array['medecin', 'infirmier', 'infirmier', 'aide_soignant', 'etudiant'])[1 + (random() * 4)::int], 1 + (random() * 4)::int,
        case when random() < 0.68 then 'friction' when random() < 0.5 then 'lavage' else 'aucune' end, random() < 0.2);
    end loop;
    rep := array_append(rep, 'audits');
  exception when others then rep := array_append(rep, 'audits : ' || sqlerrm); end;

  -- ================================================= marchés publics et inventaire
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'achats', 'role', 'authenticated')::text, true);
    v := (plan_tender('Fourniture de réactifs de biochimie et d''hématologie', 'fournitures', 'réactifs', 18000000, 'drp', null, t0 - 40)->>'id')::uuid;
    perform tender_step(v, 'lance', t0 - 35, null);
    for r in select id, row_number() over (order by name) rn from suppliers where clinic_id = p_clinic limit 3 loop
      perform add_bid(v, r.id, 16500000 + r.rn * 600000, r.rn <> 3, case when r.rn = 3 then 'Agrément du fabricant manquant' end);
    end loop;
    perform tender_step(v, 'ouverture', t0 - 20, null);
    perform award_tender(v, (select id from tender_bids where tender_id = v and compliant order by amount limit 1), null);
    perform tender_step(v, 'contrat', t0 - 12, null);
    v := (plan_tender('Maintenance préventive des groupes électrogènes', 'services', 'maintenance', 9500000, 'drp', null, t0 - 5)->>'id')::uuid;
    perform tender_step(v, 'lance', t0 - 4, null);
    perform plan_tender('Acquisition d''un échographe portable', 'fournitures', 'équipement médical', 32000000, 'appel_offres', null, t0 + 30);
    perform plan_tender('Consommables de pansement, premier semestre', 'fournitures', 'consommables', 4200000, 'cotation', null, t0 + 10);
    perform plan_tender('Consommables de pansement, second semestre', 'fournitures', 'consommables', 4300000, 'cotation', null, t0 + 190);
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'pharmacie', 'role', 'authenticated')::text, true);
    v := open_inventory('stock', 'Inventaire tournant du mois');
    for r in select id, expected, row_number() over (order by label) rn from inventory_lines where count_id = v loop
      perform count_line(r.id, case when r.rn % 6 = 0 then greatest(0, r.expected - 3) else r.expected end, null, null);
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'admin', 'role', 'authenticated')::text, true);
    perform validate_inventory(v, 'Écarts expliqués : délivrances non saisies pendant la garde');
    rep := array_append(rep, 'marchés-inventaire');
  exception when others then rep := array_append(rep, 'marchés-inventaire : ' || sqlerrm); end;

  -- ================================================= rendez-vous à venir, préparation par le patient, WhatsApp
  begin
    insert into booking_slots(clinic_id, doctor_id, weekday, start_time, end_time, slot_min, active)
    select p_clinic, d, w, '08:30', '12:30', 20, true from unnest(docs) d, generate_series(1, 5) w;
    select array_agg(id) into pats from (select id from patients where clinic_id = p_clinic and deceased_at is null order by random() limit 400) x;
    for i in 1 .. 36 loop
      v := pats[i];
      v2 := docs[1 + (i % 3)];
      insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, source, reason, status)
      select p_clinic, v, v2, s, s + interval '20 minutes', (array['accueil', 'portail', 'ussd', 'whatsapp'])[1 + (i % 4)], (array['Contrôle tension', 'Suivi diabète', 'Douleurs abdominales', 'Renouvellement d''ordonnance', 'Toux persistante', 'Bilan prénatal'])[1 + (i % 6)], 'prevu'
        from (select (date_trunc('day', now()) + make_interval(days => 1 + (i % 10), hours => 8 + (i % 4), mins => 30 + 20 * (i % 2))) s) x
       where extract(isodow from s) between 1 and 5
      returning id into v2;
      if v2 is not null and i % 3 = 0 then
        insert into visit_preparations(clinic_id, patient_id, appointment_id, answers, topics, topics_source)
        values (p_clinic, v, v2, jsonb_build_object('motif', (array['Douleurs au ventre depuis une semaine', 'Dama am ndox mu metti', 'Fatigue et vertiges', 'Toux la nuit'])[1 + (i % 4)], 'depuis', '1 semaine',
                'questions', 'Est-ce que je peux continuer mon traitement ?'),
                jsonb_build_array((array['Douleurs abdominales depuis 1 semaine', 'Brûlures urinaires (déclarées en wolof)', 'Fatigue et vertiges : vérifier tension et hémoglobine', 'Toux nocturne'])[1 + (i % 4)],
                  'Question du patient : poursuite du traitement en cours'), 'ia');
      end if;
    end loop;
    v := (select id from patients where clinic_id = p_clinic and phone is not null order by random() limit 1);
    insert into bot_conversations(clinic_id, phone, patient_id, lang, state, channel, last_at)
    values (p_clinic, right(regexp_replace((select phone from patients where id = v), '\D', '', 'g'), 9), v, 'wo', 'accueil', 'simulation', now() - interval '2 hours') returning id into v2;
    insert into bot_messages(clinic_id, conversation_id, direction, body, at) values
      (p_clinic, v2, 'in', 'Salaam aleekum, dama bëgg jël rendez-vous', now() - interval '2 hours 3 minutes'),
      (p_clinic, v2, 'out', 'Ak ban doktoor ?' || chr(10) || '1. Dr Mamadou Diallo' || chr(10) || '2. Dr Fatou Sarr' || chr(10) || '0. Menu', now() - interval '2 hours 3 minutes'),
      (p_clinic, v2, 'in', '2', now() - interval '2 hours 2 minutes'),
      (p_clinic, v2, 'out', 'Bind nañu ko : rendez-vous ak Dr Fatou Sarr. Dikkal 15 simili balaa waxtu wi ak sa kart.', now() - interval '2 hours');
    rep := array_append(rep, 'rendez-vous');
  exception when others then rep := array_append(rep, 'rendez-vous : ' || sqlerrm); end;

  -- ================================================= messagerie sécurisée
  begin
    for i in 1 .. 8 loop
      insert into message_threads(clinic_id, patient_id, subject, category, status, assigned_to, staff_unread, patient_unread, last_message_at)
      values (p_clinic, pats[50 + i], (array['Résultat de ma prise de sang', 'Effets secondaires du traitement', 'Renouvellement d''ordonnance', 'Changer mon rendez-vous', 'Certificat pour l''employeur', 'Question sur mon bébé', 'Douleurs après l''opération', 'Facture et prise en charge IPM'])[i],
              (array['resultat', 'question', 'ordonnance', 'rendez_vous', 'administratif', 'question', 'question', 'administratif'])[i], case when i <= 5 then 'ouvert' else 'clos' end,
              case when i % 2 = 0 then (u->>'medecin1')::uuid end, i <= 4, false, now() - make_interval(hours => i * 5))
      returning id into v;
      insert into messages(clinic_id, thread_id, author_kind, body, created_at) values (p_clinic, v, 'patient', (array['Bonjour, mes résultats sont-ils normaux ?', 'Depuis le nouveau médicament j''ai des nausées le matin.', 'Il me reste 3 jours de traitement, faut-il revenir ?', 'Puis-je déplacer mon rendez-vous de jeudi ?', 'Mon employeur demande un certificat d''arrêt.', 'Mon bébé a de la fièvre à 38, que faire ?', 'La cicatrice tire un peu, est-ce normal ?', 'L''IPM refuse une partie de la facture.'])[i], now() - make_interval(hours => i * 5 + 1));
      if i > 4 then insert into messages(clinic_id, thread_id, author_kind, author_id, body, created_at) values (p_clinic, v, 'equipe', (u->>'medecin1')::uuid, 'Bonjour, nous avons bien reçu votre message. Le médecin vous répond ci-dessous. L''équipe soignante', now() - make_interval(hours => i * 5)); end if;
    end loop;
    rep := array_append(rep, 'messagerie');
  exception when others then rep := array_append(rep, 'messagerie : ' || sqlerrm); end;

  -- ================================================= registre national, dossier partagé, accès vus par le patient
  begin
    update patients set nin = lpad((1000000000000 + (random() * 899999999999)::bigint)::text, 13, '1') where id = any(pats[1:300]) and nin is null;
    update patients set national_id = 'SN-' || upper(substr(md5(id::text), 1, 4)) || '-' || upper(substr(md5(id::text), 5, 4)) || '-' || upper(substr(md5(id::text), 9, 4)), national_linked_at = now() - interval '10 days'
     where id = any(pats[1:220]) and national_id is null;
    insert into dpp_submissions(clinic_id, patient_id, mode, status, reference, payload_sha, sent_by, created_at)
    select p_clinic, p, 'simulation', 'accepte', 'SIM-DOC-' || upper(substr(md5(p::text || 'doc'), 1, 10)), encode(sha256(convert_to(p::text, 'UTF8')), 'hex'), (u->>'medecin1')::uuid, now() - make_interval(days => (random() * 20)::int)
      from unnest(pats[1:40]) p;
    insert into access_log(clinic_id, user_id, patient_id, resource, at)
    select p_clinic, (u->>'accueil')::uuid, p, 'dossier', now() - make_interval(days => 2 + n2::int) from unnest(pats[1:2]) with ordinality as x(p, n2);
    for r in select al.id, al.patient_id from access_log al where al.clinic_id = p_clinic and al.user_id = (u->>'accueil')::uuid and al.patient_id = any(pats[1:2]) order by al.at desc limit 2 loop
      insert into patient_access_reports(clinic_id, patient_id, access_id, note, created_at) values (p_clinic, r.patient_id, r.id, 'Je ne connais pas cette personne et je n''avais pas de rendez-vous ce jour-là.', now() - interval '1 day');
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'direction', 'role', 'authenticated')::text, true);
    perform answer_access_report((select id from patient_access_reports where clinic_id = p_clinic order by created_at limit 1), 'justifie',
      'L''agent d''accueil a ouvert votre dossier pour enregistrer le paiement de votre facture. Cet accès est justifié.');
    rep := array_append(rep, 'dossier partagé');
  exception when others then rep := array_append(rep, 'dossier partagé : ' || sqlerrm); end;

  -- ================================================= microbiologie (antibiogramme cumulé sur 12 mois)
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'labo', 'role', 'authenticated')::text, true);
    for i in 1 .. 170 loop
      k := 1 + (case when random() < 0.42 then 0 when random() < 0.45 then 1 when random() < 0.5 then 2 when random() < 0.5 then 3 when random() < 0.6 then 4 else 5 end);
      res := case orgs[k]
        when 'Escherichia Coli' then jsonb_build_object('Amoxicilline', case when random() < 0.72 then 'R' else 'S' end, 'Amoxicilline-acide clavulanique', case when random() < 0.45 then 'R' else 'S' end,
          'Ceftriaxone', case when random() < 0.28 then 'R' else 'S' end, 'Ciprofloxacine', case when random() < 0.35 then 'R' else 'S' end, 'Cotrimoxazole', case when random() < 0.7 then 'R' else 'S' end,
          'Gentamicine', case when random() < 0.15 then 'R' else 'S' end, 'Nitrofurantoïne', case when random() < 0.06 then 'R' else 'S' end, 'Imipénème', 'S', 'Amikacine', case when random() < 0.05 then 'R' else 'S' end)
        when 'Klebsiella Pneumoniae' then jsonb_build_object('Amoxicilline-acide clavulanique', case when random() < 0.6 then 'R' else 'S' end, 'Ceftriaxone', case when random() < 0.48 then 'R' else 'S' end,
          'Ciprofloxacine', case when random() < 0.42 then 'R' else 'S' end, 'Gentamicine', case when random() < 0.35 then 'R' else 'S' end, 'Imipénème', case when random() < 0.07 then 'R' else 'S' end,
          'Amikacine', case when random() < 0.1 then 'R' else 'S' end, 'Cotrimoxazole', case when random() < 0.65 then 'R' else 'S' end)
        when 'Staphylococcus Aureus' then jsonb_build_object('Oxacilline', case when random() < 0.22 then 'R' else 'S' end, 'Érythromycine', case when random() < 0.3 then 'R' else 'S' end,
          'Clindamycine', case when random() < 0.18 then 'R' else 'S' end, 'Cotrimoxazole', case when random() < 0.12 then 'R' else 'S' end, 'Vancomycine', 'S', 'Gentamicine', case when random() < 0.1 then 'R' else 'S' end)
        when 'Pseudomonas Aeruginosa' then jsonb_build_object('Ceftazidime', case when random() < 0.25 then 'R' else 'S' end, 'Pipéracilline-tazobactam', case when random() < 0.2 then 'R' else 'S' end,
          'Imipénème', case when random() < 0.18 then 'R' else 'S' end, 'Ciprofloxacine', case when random() < 0.28 then 'R' else 'S' end, 'Amikacine', case when random() < 0.12 then 'R' else 'S' end)
        when 'Acinetobacter Baumannii' then jsonb_build_object('Imipénème', case when random() < 0.55 then 'R' else 'S' end, 'Amikacine', case when random() < 0.45 then 'R' else 'S' end,
          'Ciprofloxacine', case when random() < 0.7 then 'R' else 'S' end, 'Colistine', 'S')
        else jsonb_build_object('Amoxicilline', case when random() < 0.3 then 'R' else 'S' end, 'Ciprofloxacine', case when random() < 0.12 then 'R' else 'S' end,
          'Ceftriaxone', case when random() < 0.05 then 'R' else 'S' end, 'Cotrimoxazole', case when random() < 0.25 then 'R' else 'S' end) end;
      perform record_isolate(pats[100 + i], null, spec[k], orgs[k], t0 - (random() * 360)::int, res);
    end loop;
    rep := array_append(rep, 'microbiologie');
  exception when others then rep := array_append(rep, 'microbiologie : ' || sqlerrm); end;

  -- ================================================= parcours de soins
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'admin', 'role', 'authenticated')::text, true);
    perform seed_pathways(p_clinic);
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin1', 'role', 'authenticated')::text, true);
    n := 0;
    for r in select a.id, w.kind from admissions a join wards w on w.id = a.ward_id where a.clinic_id = p_clinic and a.status = 'en_cours' and w.kind in ('medecine', 'maternite', 'reanimation') order by a.admitted_at limit 6 loop
      v := enroll_pathway(r.id, (select id from care_pathways where clinic_id = p_clinic and code = case r.kind when 'maternite' then 'CESAR' when 'reanimation' then 'PALU-GRAVE' else (array['PNEUMO', 'PALU-GRAVE', 'ACIDOCET'])[1 + n % 3] end));
      update pathway_enrollments set started_at = now() - make_interval(days => 1 + n % 3) where id = v;
      n := n + 1;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for r in select e.id, e.started_at, p.steps from pathway_enrollments e join care_pathways p on p.id = e.pathway_id where e.clinic_id = p_clinic loop
      for k in 0 .. jsonb_array_length(r.steps) - 1 loop
        if (r.steps -> k ->> 'day')::int <= extract(day from now() - r.started_at)::int - 1 or ((r.steps -> k ->> 'day')::int = 0 and random() < 0.8) then
          perform complete_pathway_step(r.id, k, case when random() < 0.12 then 'ecart' else 'fait' end, 'Examen retardé : laboratoire en rupture de réactif');
        end if;
      end loop;
    end loop;
    rep := array_append(rep, 'parcours');
  exception when others then rep := array_append(rep, 'parcours : ' || sqlerrm); end;

  -- ================================================= liste d'attente opératoire
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin3', 'role', 'authenticated')::text, true);
    for i in 1 .. 16 loop
      v := add_waitlist(pats[200 + i], (array['Cure de hernie inguinale', 'Cholécystectomie', 'Thyroïdectomie', 'Prostatectomie', 'Cure de hydrocèle', 'Myomectomie', 'Ostéosynthèse différée', 'Exérèse de lipome'])[1 + i % 8],
        (array['Chirurgie générale', 'Chirurgie viscérale', 'ORL', 'Urologie', 'Urologie', 'Gynécologie', 'Orthopédie', 'Chirurgie générale'])[1 + i % 8], docs[3], 1 + i % 4, null);
      update surgical_waitlist set added_at = now() - make_interval(days => 10 + (i * 13) % 200),
        target_date = (now() - make_interval(days => 10 + (i * 13) % 200))::date + (array[30, 90, 180, 365])[1 + i % 4] where id = v;
    end loop;
    rep := array_append(rep, 'liste d''attente');
  exception when others then rep := array_append(rep, 'liste d''attente : ' || sqlerrm); end;

  -- ================================================= cancérologie
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin1', 'role', 'authenticated')::text, true);
    for i in 1 .. 14 loop
      select id, sex into r from patients where id = pats[230 + i];
      v := add_cancer_case(r.id, case when r.sex = 'F' then (array['C50.9', 'C53.9', 'C50.4', 'C22.0', 'C56'])[1 + i % 5] else (array['C61', 'C22.0', 'C16.9', 'C83.3', 'C34.9'])[1 + i % 5] end,
        case when r.sex = 'F' then (array['Sein', 'Col de l''utérus', 'Sein', 'Foie', 'Ovaire'])[1 + i % 5] else (array['Prostate', 'Foie', 'Estomac', 'Lymphome', 'Poumon'])[1 + i % 5] end,
        (array['Carcinome canalaire infiltrant', 'Carcinome épidermoïde', 'Carcinome hépatocellulaire', 'Adénocarcinome', 'Lymphome B diffus à grandes cellules'])[1 + i % 5],
        case when i % 6 = 0 then 'clinique' else 'histologie' end, t0 - (20 + i * 17), null, (array['I', 'II', 'III', 'III', 'IV'])[1 + i % 5]);
      if i <= 10 then perform add_tumor_board(v, t0 - (15 + i * 15), 'Dr Mamadou Diallo (oncologue), Dr Cheikh Fall (chirurgien), Dr Fatou Sarr (radiologue), anatomopathologiste',
        case when i % 5 = 4 then 'Prise en charge palliative, contrôle de la douleur' else 'Chimiothérapie puis réévaluation en RCP' end, case when i % 5 = 4 then array['Soins palliatifs'] else array['Chimiothérapie', 'Chirurgie'] end);
      end if;
      if i in (1, 3, 6) then
        perform prescribe_cycle(v, (select id from chemo_protocols where clinic_id = p_clinic and code = 'AC60'), 1, t0 - 21, 62, 162, 0, 2.4, 210, null);
        perform prescribe_cycle(v, (select id from chemo_protocols where clinic_id = p_clinic and code = 'AC60'), 2, t0, 61, 162, 0, case when i = 6 then 1.1 else 2.0 end, 190, null);
      end if;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'pharmacie', 'role', 'authenticated')::text, true);
    for r in select id from chemo_cycles where clinic_id = p_clinic and status = 'prescrit' and cycle_no = 1 loop perform cycle_step(r.id, 'valider'); end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for r in select id from chemo_cycles where clinic_id = p_clinic and status = 'valide_pharmacie' loop perform cycle_step(r.id, 'administrer'); end loop;
    rep := array_append(rep, 'cancérologie');
  exception when others then rep := array_append(rep, 'cancérologie : ' || sqlerrm); end;

  -- ================================================= santé mentale
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for i in 1 .. 26 loop
      if i % 2 = 0 then
        perform record_mh_assessment(pats[260 + i], 'phq9', array[1 + i % 3, i % 3, 1, 1 + i % 2, i % 2, i % 3, 1, 0, case when i = 12 then 1 else 0 end],
          case when i = 12 then 'Évaluation immédiate : idées passives sans plan ni moyen ; famille prévenue, avis psychiatrique le jour même' end);
      else
        perform record_mh_assessment(pats[260 + i], 'gad7', array[1 + i % 3, 1 + i % 2, i % 3, 1, i % 2, 1, i % 3], null);
      end if;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin1', 'role', 'authenticated')::text, true);
    for i in 1 .. 11 loop
      perform save_mh_followup(pats[260 + i], (array['depression', 'anxiete', 'psychose', 'epilepsie', 'depression', 'bipolaire', 'addiction', 'anxiete', 'epilepsie', 'depression', 'psychose'])[i],
        (array['Fluoxétine 20 mg/j', 'Psychothérapie de soutien', 'Halopéridol 5 mg/j', 'Phénobarbital 100 mg/j', 'Amitriptyline 25 mg/j', 'Carbamazépine 400 mg/j', 'Sevrage accompagné', 'Relaxation, suivi mensuel', 'Valproate 500 mg/j', 'Fluoxétine 20 mg/j', 'Rispéridone 2 mg/j'])[i],
        t0 + (i * 5 - 15), case when i = 7 then 'perdu_de_vue' else 'actif' end);
    end loop;
    rep := array_append(rep, 'santé mentale');
  exception when others then rep := array_append(rep, 'santé mentale : ' || sqlerrm); end;

  -- ================================================= rééducation
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'infirmier', 'role', 'authenticated')::text, true);
    for i in 1 .. 7 loop
      v := add_rehab_plan(pats[300 + i], (array['Hémiplégie droite après AVC', 'Amputation tibiale après diabète', 'Paraplégie traumatique', 'Retard moteur de l''enfant', 'Fracture du col du fémur opérée', 'Surdité de l''enfant', 'Hémiplégie gauche après AVC'])[i],
        (array['neurologique', 'amputation', 'moteur', 'developpement', 'moteur', 'auditif', 'neurologique'])[i], 'Retrouver la marche avec aide technique ; autonomie pour la toilette et l''habillage',
        case i when 1 then array['Canne', 'Orthèse'] when 2 then array['Prothèse de membre', 'Béquilles'] when 3 then array['Fauteuil roulant', 'Coussin anti-escarres'] when 4 then array['Orthèse']
          when 5 then array['Déambulateur'] when 6 then array['Appareil auditif'] else array['Canne'] end, i in (2, 3, 6));
      perform record_barthel(v, jsonb_build_object('alimentation', 5, 'bain', 0, 'toilette', 0, 'habillage', 5, 'selles', 10, 'urines', 5, 'wc', 5, 'transferts', 5, 'deplacements', 0, 'escaliers', 0), 'Évaluation initiale');
      perform record_barthel(v, jsonb_build_object('alimentation', 10, 'bain', case when i % 2 = 0 then 5 else 0 end, 'toilette', 5, 'habillage', 5, 'selles', 10, 'urines', 10, 'wc', 10, 'transferts', 10, 'deplacements', case when i = 3 then 0 else 10 end, 'escaliers', case when i % 3 = 0 then 5 else 0 end), 'Réévaluation à un mois');
      update rehab_assessments set assessed_at = now() - interval '35 days' where plan_id = v and note = 'Évaluation initiale';
      update rehab_plans set started_on = t0 - 40 where id = v;
    end loop;
    rep := array_append(rep, 'rééducation');
  exception when others then rep := array_append(rep, 'rééducation : ' || sqlerrm); end;

  -- ================================================= accords préalables
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'caisse', 'role', 'authenticated')::text, true);
    for r in select p.id, p.payer_id, row_number() over (order by p.file_number) rn from patients p where p.clinic_id = p_clinic and p.payer_id is not null limit 9 loop
      perform record_prior_auth(r.id, r.payer_id, null, (array['Cholécystectomie sous cœlioscopie', 'Scanner thoraco-abdominal', 'Hystérectomie', 'Prothèse de hanche', 'Séances de dialyse (mois)', 'IRM cérébrale', 'Césarienne programmée', 'Chimiothérapie AC (4 cycles)', 'Coronarographie'])[r.rn],
        null, 'Indication posée en consultation spécialisée, dossier joint', (array[650000, 180000, 900000, 2500000, 1200000, 220000, 350000, 1600000, 800000])[r.rn], 'simulation',
        (array['accordee', 'accordee', 'en_etude', 'accordee', 'refusee', 'accordee', 'accordee', 'en_etude', 'envoyee'])[r.rn], 'SIM-AP-' || upper(substr(md5(r.id::text), 1, 6)),
        case when (array['accordee', 'accordee', 'en_etude', 'accordee', 'refusee', 'accordee', 'accordee', 'en_etude', 'envoyee'])[r.rn] = 'accordee' then (array[650000, 180000, 900000, 2500000, 1200000, 220000, 350000, 1600000, 800000])[r.rn] * 8 / 10 end,
        case when r.rn in (1, 2, 4, 6, 7) then t0 + 25 end, case when r.rn = 5 then 'Droits fermés à la date de la demande' end);
    end loop;
    rep := array_append(rep, 'accords préalables');
  exception when others then rep := array_append(rep, 'accords préalables : ' || sqlerrm); end;

  -- ================================================= essais cliniques
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'medecin1', 'role', 'authenticated')::text, true);
    v := save_trial('PALUSIMPLE', 'Efficacité de deux combinaisons à base d''artémisinine dans le paludisme simple de l''adulte', 'Programme national de lutte contre le paludisme (fictif)',
      'PACTR-FICTIF-0001', 'SEN 26/000 (fictif)', 40, '{"age_min": 18, "icd_include": ["B50", "B54"], "exclude_pregnant": true}', array['Artéméther-luméfantrine', 'Artésunate-amodiaquine']);
    n := 0;
    for r in select patient_id from trial_candidates(v) limit 7 loop
      n := n + 1;
      perform set_trial_enrollment(v, r.patient_id, case when n <= 4 then 'inclus' when n = 5 then 'refus' else 'non_eligible' end, case when n <= 4 then t0 - n * 3 end,
        case when n <= 4 then (array['Artéméther-luméfantrine', 'Artésunate-amodiaquine'])[1 + n % 2] end, case when n = 5 then 'Ne souhaite pas participer' when n > 5 then 'Insuffisance rénale connue' end);
    end loop;
    perform save_trial('DREPACARE', 'Hydroxyurée chez l''enfant drépanocytaire (étude d''observation)', 'Université (fictif)', null, 'SEN 26/001 (fictif)', 60,
      '{"age_min": 2, "age_max": 15, "icd_include": ["D57"]}', '{}');
    rep := array_append(rep, 'essais');
  exception when others then rep := array_append(rep, 'essais : ' || sqlerrm); end;

  -- ================================================= SAMU et ambulances
  begin
    insert into ambulances(clinic_id, call_sign, plate, kind, crew, status, lat, lng, position_at) values
      (p_clinic, 'SAMU 1', 'DK-1234-AB', 'medicalisee', 'Dr Kane, Inf. Sy, Ambulancier Faye', 'disponible', 14.6928, -17.4467, now() - interval '10 minutes'),
      (p_clinic, 'SAMU 2', 'DK-5678-CD', 'secours', 'Inf. Mbaye, Ambulancier Diop', 'engagee', 14.7167, -17.4677, now() - interval '3 minutes'),
      (p_clinic, 'AMB 3', 'DK-9012-EF', 'transport', 'Ambulancier Ndao', 'disponible', 14.7645, -17.3660, now() - interval '25 minutes');
    for i in 1 .. 14 loop
      insert into emergency_calls(clinic_id, number, received_at, caller_name, caller_phone, address, complaint, victims, patient_name, age_years, sex, priority, decision, status, outcome, ambulance_id, dispatched_at, arrived_at, closed_at)
      values (p_clinic, 9000 + i, now() - make_interval(hours => i * 9), 'Appelant ' || i, '77 000 00 ' || lpad(i::text, 2, '0'),
              (array['Médina, rue 11', 'Parcelles Assainies U17', 'Pikine Icotaf', 'Autoroute à péage, sortie Rufisque', 'Grand Yoff, marché', 'Ouakam, cité Avion', 'Guédiawaye, Hamo 4'])[1 + i % 7],
              (array['Douleur thoracique', 'Accident de la route, deux blessés', 'Femme enceinte, saignement', 'Enfant qui convulse', 'Chute d''un échafaudage', 'Malaise d''une personne âgée', 'Brûlure étendue'])[1 + i % 7],
              case when i % 7 = 1 then 2 else 1 end, null, 20 + (i * 7) % 60, case when i % 2 = 0 then 'F' else 'M' end, (array['P0', 'P1', 'P1', 'P2', 'P3'])[1 + i % 5],
              case when i % 5 = 4 then 'conseil' else 'ambulance' end, case when i = 1 then 'transport' else 'clos' end,
              case when i = 1 then null when i % 5 = 4 then 'conseil_donne' else 'arrive_urgences' end,
              case when i % 5 <> 4 then (select id from ambulances where clinic_id = p_clinic and call_sign = case when i = 1 then 'SAMU 2' else 'SAMU 1' end) end,
              case when i % 5 <> 4 then now() - make_interval(hours => i * 9) + interval '4 minutes' end,
              case when i % 5 <> 4 and i > 1 then now() - make_interval(hours => i * 9) + interval '38 minutes' end, case when i > 1 then now() - make_interval(hours => i * 9) + interval '45 minutes' end);
    end loop;
    rep := array_append(rep, 'SAMU');
  exception when others then rep := array_append(rep, 'SAMU : ' || sqlerrm); end;

  -- ================================================= responsables légaux
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', u->>'accueil', 'role', 'authenticated')::text, true);
    n := 0;
    for r in select id, last_name from patients where clinic_id = p_clinic and birth_date > t0 - interval '14 years' and not exists (select 1 from patient_guardians g where g.child_id = patients.id) limit 25 loop
      perform save_guardian(r.id, null, (array['Aminata', 'Fatou', 'Awa', 'Khady', 'Mariama'])[1 + n % 5] || ' ' || r.last_name, 'mere', '77 ' || (100 + n)::text || ' 22 33', null, true, 1, null);
      n := n + 1;
    end loop;
    rep := array_append(rep, 'responsables légaux');
  exception when others then rep := array_append(rep, 'responsables légaux : ' || sqlerrm); end;

  perform set_config('request.jwt.claims', '', true);
  return array_to_string(rep, ' · ');
end $fn$;

revoke all on function seed_demo_modules(uuid) from public, anon, authenticated;
grant execute on function seed_demo_modules(uuid) to service_role;
