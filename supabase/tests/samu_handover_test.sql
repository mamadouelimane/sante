begin;
insert into clinics(id,name) values('33030000-0000-4000-8000-000000000001','SAMU recette');
insert into auth.users(id,email) values('33030000-0000-4000-8000-000000000011','samu@example.invalid');
insert into profiles(id,clinic_id,full_name,role)
 values('33030000-0000-4000-8000-000000000011','33030000-0000-4000-8000-000000000001','Infirmier recette','infirmier');
insert into ambulances(id,clinic_id,call_sign,kind)
 values('33030000-0000-4000-8000-000000000021','33030000-0000-4000-8000-000000000001','SAMU-REC','secours'),
 ('33030000-0000-4000-8000-000000000022','33030000-0000-4000-8000-000000000001','SAMU-SECOURS','secours');
insert into auth.users(id,email) values('33030000-0000-4000-8000-000000000012','chef-samu-test@example.invalid');
insert into profiles(id,clinic_id,full_name,role)
 values('33030000-0000-4000-8000-000000000012','33030000-0000-4000-8000-000000000001','Responsable urgences','medecin');
insert into departments(clinic_id,name,code,head_id)
 values('33030000-0000-4000-8000-000000000001','Urgences','URG','33030000-0000-4000-8000-000000000012');
set local role authenticated;
select set_config('request.jwt.claim.sub','33030000-0000-4000-8000-000000000011',true);
do $$
declare
  a uuid := '33030000-0000-4000-8000-000000000021';
  b uuid := '33030000-0000-4000-8000-000000000022';
  c uuid;
  v uuid;
  r uuid;
  incident uuid;
begin
  c := take_call(null,null,'Lieu fictif',null,null,'Recette SAMU',1,'Patient Fictif',null,null);
  perform regulate_call(c,'P2','ambulance',null);
  perform dispatch_ambulance(c,a);
  perform call_step(c,'sur_place',null,'Bilan sur place');
  perform call_step(c,'transport',null,'Bilan de transport');
  begin
    perform confirm_ambulance_handover(c);
    raise exception 'Remise prématurée acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Le passage aux urgences%' then raise; end if;
  end;
  perform ambulance_position(a,14.65,-17.42);
  if not exists(select from ambulances where id=a and lat=14.65 and lng=-17.42 and position_at is not null) then
    raise exception 'Position non enregistrée';
  end if;
  perform reassign_samu_vehicle(c,a,b,'Panne fictive');
  if not exists(select from samu_vehicle_reassignments where call_id=c and previous_vehicle=a and replacement_vehicle=b and phase='transport')
    or not exists(select from emergency_calls where id=c and status='transport' and ambulance_id=b)
    or not exists(select from ambulances where id=a and status='indisponible') then
    raise exception 'Réaffectation non traçable';
  end if;
  begin
    perform reassign_samu_vehicle(c,a,b,'Seconde tentative');
    raise exception 'Réaffectation périmée acceptée';
  exception when raise_exception then
    if sqlerrm not like 'L’affectation a changé%' then raise; end if;
  end;
  perform set_samu_transport_eta(c,12);
  perform publish_samu_live_position(c,b,14.67,-17.46);
  if not exists(select from samu_live_missions(c,true) where vehicle='SAMU-SECOURS' and latitude=14.67
    and eta between now()+interval '11 minutes' and now()+interval '13 minutes' and eta_source='transport') then
    raise exception 'Position ou heure estimée absente du suivi';
  end if;
  begin
    perform publish_samu_live_position(c,a,14.68,-17.46);
    raise exception 'Position du véhicule remplacé acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Cette ambulance%' then raise; end if;
  end;
  reset role;
  update emergency_calls set transport_eta=now()-interval '1 minute' where id=c;
  set local role authenticated;
  perform read_samu_tracking_receipts('samu',c);
  select incident_id into incident from read_samu_tracking_receipts('samu',c) where kind='retard';
  if incident is null then raise exception 'Alerte de retard absente'; end if;
  perform ack_samu_tracking(incident,'samu');
  if not exists(select from read_samu_tracking_receipts('samu',c) where received_at is not null)
    or not exists(select from read_samu_tracking_receipts('urgences',c) where received_at is null) then
    raise exception 'Accusés non indépendants';
  end if;
  reset role;
  update samu_tracking_receipts set reminded_at=now()-interval '3 minutes' where incident_id=incident;
  perform evaluate_samu_tracking('33030000-0000-4000-8000-000000000001');
  perform evaluate_samu_tracking('33030000-0000-4000-8000-000000000001');
  if (select count(*) from notifications where title='Escalade urgences · arrivée estimée dépassée'
      and user_id='33030000-0000-4000-8000-000000000012') <> 1
    or exists(select from notifications where title like 'Escalade SAMU%') then
    raise exception 'Escalade absente, dupliquée ou envoyée à une équipe ayant confirmé';
  end if;
  set local role authenticated;
  begin
    perform manage_samu_escalation(incident,'urgences','prise_en_charge',null);
    raise exception 'Un non-responsable a pris en charge';
  exception when raise_exception then
    if sqlerrm not like 'Action réservée%' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','33030000-0000-4000-8000-000000000012',true);
  begin
    perform manage_samu_escalation(incident,'urgences','cloture','Fermeture avant traitement');
    raise exception 'Clôture prématurée acceptée';
  exception when raise_exception then
    if sqlerrm not like 'Étape indisponible%' then raise; end if;
  end;
  perform manage_samu_escalation(incident,'urgences','prise_en_charge',null);
  perform manage_samu_escalation(incident,'urgences','cloture','Motif fictif');
  if not exists(select from list_samu_escalations('urgences',c,incident)
      where handled_by='Responsable urgences' and closed_by='Responsable urgences'
        and closed_at>=handled_at and closure_reason='Motif fictif') then
    raise exception 'Historique de clôture absent';
  end if;
  perform set_config('request.jwt.claim.sub','33030000-0000-4000-8000-000000000011',true);
  v := call_arrive(c,4,null);
  if exists(select from samu_live_missions(c,false)) then raise exception 'Mission arrivée toujours active'; end if;
  if not exists(select from ambulances where id=b and status='engagee') then raise exception 'Ambulance libérée trop tôt'; end if;
  perform confirm_ambulance_handover(c);
  if not exists(select from ambulance_handover_receipts where call_id=c and emergency_visit_id=v)
    or not exists(select from ambulances where id=b and status='disponible') then raise exception 'Remise ou libération manquante'; end if;
  r := take_call(null,null,'Autre lieu fictif',null,null,'Deuxième trajet',1,null,null,null);
  perform regulate_call(r,'P2','ambulance',null);
  perform dispatch_ambulance(r,b);
  perform confirm_ambulance_handover(c);
  if not exists(select from ambulances where id=b and status='engagee') then raise exception 'La remise répétée a libéré le nouveau trajet'; end if;
end $$;
rollback;
