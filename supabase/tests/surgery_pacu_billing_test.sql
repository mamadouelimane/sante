begin;
do $$
declare
  c uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  nurse uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  patient uuid; room uuid; surgery uuid; record_id uuid; invoice uuid;
begin
  insert into clinics(id,name) values(c,'Recette bloc et réveil');
  insert into auth.users(id,email) values
    (doctor,'surgeon-bloc@example.invalid'),(nurse,'nurse-bloc@example.invalid'),(cashier,'cash-bloc@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (doctor,c,'Prescripteur fictif','medecin'),(nurse,c,'Infirmier fictif','infirmier'),(cashier,c,'Caisse fictive','caisse');
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into theatres(clinic_id,name) values(c,'Salle fictive') returning id into room;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',doctor::text,true);
  insert into surgeries(clinic_id,patient_id,theatre_id,surgeon_id,procedure,scheduled_at,duration_min,urgency)
  values(c,patient,room,doctor,'Intervention fictive',now(),35,'urgente') returning id into surgery;
  perform set_surgery_price(surgery,null,42000);
  update surgeries set checklist='{"sign_in":{"done":true},"time_out":{"done":true},"sign_out":{"done":true}}' where id=surgery;
  update surgeries set status='en_cours' where id=surgery;
  insert into anesthesia_records(surgery_id,technique,induction_at) values(surgery,'generale',now()) returning id into record_id;
  insert into surgical_counts(surgery_id,clinic_id,item,initial,added,final)
  values(surgery,c,'compresses',0,0,0),(surgery,c,'aiguilles',0,0,0),(surgery,c,'instruments',0,0,0);
  update surgeries set status='terminee',report='Compte rendu fictif' where id=surgery;
  update anesthesia_records set end_at=now() where id=record_id;
  if exists(select from surgeries where id=surgery and pacu_in_at is not null) then
    raise exception 'La fin d’anesthésie a enregistré l’arrivée du patient';
  end if;
  begin
    update surgeries set pacu_in_at=now() where id=surgery;
    raise exception 'L’arrivée en SSPI a été validée sans transmission';
  exception when raise_exception then
    if sqlerrm not like 'Confirmez l’arrivée%' then raise; end if;
  end;
  begin
    update anesthesia_records set pacu_out_at=now(),aldrete_out=10 where id=record_id;
    raise exception 'Sortie validée par la feuille d’anesthésie';
  exception when raise_exception then
    if sqlerrm not like 'Enregistrez la sortie%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',nurse::text,true);
  perform receive_pacu_handover(surgery,'Transmission fictive');
  if not exists (
    select from anesthesia_records r join surgeries s on s.id=r.surgery_id
    where r.id=record_id and r.pacu_in_at=s.pacu_in_at and s.pacu_in_at is not null
  ) then raise exception 'Arrivée non synchronisée'; end if;
  begin
    perform pacu_release(surgery,'ambulatoire','Sortie fictive');
    raise exception 'Sortie validée sans surveillance';
  exception when raise_exception then
    if sqlerrm not like 'Aucune surveillance%' then raise; end if;
  end;
  insert into pacu_observations(surgery_id,activity,respiration,circulation,consciousness,saturation,pain,nausea)
  values(surgery,2,2,2,2,2,0,0);
  perform pacu_release(surgery,'ambulatoire','Sortie fictive validée');
  if not exists (
    select from pacu_discharges d join surgeries s on s.id=d.surgery_id
    join anesthesia_records r on r.surgery_id=s.id
    where s.id=surgery and d.released_by=nurse and d.destination='ambulatoire'
      and s.pacu_out_at=r.pacu_out_at and r.aldrete_out=d.aldrete
  ) then raise exception 'Sortie de SSPI non synchronisée'; end if;

  perform set_config('request.jwt.claim.sub',cashier::text,true);
  invoice := bill_external_acts(patient);
  if (select total from invoices where id=invoice) is distinct from 42000
    or (select count(*) from invoice_items where invoice_id=invoice and ref_id=surgery and quantity=1) <> 1
    or exists (select from unbilled_items(patient,null) where ref_id=surgery) then
    raise exception 'Intervention absente, mal tarifée ou proposée deux fois';
  end if;
end $$;
rollback;
