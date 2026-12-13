begin;

insert into clinics(id,name,is_demo,whatsapp_phone_id) values
  ('0a113170-0000-4000-8000-000000000001','Hôpital de démonstration Gravity Santé',true,'100001');
insert into departments(id,clinic_id,name,code) values
  ('0a113170-0000-4000-8000-000000000002','0a113170-0000-4000-8000-000000000001','Neurologie','NEU'),
  ('0a113170-0000-4000-8000-000000000003','0a113170-0000-4000-8000-000000000001','ORL','ORL');
insert into auth.users(id,email) values
  ('0a113170-0000-4000-8000-000000000004','recette-secretariat@example.invalid'),
  ('0a113170-0000-4000-8000-000000000005','recette-medecin@example.invalid'),
  ('0a113170-0000-4000-8000-000000000006','demo.admin@example.invalid');
insert into profiles(id,clinic_id,department_id,full_name,role) values
  ('0a113170-0000-4000-8000-000000000004','0a113170-0000-4000-8000-000000000001','0a113170-0000-4000-8000-000000000002','Secrétariat Neurologie','secretariat'),
  ('0a113170-0000-4000-8000-000000000005','0a113170-0000-4000-8000-000000000001','0a113170-0000-4000-8000-000000000002','Praticien Neurologie','medecin'),
  ('0a113170-0000-4000-8000-000000000006','0a113170-0000-4000-8000-000000000001',null,'Compte partagé','admin');
insert into patients(clinic_id,first_name,last_name,file_number) values
  ('0a113170-0000-4000-8000-000000000001','Patient','Recette','FIRST-RECETTE');

set local role service_role;
do $$
declare
  r uuid;
begin
  r := submit_first_visit('NEU','Neurologie','+221000000001','morning',null,repeat('a',64));
  if r is null or first_visit_public_status(repeat('a',64)) is distinct from 'pending'
     or submit_first_visit('NEU','Neurologie','+221000000001','morning',null,repeat('b',64)) is not null
     or first_visit_public_status(repeat('b',64)) is not null then
    raise exception 'Référence absente ou réémise pendant un doublon';
  end if;
  if r is distinct from submit_first_visit('NEU','Neurologie','+221000000001','morning') then
    raise exception 'La demande renvoyée doit rester unique';
  end if;
  r := submit_voice_first_visit(repeat('a',64),'ORL','ORL','+221000000002');
  if r is distinct from submit_voice_first_visit(repeat('a',64),'NEU','Neurologie','+221000000004') then
    raise exception 'La reprise d’un même appel doit conserver sa demande initiale';
  end if;
  perform submit_first_visit(null,'Accueil central','+221000000003','any');
  if whatsapp_first_visit_step('0a113170-0000-4000-8000-000000000001','+221000000001','test-1','consent','0a113170-0000-4000-8000-000000000002') <> 'consent'
    or whatsapp_first_visit_step('0a113170-0000-4000-8000-000000000001','+221000000001','test-2','confirm',null) <> 'received'
    or whatsapp_first_visit_step('0a113170-0000-4000-8000-000000000001','+221000000001','test-2','confirm',null) <> 'duplicate' then
    raise exception 'Consentement ou idempotence WhatsApp incorrect';
  end if;
end $$;
reset role;

set local role anon;
do $$
begin
  begin
    perform first_visit_public_status(repeat('a',64));
    raise exception 'Un anonyme peut appeler la fonction de suivi directement';
  exception when insufficient_privilege then null;
  end;
  perform id from first_visit_requests;
  raise exception 'Un anonyme peut lire les demandes';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000006',true);
do $$
begin
  if exists (select id from first_visit_requests) then raise exception 'Compte partagé autorisé'; end if;
end $$;
select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000004',true);
do $$
declare
  r uuid;
