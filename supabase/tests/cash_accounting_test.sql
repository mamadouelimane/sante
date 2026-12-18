begin;
do $$
declare
  c uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  accountant uuid := gen_random_uuid();
  administrator uuid := gen_random_uuid();
  patient uuid; inv uuid; second_inv uuid; cancelled uuid;
  session_id_test uuid; receipt uuid; advance_id uuid; token uuid := gen_random_uuid(); lines jsonb;
begin
  insert into clinics(id,name) values(c,'Recette caisse');
  insert into auth.users(id,email) values
    (cashier,'cashier@example.invalid'), (accountant,'accountant@example.invalid'), (administrator,'admin@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (cashier,c,'Caisse fictive','caisse'), (accountant,c,'Comptable fictif','comptable'), (administrator,c,'Admin fictif','admin');
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into invoices(clinic_id,patient_id) values(c,patient) returning id into inv;
  insert into invoices(clinic_id,patient_id) values(c,patient) returning id into second_inv;
  insert into invoices(clinic_id,patient_id) values(c,patient) returning id into cancelled;
  insert into invoice_items(clinic_id,invoice_id,kind,label,quantity,unit_price) values
    (c,inv,'autre','Acte A fictif',1,5000), (c,second_inv,'autre','Acte B fictif',1,2000),
    (c,cancelled,'autre','Acte annulable fictif',1,6000);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',cashier::text,true);
  session_id_test := open_cash_session(1000);
  lines := jsonb_build_array(jsonb_build_object('invoice_id',inv,'amount',2500),
                              jsonb_build_object('invoice_id',second_inv,'amount',2000));
  receipt := collect_patient_invoices(patient,token,'especes',null,lines);
  if collect_patient_invoices(patient,token,'especes',null,lines) is distinct from receipt then
    raise exception 'Référence de versement modifiée au rejeu';
  end if;
  begin
    perform collect_patient_invoices(patient,gen_random_uuid(),'especes',null,
      jsonb_build_array(jsonb_build_object('invoice_id',inv,'amount',2501)));
    raise exception 'Le trop-perçu a été accepté';
  exception when raise_exception then
    if sqlerrm not like 'Le paiement dépasse%' and sqlerrm not like 'Montant supérieur%' then raise; end if;
  end;
  perform collect_patient_invoices(patient,gen_random_uuid(),'carte',null,
    jsonb_build_array(jsonb_build_object('invoice_id',inv,'amount',2500)));
  advance_id := receive_deposit(patient,'provision',700,'especes','Recette avance',null,null);
  perform refund_deposit(advance_id,200,'especes','Recette remboursement');

  perform set_config('request.jwt.claim.sub',administrator::text,true);
  perform cash_drop(session_id_test,500,'Remise fictive au coffre');
  if my_cash_session_expected(session_id_test) is not null then
    raise exception 'Le montant de la caisse personnelle est visible depuis un autre compte';
  end if;
  perform set_config('request.jwt.claim.sub',cashier::text,true);
  if my_cash_session_expected(session_id_test) is distinct from 5500 then
    raise exception 'Le montant affiché doit intégrer la provision, le remboursement et la remise au coffre';
  end if;
  if close_cash_session(5500,null) is distinct from session_id_test then
    raise exception 'Session incorrecte à la clôture';
  end if;
  if my_cash_session_expected(session_id_test) is not null
     or not exists(select from cash_sessions where id=session_id_test and expected_cash=5500 and difference=0)
     or (select count(*) from payments where session_id=session_id_test) <> 3 then
    raise exception 'Clôture de caisse ou nombre de paiements incorrect';
  end if;

  perform set_config('request.jwt.claim.sub',accountant::text,true);
  perform post_pending(current_date);
  perform set_config('request.jwt.claim.sub',administrator::text,true);
  update invoices set status='annulee', cancel_reason='Annulation fictive' where id=cancelled;
  perform set_config('request.jwt.claim.sub',accountant::text,true);
  perform post_pending(current_date);
  perform post_pending(current_date);
  if (select count(*) from journal_entries where clinic_id=c and status='validee') <> 7
    or (select count(*) from journal_entries where clinic_id=c and source_type='paiement') <> 3
    or not exists (
      select from journal_entries rev join journal_entries orig on orig.id=rev.reverses
      where rev.clinic_id=c and rev.source_type='annulation' and orig.source_type='facture' and rev.source_id=cancelled
    )
    or exists (
      select from journal_entries j left join entry_lines l on l.entry_id=j.id where j.clinic_id=c
      group by j.id having count(l.id)<2 or sum(l.debit)<>sum(l.credit)
    ) then
    raise exception 'Écritures incomplètes, doublonnées ou déséquilibrées';
  end if;
end $$;
rollback;
