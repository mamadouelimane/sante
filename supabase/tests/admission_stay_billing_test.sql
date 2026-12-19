begin;
do $$
declare
  c uuid := gen_random_uuid();
  nurse uuid := gen_random_uuid();
  cashier uuid := gen_random_uuid();
  patient uuid; ward uuid; bed_a uuid; bed_b uuid; stay uuid; request uuid; invoice uuid;
begin
  insert into clinics(id,name,require_icd) values(c,'Recette séjour et facturation',false);
  insert into auth.users(id,email) values(nurse,'ward-stay@example.invalid'),(cashier,'cash-stay@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (nurse,c,'Unité fictive','infirmier'),(cashier,c,'Caisse fictive','caisse');
  insert into patients(clinic_id,first_name,last_name) values(c,'Patient','Fictif') returning id into patient;
  insert into wards(clinic_id,name,daily_rate) values(c,'Unité fictive',17000) returning id into ward;
  insert into beds(clinic_id,ward_id,number) values(c,ward,'A') returning id into bed_a;
  insert into beds(clinic_id,ward_id,number) values(c,ward,'B') returning id into bed_b;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',nurse::text,true);
  insert into bed_requests(patient_id,ward_id,origin,priority,reason)
  values(patient,ward,'consultation','normale','Demande fictive') returning id into request;
  insert into admissions(clinic_id,patient_id,ward_id,bed_id,admitted_at)
  values(c,patient,ward,bed_a,now()-interval '30 hours') returning id into stay;
  if not exists(select from bed_requests where id=request and admission_id=stay and status='attribuee')
    or (select status from beds where id=bed_a) is distinct from 'occupe' then
    raise exception 'Demande de lit ou occupation incohérente';
  end if;
  update admissions set bed_id=bed_b where id=stay;
  update admissions set status='sortie',discharge_summary='Compte rendu fictif' where id=stay;
  if (select count(*) from beds where id in (bed_a,bed_b) and status='nettoyage') <> 2
    or (select count(*) from admission_beds where admission_id=stay and to_at is not null) <> 2 then
    raise exception 'Lits ou historique non libérés pour le nettoyage';
  end if;
  perform change_bed_availability(bed_b,'libre','Contrôle fictif conforme');
  if not exists(select from bed_cleaning_checks where bed_id=bed_b and checked_by=nurse) then
    raise exception 'Contrôle de nettoyage absent';
  end if;
  begin
    perform bill_admission_stay(stay);
    raise exception 'Facturation accessible depuis le compte infirmier';
  exception when raise_exception then
    if sqlerrm <> 'Accès facturation requis' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',cashier::text,true);
  if not exists (select from stay_billing_cases('Patient Fictif') where id=stay and discharged_at is not null) then
    raise exception 'Le séjour clos ne figure pas dans la vue de facturation de la caisse';
  end if;
  invoice := bill_admission_stay(stay);
  if (select total from invoices where id=invoice and admission_id=stay) is distinct from 34000
    or (select sum(quantity) from invoice_items where invoice_id=invoice and kind='sejour') is distinct from 2 then
    raise exception 'Nombre de journées ou total incorrect';
  end if;
  begin
    perform bill_admission_stay(stay);
    raise exception 'Le séjour a été facturé deux fois';
  exception when raise_exception then
    if sqlerrm not like 'Tout est déjà facturé%' then raise; end if;
  end;
  if (select count(*) from invoices where admission_id=stay) <> 1 then
    raise exception 'Une facture vide a été conservée';
  end if;
  perform set_config('request.jwt.claim.sub',nurse::text,true);
  if exists (select from stay_billing_cases('')) then
    raise exception 'La recherche financière est accessible au compte infirmier';
  end if;
end $$;
rollback;