begin
  select id into strict r from first_visit_requests;
  if not exists (select id from first_visit_requests where id = r and service_label = 'Neurologie') then
    raise exception 'Mauvais routage ou périmètre';
  end if;
  perform process_first_visit(r,'pending','retry');
  perform process_first_visit(r,'retry','reached');
  perform process_first_visit(r,'reached','booked','FIRST-RECETTE',
    '0a113170-0000-4000-8000-000000000005',now() + interval '2 days',20);
  if not exists (select id from first_visit_requests where id = r and status = 'booked' and appointment_id is not null)
     or (select count(*) from first_visit_events where request_id = r) <> 3 then
    raise exception 'Confirmation ou journal incomplet';
  end if;
end $$;

reset role;
insert into doctor_absences(clinic_id,doctor_id,start_date,end_date,reason)
values ('0a113170-0000-4000-8000-000000000001','0a113170-0000-4000-8000-000000000005',
  ((now()+interval '2 days') at time zone 'UTC')::date,((now()+interval '2 days') at time zone 'UTC')::date,'Recette');
set local role authenticated;
do $$
declare
  appointment uuid;
begin
  select id into strict appointment from staff_weekly_agenda(current_date) where department='Neurologie' and absent;
  perform set_appointment_preparation(appointment,false);
  if not exists(select 1 from staff_weekly_agenda(current_date) where id=appointment and preparation='pending') then
    raise exception 'Préparation absente de l’agenda du secrétariat';
  end if;
  begin
    perform set_appointment_preparation(appointment,true);
    raise exception 'Le secrétariat a validé un soin';
  exception when raise_exception then
    if sqlerrm <> 'Rôle de soins requis' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000005',true);
do $$
declare appointment uuid;
begin
  select id into strict appointment from staff_weekly_agenda(current_date) where department='Neurologie';
  perform set_appointment_preparation(appointment,true);
  if not exists(select 1 from staff_weekly_agenda(current_date) where id=appointment and preparation='done') then
    raise exception 'Préparation non répercutée';
  end if;
end $$;
select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000004',true);
reset role;
do $$ begin
  if first_visit_public_status(repeat('a',64)) is distinct from 'booked' then
    raise exception 'Confirmation non reportée dans le suivi public';
  end if;
end $$;
update profiles set role = 'accueil'
where id = '0a113170-0000-4000-8000-000000000004';

set local role authenticated;
do $$
declare
  appointment uuid;
  visit uuid;
begin
  select a.id into strict appointment
  from appointments a join patients p on p.id = a.patient_id
  where p.file_number = 'FIRST-RECETTE' and a.status = 'prevu';
  visit := check_in_appointment(appointment);
  if visit is null or visit is distinct from check_in_appointment(appointment)
     or (select count(*) from opd_visits where appointment_id = appointment) <> 1
     or not exists (select 1 from opd_visits where id = visit and status = 'attente')
     or not exists (select 1 from appointments where id = appointment and status = 'arrive') then
    raise exception 'Accueil du patient ou file d’attente incorrecte';
  end if;
end $$;

reset role;
do $$ begin
  if first_visit_public_status(repeat('a',64)) is distinct from 'arrived' then
    raise exception 'Arrivée non reportée dans le suivi public';
  end if;
  if not exists (select 1 from outbound_messages where to_phone = '+221000000001' and kind = 'confirmation_rdv' and channel = 'whatsapp') then
    raise exception 'Confirmation WhatsApp non préparée';
  end if;
  perform whatsapp_first_visit_step('0a113170-0000-4000-8000-000000000001','+221000000001','test-3','stop',null);
  if exists (select 1 from first_visit_requests where phone='+221000000001' and whatsapp_consent_at is not null) then
    raise exception 'Retrait WhatsApp non appliqué';
  end if;
end $$;
-- Un rendez-vous plus tôt doit conserver le patient et le praticien et libérer l'ancien créneau.
insert into appointments(id,clinic_id,patient_id,doctor_id,start_at,end_at,status)
select slot.id, p.clinic_id, p.id, '0a113170-0000-4000-8000-000000000005',
  now() + slot.delay, now() + slot.delay + interval '20 minutes', slot.status
