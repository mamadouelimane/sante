begin;
insert into clinics(id,name) values
 ('38000000-0000-4000-8000-000000000001','Émetteur fictif'),
 ('38000000-0000-4000-8000-000000000002','Receveur fictif'),
 ('38000000-0000-4000-8000-000000000003','Tiers fictif');
insert into auth.users(id,email) values
 ('38000000-0000-4000-8000-000000000011','emetteur@example.invalid'),
 ('38000000-0000-4000-8000-000000000012','receveur@example.invalid'),
 ('38000000-0000-4000-8000-000000000013','tiers@example.invalid');
insert into profiles(id,clinic_id,full_name,role) values
 ('38000000-0000-4000-8000-000000000011','38000000-0000-4000-8000-000000000001','Médecin émetteur','medecin'),
 ('38000000-0000-4000-8000-000000000012','38000000-0000-4000-8000-000000000002','Médecin receveur','medecin'),
 ('38000000-0000-4000-8000-000000000013','38000000-0000-4000-8000-000000000003','Médecin tiers','medecin');
insert into patients(id,clinic_id,first_name,last_name) values
 ('38000000-0000-4000-8000-000000000021','38000000-0000-4000-8000-000000000001','Patient','Fictif');
insert into er_visits(id,clinic_id,patient_id,triage,complaint) values
 ('38000000-0000-4000-8000-000000000031','38000000-0000-4000-8000-000000000001','38000000-0000-4000-8000-000000000021',4,'Recette');
update er_visits set status='en_soins' where id='38000000-0000-4000-8000-000000000031';
insert into partner_facilities(id,clinic_id,linked_clinic_id,name) values
 ('38000000-0000-4000-8000-000000000041','38000000-0000-4000-8000-000000000001','38000000-0000-4000-8000-000000000002','Receveur fictif');

set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000011',true);
insert into external_transfers(id,clinic_id,patient_id,er_visit_id,facility_id,reason) values
 ('38000000-0000-4000-8000-000000000051','38000000-0000-4000-8000-000000000001','38000000-0000-4000-8000-000000000021','38000000-0000-4000-8000-000000000031','38000000-0000-4000-8000-000000000041','Recette');
do $$
begin
  begin
    update external_transfers set status='accepte',contacted_name='Usurpation' where id='38000000-0000-4000-8000-000000000051';
    raise exception 'Accord saisi par l’émetteur';
  exception when raise_exception then
    if sqlerrm not like 'Cette étape relève%' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000013',true);
do $$
begin
  if exists (select from incoming_er_transfers()) then raise exception 'Fuite interétablissement'; end if;
  begin
    perform respond_to_er_transfer('38000000-0000-4000-8000-000000000051','accepte');
    raise exception 'Accord saisi par un tiers';
  exception when raise_exception then
    if sqlerrm not like 'Cette étape n’est plus%' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000012',true);
select respond_to_er_transfer('38000000-0000-4000-8000-000000000051','accepte');
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000011',true);
select send_er_transfer_documents('38000000-0000-4000-8000-000000000051','Lettre fictive','Résumé fictif');
select add_er_transfer_attachment('38000000-0000-4000-8000-000000000051','recette.pdf',encode(convert_to('%PDF-1.4 recette','UTF8'),'base64'));
update external_transfers set status='parti',transport='ambulance',doc_letter=true,doc_summary=true
 where id='38000000-0000-4000-8000-000000000051';
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000012',true);
do $$
begin
  if not exists(select from read_er_transfer_attachment('38000000-0000-4000-8000-000000000051',
    (er_transfer_attachment_index('38000000-0000-4000-8000-000000000051')->'files'->0->>'id')::uuid) where filename='recette.pdf') then
    raise exception 'Pièce absente chez le receveur';
  end if;
  if not exists(select from read_er_transfer_documents('38000000-0000-4000-8000-000000000051') where letter='Lettre fictive' and not origin) then
    raise exception 'Dossier absent chez le receveur';
  end if;
  begin
    perform return_er_transfer_report('38000000-0000-4000-8000-000000000051','Compte rendu prématuré');
    raise exception 'Retour possible avant l’arrivée';
  exception when raise_exception then
    if sqlerrm not like 'Le receveur doit%' then raise; end if;
  end;
end $$;
select respond_to_er_transfer('38000000-0000-4000-8000-000000000051','recu');
do $$
begin
  if not exists(select from incoming_er_transfers() where status='recu' and received_at >= departure_at) then
    raise exception 'Confirmation absente de la file';
  end if;
  if exists(select from er_visits where id='38000000-0000-4000-8000-000000000031') then raise exception 'Dossier source exposé'; end if;
end $$;
select return_er_transfer_report('38000000-0000-4000-8000-000000000051','Compte rendu fictif');
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000013',true);
do $$
begin
  if exists(select from read_er_transfer_documents('38000000-0000-4000-8000-000000000051')) then raise exception 'Dossier divulgué au tiers'; end if;
end $$;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000011',true);
do $$
begin
  if not exists(select from read_er_transfer_documents('38000000-0000-4000-8000-000000000051') where origin and report='Compte rendu fictif'
    and sender='Médecin émetteur' and reporter='Médecin receveur' and reported_at >= sent_at) then
    raise exception 'Compte rendu source absent ou sans traçabilité';
  end if;
end $$;
do $$
begin
  if not exists(select from notifications where title='Compte rendu de transfert reçu'
    and link like '%38000000-0000-4000-8000-000000000051/dossier' and patient_id is null) then
    raise exception 'Notification de retour absente';
  end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from notifications where title='Dossier de transfert disponible'
    and user_id='38000000-0000-4000-8000-000000000012'
    and link like '%38000000-0000-4000-8000-000000000051/dossier') <> 1 then
    raise exception 'Notification du receveur absente ou dupliquée';
  end if;
  if remind_er_transfer_report_reading('38000000-0000-4000-8000-000000000051') <> 0 then raise exception 'Relance prématurée'; end if;
  update er_transfer_documents set reported_at=now()-interval '25 hours' where transfer_id='38000000-0000-4000-8000-000000000051';
  if remind_er_transfer_report_reading('38000000-0000-4000-8000-000000000051') <> 1 then raise exception 'Relance non envoyée'; end if;
  if remind_er_transfer_report_reading('38000000-0000-4000-8000-000000000051') <> 0 then raise exception 'Relance dupliquée'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000011',true);
select acknowledge_er_transfer_report('38000000-0000-4000-8000-000000000051');
select set_config('request.jwt.claim.sub','38000000-0000-4000-8000-000000000012',true);
do $$
begin
  if er_transfer_attachment_index('38000000-0000-4000-8000-000000000051')->>'acknowledged_by' is distinct from 'Médecin émetteur' then
    raise exception 'Accusé de lecture absent chez le receveur';
  end if;
end $$;
rollback;
