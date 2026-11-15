-- Tests du schéma : à lancer sur une base de test (pas en production)
\set ON_ERROR_STOP 0
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','admin@a.sn'),
 ('00000000-0000-0000-0000-00000000000b','admin@b.sn'),
 ('00000000-0000-0000-0000-0000000000a2','medecin@a.sn'),
 ('00000000-0000-0000-0000-0000000000a3','labo@a.sn'),
 ('00000000-0000-0000-0000-0000000000a4','caisse@a.sn');

create or replace function as_user(u uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', u::text, false); end $$;

set role authenticated;
-- 1. Inscription : chaque admin crée sa clinique
select as_user('00000000-0000-0000-0000-00000000000a');
select create_clinic('Clinique A','Admin A') is not null as "1a clinique A créée";
select as_user('00000000-0000-0000-0000-00000000000b');
select create_clinic('Clinique B','Admin B') is not null as "1b clinique B créée";
reset role;
-- le personnel est créé côté serveur (clé service) ; on le simule ici
insert into profiles(id, clinic_id, full_name, role)
select '00000000-0000-0000-0000-0000000000a2', id, 'Dr Diallo', 'medecin' from clinics where name='Clinique A';
insert into profiles(id, clinic_id, full_name, role)
select '00000000-0000-0000-0000-0000000000a3', id, 'Labo Ndiaye', 'labo' from clinics where name='Clinique A';
insert into profiles(id, clinic_id, full_name, role)
select '00000000-0000-0000-0000-0000000000a4', id, 'Caisse Fall', 'caisse' from clinics where name='Clinique A';
set role authenticated;

-- 2. Admin A configure et enregistre un patient
select as_user('00000000-0000-0000-0000-00000000000a');
insert into services(clinic_id,name,price) values (current_clinic_id(),'Consultation générale',10000);
insert into patients(clinic_id,first_name,last_name,phone) values (current_clinic_id(),'Awa','Sarr','771234567');
insert into patients(clinic_id,first_name,last_name) values (current_clinic_id(),'Moussa','Ba');
select file_number as "2 n° dossiers auto" from patients order by file_number;

-- 3. Admin B ne voit rien de la clinique A
select as_user('00000000-0000-0000-0000-00000000000b');
select count(*) = 0 as "3 isolation : B ne voit pas les patients de A" from patients;
insert into patients(clinic_id,first_name,last_name) select id,'Pirate','X' from clinics limit 1;
select count(*) = 0 as "3b B ne voit aucune autre clinique" from clinics where name='Clinique A';

-- 4. RDV : pas de chevauchement pour un même médecin
select as_user('00000000-0000-0000-0000-00000000000a');
insert into appointments(clinic_id,patient_id,doctor_id,start_at,end_at)
 select current_clinic_id(), id, '00000000-0000-0000-0000-0000000000a2', '2026-11-16 09:00+00','2026-11-16 09:30+00' from patients where last_name='Sarr';
\echo '4 le RDV qui chevauche doit être REFUSÉ :'
insert into appointments(clinic_id,patient_id,doctor_id,start_at,end_at)
 select current_clinic_id(), id, '00000000-0000-0000-0000-0000000000a2', '2026-11-16 09:15+00','2026-11-16 09:45+00' from patients where last_name='Ba';

-- 5. OPD : numéro de file et notes réservées aux soignants
insert into opd_visits(clinic_id,patient_id,doctor_id) select current_clinic_id(), id, '00000000-0000-0000-0000-0000000000a2' from patients order by file_number;
select array_agg(queue_number order by queue_number) as "5 numéros de file" from opd_visits;
select as_user('00000000-0000-0000-0000-0000000000a2');
insert into opd_notes(visit_id,clinic_id,diagnosis) select id, clinic_id, 'Paludisme simple' from opd_visits where queue_number=1;
select count(*) = 1 as "5b le médecin voit ses notes" from opd_notes;
select as_user('00000000-0000-0000-0000-0000000000a4');
select count(*) = 0 as "5c la caisse ne voit PAS les diagnostics" from opd_notes;

-- 6. Facture : numérotation, totaux, paiement partiel, refus du trop-perçu
insert into invoices(clinic_id,patient_id) select current_clinic_id(), id from patients where last_name='Sarr';
insert into invoice_items(invoice_id,clinic_id,kind,label,quantity,unit_price) select id, clinic_id,'consultation','Consultation',1,10000 from invoices;
insert into invoice_items(invoice_id,clinic_id,kind,label,quantity,unit_price) select id, clinic_id,'examen','Goutte épaisse',1,5000 from invoices;
update invoices set discount = 1000;
select number, subtotal, total, status as "6 facture" from invoices;
insert into payments(invoice_id,clinic_id,amount,method) select id, clinic_id, 4000, 'wave' from invoices;
select paid, status as "6b après 4000 Wave" from invoices;
\echo '6c le trop-perçu doit être REFUSÉ :'
insert into payments(invoice_id,clinic_id,amount,method) select id, clinic_id, 20000, 'especes' from invoices;
insert into payments(invoice_id,clinic_id,amount,method) select id, clinic_id, 10000, 'especes' from invoices;
select paid, status = 'payee' as "6d soldée" from invoices;

-- 7. Rôles : le labo ne peut pas créer de facture, la caisse ne peut pas modifier les tarifs
select as_user('00000000-0000-0000-0000-0000000000a3');
\echo '7 le labo ne doit PAS pouvoir créer de facture :'
insert into invoices(clinic_id,patient_id) select current_clinic_id(), id from patients limit 1;
select as_user('00000000-0000-0000-0000-0000000000a4');
update services set price = 1;
select price = 10000 as "7b tarif inchangé par la caisse" from services;

-- 8. Journal d'audit visible par l'admin seulement
select as_user('00000000-0000-0000-0000-00000000000a');
select count(*) > 0 as "8 audit visible par l'admin" from audit_log;
select as_user('00000000-0000-0000-0000-0000000000a4');
select count(*) = 0 as "8b audit invisible pour la caisse" from audit_log;