from patients p cross join (values
  ('0a113170-0000-4000-8000-000000000011'::uuid, interval '6 days', 'prevu'),
  ('0a113170-0000-4000-8000-000000000012'::uuid, interval '4 days', 'annule'),
  ('0a113170-0000-4000-8000-000000000013'::uuid, interval '5 days', 'annule')
) slot(id, delay, status)
where p.file_number = 'FIRST-RECETTE';

insert into first_visit_requests(clinic_id, service_label, phone, availability, status, appointment_id, tracking_hash)
values ('0a113170-0000-4000-8000-000000000001','Neurologie','+221000000011','any','booked',
  '0a113170-0000-4000-8000-000000000011',repeat('c',64));

set local role authenticated;
do $$
declare
  original constant uuid := '0a113170-0000-4000-8000-000000000011';
  slot_one constant uuid := '0a113170-0000-4000-8000-000000000012';
  slot_two constant uuid := '0a113170-0000-4000-8000-000000000013';
  entry uuid;
  offer uuid;
begin
  perform set_appointment_waitlist(original, true);
  perform set_appointment_waitlist(original, true);
  select id into strict entry from appointment_waitlist where appointment_id = original;
  perform offer_appointment_slot(entry, slot_one, 'telephone');
  select id into strict offer from appointment_slot_offers where entry_id = entry and status = 'pending';
  perform answer_appointment_slot(offer, false);
  if not exists (select 1 from appointments where id = original and status = 'prevu') then
    raise exception 'Le refus a modifié le rendez-vous existant';
  end if;
  perform offer_appointment_slot(entry, slot_two, 'guichet');
  select id into strict offer from appointment_slot_offers where entry_id = entry and status = 'pending';
  perform answer_appointment_slot(offer, true);
  if not exists (
    select 1 from appointment_reallocations r join appointments a on a.id = r.replacement_id
    join appointments o on o.id = original
    where r.original_id = slot_two and r.accepted_by_contact = 'guichet'
      and a.status = 'prevu' and a.patient_id = o.patient_id and a.doctor_id = o.doctor_id and o.status = 'annule'
  ) or not exists (select 1 from appointment_waitlist where id = entry and closed_at is not null)
    then raise exception 'La réattribution ou son historique est incomplet';
  end if;
end $$;
reset role;
do $$ begin
  if first_visit_public_status(repeat('c',64)) is distinct from 'booked' then
    raise exception 'La référence ne suit pas le rendez-vous déplacé';
  end if;
end $$;

insert into patient_portal_accounts(patient_id,clinic_id,code_hash)
select id, clinic_id, repeat('d',64) from patients where file_number = 'FIRST-RECETTE';
insert into patient_portal_sessions(patient_id,clinic_id,token_hash,expires_at)
select id, clinic_id, repeat('e',64), now() + interval '30 minutes' from patients where file_number = 'FIRST-RECETTE';

do $$
declare
  old_slot constant uuid := '0a113170-0000-4000-8000-000000000013';
  free_slot constant uuid := '0a113170-0000-4000-8000-000000000012';
  original uuid;
  entry uuid;
  offer uuid;
begin
  select replacement_id into strict original from appointment_reallocations where original_id = old_slot;
  perform set_appointment_waitlist(original, true);
  select id into strict entry from appointment_waitlist where appointment_id = original;
  perform offer_appointment_slot(entry, free_slot, 'portail');
  select id into strict offer from portal_appointment_offers(repeat('e',64)) where status = 'pending';
  if exists(select 1 from portal_appointment_offers(repeat('f',64))) then
    raise exception 'Session inconnue autorisée à lire les propositions';
  end if;
  perform portal_answer_appointment_offer(repeat('e',64), offer, false);
  if not exists(select 1 from appointments where id = original and status = 'prevu')
     or not exists(select 1 from portal_appointment_offers(repeat('e',64)) where id = offer and status = 'declined') then
    raise exception 'Refus du portail incorrect';
  end if;
  perform offer_appointment_slot(entry, free_slot, 'portail');
  select id into strict offer from portal_appointment_offers(repeat('e',64)) where status = 'pending';
  perform portal_answer_appointment_offer(repeat('e',64), offer, true);
  if not exists(select 1 from portal_appointment_offers(repeat('e',64)) where id = offer and status = 'accepted')
      or not exists(select 1 from appointment_reallocations where original_id = free_slot and accepted_by_contact = 'portail')
      or first_visit_public_status(repeat('c',64)) is distinct from 'booked' then
    raise exception 'Confirmation du portail ou maintien de la référence incorrect';
  end if;
