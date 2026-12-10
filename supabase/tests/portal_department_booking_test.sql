begin;

do $$
declare
  clinic uuid := gen_random_uuid();
  other_clinic uuid := gen_random_uuid();
  other_patient uuid := gen_random_uuid();
  department uuid;
  doctor uuid;
  patient uuid;
  code text;
  start_time_utc timestamptz := (current_date + 2 + time '09:00') at time zone 'UTC';
  booking uuid;
  channel text;
  tested integer := 0;
begin
  insert into clinics(id,name) values (clinic,'Recette portail'),(other_clinic,'Recette autre hôpital');
  insert into patients(id,clinic_id,first_name,last_name) values(other_patient,other_clinic,'Personne','Fictive');
  foreach code in array array[
    'CEX','MI','CAR','PNE','GAS','NEP','NEU','END','MIT','DER','RHU','HEM','ONC','RTH','PSY','GER','MPR',
    'CGD','ORT','NCH','URO','CCV','CPE','CPL','ORL','OPH','SMF','ODO','BLOC',
    'GYN','NEO','PED','SMI','LAB','ANP','BTS','IMG','EXP','PHA','STE','CDT','MTR','HYG','SOC'
  ] loop
    department := gen_random_uuid();
    doctor := gen_random_uuid();
    patient := gen_random_uuid();
    insert into departments(id,clinic_id,name,code) values(department,clinic,'Recette ' || code,code);
    insert into auth.users(id,email) values(doctor, lower(code) || '@booking.example.invalid');
    insert into profiles(id,clinic_id,department_id,full_name,role) values(doctor,clinic,department,'Médecin ' || code,'medecin');
    insert into patients(id,clinic_id,first_name,last_name) values(patient,clinic,'Patient',code);
    insert into booking_slots(clinic_id,doctor_id,weekday,start_time,end_time)
      values(clinic,doctor,extract(isodow from current_date+2),time '09:00',time '10:00');

    if (select count(*) from free_slots(clinic,null,current_date+2,1,department)) <> 4
       or exists(select 1 from free_slots(other_clinic,null,current_date+2,1,department)) then
      raise exception 'Créneaux mal filtrés : %', code;
    end if;

    booking := book_online(clinic,patient,doctor,start_time_utc,'portail',null);
    if not exists(select 1 from appointments where id=booking and patient_id=patient and doctor_id=doctor and source='portail' and status='prevu')
       or exists(select 1 from free_slots(clinic,doctor,current_date+2,1,department) f where f.start_at=start_time_utc) then
      raise exception 'Réservation non confirmée : %', code;
    end if;
    if book_online(clinic,patient,doctor,start_time_utc,'portail',null) is distinct from booking then
      raise exception 'Le renvoi de la même demande a créé un doublon : %', code;
    end if;
    tested := tested + 1;
  end loop;

  foreach channel in array array['ussd','whatsapp'] loop
    start_time_utc := start_time_utc + interval '15 minutes';
    booking := book_online(clinic,patient,doctor,start_time_utc,channel,null);
    if not exists(select 1 from appointments where id=booking and source=channel) then
      raise exception 'Canal non conservé : %', channel;
    end if;
  end loop;

  begin
    perform book_online(clinic,patient,doctor,start_time_utc + interval '15 minutes','portail',null);
    raise exception 'Quatrième réservation acceptée';
  exception when raise_exception then
    if sqlerrm <> 'Vous avez déjà 3 rendez-vous à venir' then raise; end if;
  end;
  begin
    perform book_online(clinic,other_patient,doctor,start_time_utc,'portail',null);
    raise exception 'Réservation interétablissement acceptée';
  exception when raise_exception then
    if sqlerrm <> 'Patient introuvable' then raise; end if;
  end;
  begin
    perform cancel_online(clinic,other_patient,booking);
    raise exception 'Annulation du rendez-vous d’autrui acceptée';
  exception when raise_exception then
    if sqlerrm <> 'Rendez-vous introuvable' then raise; end if;
  end;

  perform cancel_online(clinic,patient,booking);
  if not exists(select 1 from free_slots(clinic,doctor,current_date+2,1,department) f where f.start_at=start_time_utc) then
    raise exception 'Le créneau annulé reste indisponible';
  end if;
  if has_function_privilege('authenticated','free_slots(uuid, uuid, date, integer, uuid)','execute') then
    raise exception 'La recherche de créneaux du portail doit rester réservée au serveur';
  end if;
  raise notice '% services testés, plus les canaux USSD et WhatsApp au niveau SQL', tested;
end
$$;

rollback;
