begin;
do $$
declare
  c uuid := gen_random_uuid();
  requester uuid := gen_random_uuid();
  technician uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  asset uuid; part uuid; supplier uuid; work_id uuid; request_id_test uuid;
  order_id_test uuid; item uuid; receipt uuid; token uuid := gen_random_uuid(); lines jsonb;
begin
  insert into clinics(id,name) values(c,'Recette achats et maintenance');
  insert into auth.users(id,email) values
    (requester,'reporter@example.invalid'), (technician,'tech@example.invalid'),
    (buyer,'buyer@example.invalid'), (manager,'manager@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (requester,c,'Service demandeur fictif','accueil'), (technician,c,'Technicien fictif','technique'),
    (buyer,c,'Acheteur fictif','achats'), (manager,c,'Direction fictive','direction');
  insert into equipment(clinic_id,name,category) values(c,'Chariot fictif','autre') returning id into asset;
  insert into spare_parts(clinic_id,name,unit_cost) values(c,'Roulette fictive',1000) returning id into part;
  insert into suppliers(clinic_id,name) values(c,'Fournisseur fictif') returning id into supplier;
  insert into purchase_settings(clinic_id,approval_threshold) values(c,1000);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',requester::text,true);
  insert into work_orders(clinic_id,equipment_id,title,reported_by,equipment_down)
  values(c,asset,'Incident fictif',requester,true) returning id into work_id;

  perform set_config('request.jwt.claim.sub',technician::text,true);
  update work_orders set status='pris_en_charge',assigned_to=technician where id=work_id;
  update work_orders set status='attente_piece',diagnosis='Défaut fictif sur une roulette' where id=work_id;
  request_id_test := request_repair_part(work_id,part,2,'Remplacement de la roulette et stock de secours');
  if request_repair_part(work_id,part,2,'Remplacement de la roulette et stock de secours') <> request_id_test then
    raise exception 'Demande de pièce en double';
  end if;

  perform set_config('request.jwt.claim.sub',buyer::text,true);
  perform decide_purchase_request(request_id_test,true,'Demande justifiée');
  order_id_test := order_from_request(request_id_test,supplier);
  if submit_purchase_order(order_id_test) is distinct from 'a_approuver' then
    raise exception 'Le visa de la direction est requis au-dessus du seuil';
  end if;
  perform set_config('request.jwt.claim.sub',manager::text,true);
  perform approve_purchase_order(order_id_test,true);

  perform set_config('request.jwt.claim.sub',buyer::text,true);
  perform send_purchase_order(order_id_test);
  select id into strict item from purchase_order_items where order_id=order_id_test and spare_part_id=part;
  lines := jsonb_build_array(jsonb_build_object('item',item,'quantity',1));
  receipt := receive_purchase_order_once(order_id_test,'BL-1',lines,token);
  if receive_purchase_order_once(order_id_test,'BL-1',lines,token) is distinct from receipt
     or (select status from purchase_orders where id=order_id_test) is distinct from 'partiel' then
    raise exception 'Rejeu ou état de réception partielle incorrect';
  end if;
  begin
    perform receive_purchase_order_once(order_id_test,'BL-2',lines,token);
    raise exception 'Une réception différente a été acceptée avec la même référence';
  exception when raise_exception then
    if sqlerrm not like 'Cette réception a déjà été enregistrée%' then raise; end if;
  end;
  perform receive_purchase_order_once(order_id_test,'BL-2',lines,gen_random_uuid());
  if (select status from purchase_orders where id=order_id_test) is distinct from 'recu'
     or (select count(*) from goods_receipts where order_id=order_id_test) <> 2 then
    raise exception 'Réception finale incohérente';
  end if;

  perform set_config('request.jwt.claim.sub',technician::text,true);
  if (select quantity from spare_parts where id=part) is distinct from 2 then
    raise exception 'Le stock de pièces ne reflète pas les réceptions';
  end if;
  perform reserve_maintenance_part(work_id,part,1);
  update work_orders set status='pris_en_charge' where id=work_id;
  insert into work_order_parts(clinic_id,work_order_id,part_id,quantity,created_by) values(c,work_id,part,1,technician);
  begin
    update work_orders set status='termine',action_taken='Roulette remplacée',equipment_outcome='en_service' where id=work_id;
    raise exception 'Fin de dépannage acceptée sans essai';
  exception when raise_exception then
    if sqlerrm not like 'Étape suivante indisponible%' then raise; end if;
  end;
  perform record_repair_test(work_id,'Essai fictif concluant');
  update work_orders set status='termine',action_taken='Roulette remplacée',equipment_outcome='en_service' where id=work_id;

  perform set_config('request.jwt.claim.sub',requester::text,true);
  insert into work_order_acceptances(work_order_id,signer_name,satisfied) values(work_id,'Service fictif',true);
  perform set_config('request.jwt.claim.sub',technician::text,true);
  update work_orders set status='cloture',closed_at=now(),closed_by=technician where id=work_id;
  if (select quantity from spare_parts where id=part) is distinct from 1
    or (select quantity from maintenance_part_reservations where work_order_id=work_id and part_id=part) is distinct from 0
    or (select status from work_orders where id=work_id) is distinct from 'cloture'
    or (select status from equipment where id=asset) is distinct from 'en_service' then
    raise exception 'Stock, réservation, intervention ou remise en service incohérents';
  end if;
end $$;
rollback;
