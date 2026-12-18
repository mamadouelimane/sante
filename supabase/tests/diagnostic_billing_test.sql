begin;
do $$
declare
  c uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  lab uuid := gen_random_uuid();
  radio uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  patient uuid; other_patient uuid; lab_order uuid; item uuid; img uuid; invoice uuid;
  result_values jsonb;
begin
  insert into clinics(id,name) values(c,'Recette examens et facturation');
  insert into auth.users(id,email) values
    (doctor,'doctor-diag@example.invalid'), (lab,'lab-diag@example.invalid'),
    (radio,'radio-diag@example.invalid'), (cashier,'cashier-diag@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (doctor,c,'Prescripteur fictif','medecin'), (lab,c,'Laboratoire fictif','labo'),
    (radio,c,'Imagerie fictive','imagerie'), (cashier,c,'Caisse fictive','caisse');
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into patients(clinic_id,first_name,last_name) values(c,'Autre','Fictif') returning id into other_patient;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',doctor::text,true);
  insert into lab_orders(clinic_id,patient_id,doctor_id) values(c,patient,doctor) returning id into lab_order;
  insert into lab_order_items(clinic_id,order_id,test_name,parameters,price)
  values(c,lab_order,'Analyse fictive','[{"name":"Mesure A"},{"name":"Mesure B"}]',4500) returning id into item;
  insert into imaging_orders(clinic_id,patient_id,requested_by,exam_name,modality,clinical_info,price)
  values(c,patient,doctor,'Échographie fictive','echographie','Description fictive de recette',9500) returning id into img;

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
  update imaging_orders set status='validee',conclusion='Conclusion fictive' where id=img;
  if not exists (select from imaging_orders where id=img and validated_by=doctor and status='validee') then
    raise exception 'Compte rendu non signé';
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
