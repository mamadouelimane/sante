begin;
do $$
declare
  c uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  pharmacist uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  patient uuid; rx uuid; item_a uuid; item_b uuid; early uuid; late uuid; expired uuid; first_invoice uuid; second_invoice uuid;
  a uuid := '00994980-0000-4000-8000-000000000001';
  b uuid := '00994980-0000-4000-8000-000000000002';
  lines jsonb;
begin
  insert into clinics(id,name) values(c,'Recette ordonnance et pharmacie');
  insert into auth.users(id,email) values
    (doctor,'doctor-pharmacy@example.invalid'), (pharmacist,'pharmacy@example.invalid'), (cashier,'cash-pharmacy@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (doctor,c,'Prescripteur fictif','medecin'), (pharmacist,c,'Pharmacien fictif','pharmacie'),
    (cashier,c,'Caissier fictif','caisse');
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into drugs(id,clinic_id,dci,form,unit,price) values
    (a,c,'Article fictif A','unité','unité',700), (b,c,'Article fictif B','unité','unité',1100);
  insert into stock_lots(clinic_id,drug_id,lot_number,expiry,quantity) values(c,a,'Périmé',current_date-1,50) returning id into expired;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',pharmacist::text,true);
  early := receive_lot(a,'Premier lot',current_date+60,2,500,null);
  late := receive_lot(a,'Deuxième lot',current_date+120,5,500,null);
  perform receive_lot(b,'Lot initial',current_date+120,1,500,null);

  perform set_config('request.jwt.claim.sub',doctor::text,true);
  insert into prescriptions(clinic_id,patient_id,prescriber_id) values(c,patient,doctor) returning id into rx;
  insert into prescription_items(clinic_id,prescription_id,drug_id,dose,frequency,duration_days,quantity)
  values(c,rx,a,'Fictive','Fictive',2,5) returning id into item_a;
  insert into prescription_items(clinic_id,prescription_id,drug_id,dose,frequency,duration_days,quantity)
  values(c,rx,b,'Fictive','Fictive',2,3) returning id into item_b;
  perform set_config('request.jwt.claim.sub',pharmacist::text,true);
  perform pharma_validate(rx,'Vérification fictive');

  begin
    perform dispense_prescription(rx,jsonb_build_array(
      jsonb_build_object('item',item_a,'expected',0,'quantity',2),
      jsonb_build_object('item',item_b,'expected',0,'quantity',2)
    ));
    raise exception 'Délivrance acceptée malgré le stock insuffisant';
  exception when raise_exception then
    if sqlerrm not like 'Stock insuffisant%' then raise; end if;
  end;
  if (select quantity from stock_lots where id=early) is distinct from 2
    or exists(select from stock_moves where prescription_item_id in (item_a,item_b))
    or exists(select from prescription_items where prescription_id=rx and dispensed<>0) then
    raise exception 'Délivrance partiellement enregistrée après le refus';
  end if;

  lines := jsonb_build_array(
    jsonb_build_object('item',item_a,'expected',0,'quantity',3),
    jsonb_build_object('item',item_b,'expected',0,'quantity',1)
  );
  perform dispense_prescription(rx,lines);
  begin
    perform dispense_prescription(rx,lines);
    raise exception 'Délivrance en double acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Délivrance modifiée%' then raise; end if;
  end;
  if (select status from prescriptions where id=rx) is distinct from 'partielle'
    or (select quantity from stock_lots where id=early) is distinct from 0
    or (select quantity from stock_lots where id=late) is distinct from 4
    or (select quantity from stock_lots where id=expired) is distinct from 50
    or (select sum(quantity) from stock_moves where prescription_item_id in (item_a,item_b)) is distinct from -4 then
    raise exception 'État, sorties ou ordre des lots incorrects';
  end if;

  perform set_config('request.jwt.claim.sub',cashier::text,true);
  first_invoice := bill_dispensed_prescription(rx);
  begin
    perform bill_dispensed_prescription(rx);
    raise exception 'Facturation en double acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Rien à facturer%' then raise; end if;
  end;
  if (select total from invoices where id=first_invoice) is distinct from 3200
    or (select count(*) from invoices where prescription_id=rx) <> 1 then
    raise exception 'Montant ou nombre de factures incorrect';
  end if;

  perform set_config('request.jwt.claim.sub',pharmacist::text,true);
  perform receive_lot(b,'Seconde entrée',current_date+60,4,500,null);
  perform dispense_prescription(rx,jsonb_build_array(
    jsonb_build_object('item',item_a,'expected',3,'quantity',2),
    jsonb_build_object('item',item_b,'expected',1,'quantity',2)
  ));
  if (select status from prescriptions where id=rx) is distinct from 'dispensee'
    or (select quantity from stock_lots where id=late) is distinct from 2 then
    raise exception 'Délivrance finale ou quantité en stock incorrecte';
  end if;
  perform set_config('request.jwt.claim.sub',cashier::text,true);
  second_invoice := bill_dispensed_prescription(rx);
  if (select total from invoices where id=second_invoice) is distinct from 3600
    or (select sum(quantity) from invoice_items where invoice_id in (first_invoice,second_invoice)) is distinct from 8 then
    raise exception 'Le solde a facturé autre chose que les nouvelles délivrances';
  end if;
end $$;
rollback;
