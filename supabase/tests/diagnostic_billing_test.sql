begin;
do $$
declare
  c uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  lab uuid := gen_random_uuid();
  radio uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  patient uuid; other_patient uuid; lab_order uuid; item uuid; img uuid; invoice uuid;
  result_values jsonb;
  alert_uuid uuid;
  observation uuid; visit uuid; lab_expected uuid; image_expected uuid;
begin
  insert into clinics(id,name) values(c,'Recette examens et facturation');
  insert into auth.users(id,email) values
    (doctor,'doctor-diag@example.invalid'), (manager,'manager-diag@example.invalid'), (lab,'lab-diag@example.invalid'),
    (radio,'radio-diag@example.invalid'), (cashier,'cashier-diag@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (doctor,c,'Prescripteur fictif','medecin'), (manager,c,'Responsable UHCD fictif','infirmier'), (lab,c,'Laboratoire fictif','labo'),
    (radio,c,'Imagerie fictive','imagerie'), (cashier,c,'Caisse fictive','caisse');
  insert into departments(clinic_id,name,code,nurse_manager_id) values(c,'UHCD fictive','UHCD',manager);
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into patients(clinic_id,first_name,last_name) values(c,'Autre','Fictif') returning id into other_patient;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',doctor::text,true);
  insert into er_visits(clinic_id,patient_id,triage,complaint,status) values(c,patient,4,'Recette UHCD','observation') returning id into visit;
  select id into strict observation from er_observations where er_visit_id=visit;
  perform set_uhcd_observation_plan(observation,'Objectif fictif',null,30,null);
  perform manage_uhcd_expected_exam(observation,null,'Analyse attendue',null,1);
  perform manage_uhcd_expected_exam(observation,null,'Imagerie attendue',null);
  select id into strict lab_expected from uhcd_expected_exams where observation_id=observation and label='Analyse attendue';
  select id into strict image_expected from uhcd_expected_exams where observation_id=observation and label='Imagerie attendue';
  insert into lab_orders(clinic_id,patient_id,doctor_id) values(c,patient,doctor) returning id into lab_order;
  insert into lab_order_items(clinic_id,order_id,test_name,parameters,price)
  values(c,lab_order,'Analyse fictive','[{"name":"Mesure A"},{"name":"Mesure B","crit_max":15}]',4500) returning id into item;
  insert into imaging_orders(clinic_id,patient_id,requested_by,exam_name,modality,clinical_info,price)
  values(c,patient,doctor,'Échographie fictive','echographie','Description fictive de recette',9500) returning id into img;

  if (select count(*) from list_uhcd_diagnostic_orders(array[observation])) <> 2 then raise exception 'Prescriptions introuvables'; end if;
  perform link_uhcd_diagnostic_exam(observation,lab_expected,'labo',lab_order);
  perform link_uhcd_diagnostic_exam(observation,image_expected,'imagerie',img);
  perform set_config('request.jwt.claim.sub',lab::text,true);
  result_values := jsonb_build_object(item::text,jsonb_build_object('Mesure A','10'));
  perform save_lab_order_result(lab_order,result_values,'Brouillon fictif','save');
  begin
    perform save_lab_order_result(lab_order,result_values,'Signature refusée','bio');
    raise exception 'La validation partielle a été acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Résultat manquant%' then raise; end if;
  end;
  if (select status from lab_orders where id=lab_order) is distinct from 'resultats'
    or (select comment from lab_results where order_id=lab_order) is distinct from 'Brouillon fictif' then
    raise exception 'Le brouillon a été modifié après un refus';
  end if;
  result_values := jsonb_build_object(item::text,jsonb_build_object('Mesure A','10','Mesure B','20'));
  perform save_lab_order_result(lab_order,result_values,null,'tech');
  reset role;
  update uhcd_expected_exams set due_at=now()-interval '1 minute' where id=lab_expected;
  perform sweep_uhcd_exam_alerts(c);
  if exists(select from uhcd_exam_alerts where exam_id=lab_expected and kind='critique') then
    raise exception 'Le visa technique déclenche une alerte critique';
  end if;
  set local role authenticated;
  perform save_lab_order_result(lab_order,result_values,null,'bio');
  if not exists (select from lab_results where order_id=lab_order and validated_by=lab and validated_at is not null)
    or (select count(*) from lab_result_values where order_id=lab_order and status='valide_bio') <> 2 then
    raise exception 'Résultats signés incomplets';
  end if;
  begin
    perform save_lab_order_result(lab_order,result_values,'Écrasement interdit','save');
    raise exception 'Le résultat signé a été modifié';
  exception when raise_exception then
    if sqlerrm not like 'Cette demande est déjà clôturée%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',radio::text,true);
  update imaging_orders set status='realisee',technique='Recette fictive' where id=img;
  perform set_config('request.jwt.claim.sub',doctor::text,true);
  update imaging_orders set status='validee',conclusion='Conclusion fictive',critical=true where id=img;
  if not exists (select from imaging_orders where id=img and validated_by=doctor and status='validee') then
    raise exception 'Compte rendu non signé';
  end if;
  if not exists(select from uhcd_expected_exams where id=lab_expected and status='resultat_recu' and completed_by=lab)
    or not exists(select from uhcd_expected_exams where id=image_expected and status='resultat_recu' and completed_by=doctor) then
    raise exception 'Synchronisation des résultats UHCD incomplète';
  end if;
  if not exists(select from uhcd_exam_alerts where exam_id=lab_expected and kind='retard' and resolved_at is not null)
    or (select count(*) from uhcd_exam_alerts where exam_id in(lab_expected,image_expected) and kind='critique')<>2 then
    raise exception 'Alertes critiques ou résolution du retard manquantes';
  end if;
  select id into strict alert_uuid from uhcd_exam_alerts where exam_id=lab_expected and kind='critique';
  perform ack_uhcd_exam_alert(alert_uuid);
  reset role;
  update uhcd_exam_alerts set created_at=now()-interval '3 minutes' where exam_id in(lab_expected,image_expected) and kind='critique';
  perform sweep_uhcd_exam_alerts(c);
  perform sweep_uhcd_exam_alerts(c);
  if (select count(*) from notifications where title='UHCD · Relance · Résultat critique validé')<>1
    or exists(select from uhcd_exam_alerts where id=alert_uuid and reminded_at is not null) then
    raise exception 'Relances absentes, dupliquées ou envoyées après accusé';
  end if;
  insert into uhcd_alert_thresholds(clinic_id,delay_minutes,critical_minutes) values(c,20,2);
  update uhcd_exam_alerts set reminded_at=now()-interval '3 minutes'
    where exam_id in(lab_expected,image_expected) and kind='critique' and acknowledged_at is null;
  perform sweep_uhcd_exam_alerts(c);
  perform sweep_uhcd_exam_alerts(c);
  if (select count(*) from notifications where title='UHCD · Escalade · Résultat critique validé' and user_id=manager)<>1
    or exists(select from notifications where title like 'UHCD · Escalade%' and user_id<>manager)
    or exists(select from uhcd_exam_alerts where id=alert_uuid and escalated_at is not null) then
    raise exception 'Escalade absente, répétée ou envoyée au mauvais responsable';
  end if;
  set local role authenticated;
  select id into strict alert_uuid from uhcd_exam_alerts where exam_id=image_expected and kind='critique';
  begin
    perform manage_uhcd_exam_escalation(alert_uuid,'prise_en_charge');
    raise exception 'Un non-responsable a pris en charge';
  exception when raise_exception then
    if sqlerrm not like 'Action réservée%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  if (uhcd_exam_alert_dashboard('escaladee','critique')->>'escalated')::integer<>1
    or jsonb_array_length(uhcd_exam_alert_dashboard('escaladee','critique')->'alerts')<>1 then
    raise exception 'Escalade absente du tableau';
  end if;
  reset role;
  update uhcd_alert_thresholds set critical_minutes=30 where clinic_id=c;
  update uhcd_exam_alerts set escalated_at=now()-interval '3 minutes' where id=alert_uuid;
  if (select threshold_minutes from uhcd_exam_alerts where id=alert_uuid)<>2 then
    raise exception 'Seuil critique non conservé sur l’escalade existante';
  end if;
  perform sweep_uhcd_exam_alerts(c);
  perform sweep_uhcd_exam_alerts(c);
  if (select count(*) from notifications where title like 'UHCD · Hors délai%' and user_id=manager)<>1
    or exists(select from notifications where title like 'UHCD · Hors délai%' and user_id<>manager)
    or (select threshold_notified_at from uhcd_exam_alerts where id=alert_uuid) is null then
    raise exception 'Notification de dépassement absente, dupliquée ou mal routée';
  end if;
  set local role authenticated;
  if (uhcd_exam_alert_dashboard(null,'critique',true,null,null)->>'overdue')::integer<>1
    or jsonb_array_length(uhcd_exam_alert_dashboard(null,'critique',true,null,null)->'alerts')<>1 then
    raise exception 'Escalade hors délai absente';
  end if;
  perform manage_uhcd_exam_escalation(alert_uuid,'prise_en_charge');
  reset role;
  perform sweep_uhcd_exam_alerts(c);
  if (select count(*) from notifications where title like 'UHCD · Hors délai%')<>1 then
    raise exception 'Notification supplémentaire après prise en charge';
  end if;
  set local role authenticated;
  begin
    perform manage_uhcd_exam_escalation(alert_uuid,'cloture','');
    raise exception 'Clôture sans motif acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Indiquez le motif%' then raise; end if;
  end;
  perform manage_uhcd_exam_escalation(alert_uuid,'cloture','Bilan fictif contrôlé');
  if (uhcd_exam_alert_dashboard('cloturee','critique')->>'closed')::integer<>1
    or uhcd_exam_alert_dashboard('cloturee','critique')->>'median_handle_seconds' is null
    or jsonb_array_length(uhcd_exam_alert_dashboard('cloturee','retard')->'alerts')<>0 then
    raise exception 'Clôture, délai ou filtre incorrect';
  end if;
  if (uhcd_exam_alert_dashboard(null,'critique',false,null,null)->>'p90_handle_seconds')::integer<>180
    or (uhcd_exam_alert_dashboard(null,'critique',false,null,null)->>'overdue')::integer<>0
    or jsonb_array_length(uhcd_exam_alert_dashboard(null,'critique',false,(now() at time zone 'UTC')::date,(now() at time zone 'UTC')::date)->'alerts')<>2
    or jsonb_array_length(uhcd_exam_alert_dashboard(null,'critique',false,current_date-3,current_date-2)->'alerts')<>0 then
    raise exception 'Percentile, hors délai ou export incorrect';
  end if;
  if not exists(select from uhcd_exam_alerts where id=alert_uuid and closed_by=manager
    and handled_by=manager and closed_at>=handled_at and closure_reason='Bilan fictif contrôlé') then
    raise exception 'Historique de clôture absent';
  end if;

  perform set_config('request.jwt.claim.sub',cashier::text,true);
  if exists (select from lab_results where order_id=lab_order) or exists (select from imaging_orders where id=img) then
    raise exception 'La caisse peut lire des données de résultats';
  end if;
  begin
    insert into invoices(clinic_id,patient_id,created_by,imaging_order_id) values(c,other_patient,cashier,img);
    raise exception 'Un examen a été facturé au mauvais patient';
  exception when raise_exception then
    if sqlerrm not like 'Demande d’examen introuvable%' then raise; end if;
  end;
  invoice := bill_external_acts(patient);
  if (select count(*) from invoice_items where invoice_id=invoice and ref_id in (item,img)) <> 2
    or existing_diagnostic_invoice(patient,lab_order,null) is distinct from invoice
    or existing_diagnostic_invoice(patient,null,img) is distinct from invoice
    or exists (select from imaging_unbilled(patient)) then
    raise exception 'L’examen ne pointe pas vers sa facture groupée';
  end if;
  begin
    insert into invoices(clinic_id,patient_id,created_by,imaging_order_id) values(c,patient,cashier,img);
    raise exception 'Un examen déjà facturé a été refacturé';
  exception when raise_exception then
    if sqlerrm not like 'Cette demande contient un examen déjà facturé%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',doctor::text,true);
  if existing_diagnostic_invoice(patient,null,img) is not null then raise exception 'Facture accessible au prescripteur via le formulaire de caisse'; end if;
end $$;
rollback;
