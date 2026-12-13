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
rollback;