end $$;

do $$
declare
  appointment uuid;
  grant_id uuid;
  ref integer;
begin
  select replacement_id into strict appointment from appointment_reallocations
    where original_id = '0a113170-0000-4000-8000-000000000012';
  perform portal_create_appointment_delegation(repeat('e',64),appointment,'Accompagnant recette',repeat('4',64));
  if (select count(*) from portal_read_delegated_appointment(repeat('4',64))) <> 1
    or exists (select 1 from portal_read_delegated_appointment(repeat('5',64))) then
    raise exception 'Accès partagé incorrect';
  end if;
  select id into strict grant_id from portal_appointment_delegations where appointment_id = appointment and use_count = 1;
  perform portal_revoke_appointment_delegation(repeat('e',64),grant_id);
  if exists (select 1 from portal_read_delegated_appointment(repeat('4',64))) then
    raise exception 'Révocation inefficace';
  end if;
  ref := portal_submit_complaint(repeat('e',64),'0a113170-0000-4000-8000-000000000002','attente','Réclamation fictive de la recette');
  if ref is null or not exists (
    select 1 from complaints where number=ref and department_id='0a113170-0000-4000-8000-000000000002'
      and channel='portail' and status='recue' and patient_id is not null and due_at > received_at
  ) then raise exception 'Réclamation absente du registre Qualité'; end if;
end $$;
set local role anon;
do $$ begin
  perform portal_read_delegated_appointment(repeat('4',64));
  raise exception 'RPC de partage accessible directement aux anonymes';
exception when insufficient_privilege then null;
end $$;
reset role;

insert into wards(id,clinic_id,name)
values ('0a113170-0000-4000-8000-000000000020','0a113170-0000-4000-8000-000000000001','Neurologie recette');
insert into admissions(id,clinic_id,patient_id,ward_id,doctor_id)
select '0a113170-0000-4000-8000-000000000021',clinic_id,id,'0a113170-0000-4000-8000-000000000020','0a113170-0000-4000-8000-000000000005'
from patients where file_number = 'FIRST-RECETTE';

set local role authenticated;
select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000005',true);
select publish_discharge_plan('0a113170-0000-4000-8000-000000000021',null,'Consignes fictives de sortie','Suivi fictif',null);
reset role;
do $$
declare first_version uuid;
begin
  select id into strict first_version from portal_discharge_plans(repeat('e',64)) where version=1;
  if exists(select 1 from portal_discharge_plans(repeat('f',64))) then raise exception 'Plan exposé sans session'; end if;
  perform portal_ack_discharge_plan(repeat('e',64),first_version);
  perform portal_ack_discharge_plan(repeat('e',64),first_version);
  if not exists(select 1 from portal_discharge_plans(repeat('e',64)) where acknowledged_at is not null) then
    raise exception 'Accusé de lecture absent';
  end if;
end $$;

set local role authenticated;
do $$
declare first_version uuid;
begin
  select id into strict first_version from discharge_portal_publications where retired_at is null;
  perform publish_discharge_plan('0a113170-0000-4000-8000-000000000021',first_version,'Consignes révisées',null,null);
end $$;
reset role;
do $$ begin
  if (select count(*) from portal_discharge_plans(repeat('e',64))) <> 1
     or not exists(select 1 from portal_discharge_plans(repeat('e',64)) where version=2 and acknowledged_at is null) then
    raise exception 'Le patient doit lire la version révisée';
  end if;
end $$;

set local role authenticated;
do $$
declare current_version uuid;
begin
  select id into strict current_version from discharge_portal_publications where retired_at is null;
  perform publish_discharge_plan('0a113170-0000-4000-8000-000000000021',current_version,null,null,null);
end $$;
reset role;
do $$ begin
  if exists(select 1 from portal_discharge_plans(repeat('e',64))) then raise exception 'Plan retiré encore disponible'; end if;
end $$;

-- Report pour absence, échec de confirmation et nouvelle proposition.
insert into appointments(id,clinic_id,patient_id,doctor_id,start_at,end_at,status)
select slot.id, p.clinic_id, p.id, '0a113170-0000-4000-8000-000000000005',
  now() + slot.delay, now() + slot.delay + interval '20 minutes', slot.status
from patients p cross join (values
  ('0a113170-0000-4000-8000-000000000031'::uuid, interval '10 days', 'prevu'),
  ('0a113170-0000-4000-8000-000000000032'::uuid, interval '11 days', 'annule'),
  ('0a113170-0000-4000-8000-000000000033'::uuid, interval '12 days', 'annule')
) slot(id, delay, status) where p.file_number = 'FIRST-RECETTE';

insert into first_visit_requests(clinic_id,service_label,phone,availability,status,appointment_id,tracking_hash)
values ('0a113170-0000-4000-8000-000000000001','Neurologie','+221000000031','any','booked',
  '0a113170-0000-4000-8000-000000000031',repeat('6',64));

insert into doctor_absences(clinic_id,doctor_id,start_date,end_date,reason)
values ('0a113170-0000-4000-8000-000000000001','0a113170-0000-4000-8000-000000000005',
  ((now()+interval '10 days') at time zone 'UTC')::date,((now()+interval '10 days') at time zone 'UTC')::date,'Absence fictive');

select set_config('request.jwt.claim.sub','0a113170-0000-4000-8000-000000000004',true);

do $$
declare
  original constant uuid := '0a113170-0000-4000-8000-000000000031';
  blocked constant uuid := '0a113170-0000-4000-8000-000000000032';
  available constant uuid := '0a113170-0000-4000-8000-000000000033';
  entry uuid;
  initial_offer uuid;
  next_offer uuid;
  booked uuid;
  visit uuid;
  collision boolean := false;
begin
  perform set_appointment_waitlist(original,true);
  select id into strict entry from appointment_waitlist where appointment_id=original;
  perform offer_appointment_slot(entry,blocked,'portail');
  select id into strict initial_offer from portal_appointment_offers(repeat('e',64)) where status='pending';
  insert into appointments(clinic_id,patient_id,doctor_id,start_at,end_at)
    select clinic_id,patient_id,doctor_id,start_at,end_at from appointments where id=blocked;
  if not exists(select 1 from portal_appointment_offers(repeat('e',64)) where id=initial_offer and status='expired') then
    raise exception 'Créneau occupé encore proposé au patient';
  end if;
  begin
    perform portal_answer_appointment_offer(repeat('e',64),initial_offer,true);
  exception when raise_exception then
    if sqlerrm <> 'Ce créneau est déjà occupé' then raise; end if;
    collision := true;
  end;
  if not collision or first_visit_public_status(repeat('6',64)) is distinct from 'booked'
    or not exists(select 1 from appointments where id=original and status='prevu') then
    raise exception 'La confirmation échouée a modifié le rendez-vous initial';
  end if;
  perform offer_appointment_slot(entry,available,'portail');
  if not exists(select 1 from appointment_slot_offers where id=initial_offer and status='expired') then
    raise exception 'La proposition indisponible n’a pas été écartée';
  end if;
  select id into strict next_offer from portal_appointment_offers(repeat('e',64)) where status='pending';
  perform portal_answer_appointment_offer(repeat('e',64),next_offer,true);
  select replacement_id into strict booked from appointment_reallocations where original_id=available;
  visit := check_in_appointment(booked);
  if visit is null or visit is distinct from check_in_appointment(booked)
     or first_visit_public_status(repeat('6',64)) is distinct from 'arrived'
     or not exists(select 1 from appointments where id=original and status='annule') then
    raise exception 'Le report confirmé ne se poursuit pas correctement au guichet';
  end if;
end $$;
rollback;
