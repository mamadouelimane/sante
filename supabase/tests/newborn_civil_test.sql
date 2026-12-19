begin;
do $$
declare
  c uuid := gen_random_uuid();
  nurse uuid := gen_random_uuid();
  clerk uuid := gen_random_uuid();
  mother uuid; ward uuid; stay uuid; pregnancy uuid; delivery uuid; first_baby uuid; second_baby uuid;
  first_doc uuid; second_doc uuid;
  before_midnight timestamptz := '2026-03-10 23:54:00+00';
  after_midnight timestamptz := '2026-03-11 00:07:00+00';
  child jsonb := '{"alive":true,"sex":"F","weight_g":2900,"apgar1":9,"apgar5":10,"resuscitated":false,"breastfed_1h":false,"vitamin_k":false,"bcg":false,"polio0":false,"hepb0":false}';
  details jsonb;
begin
  insert into clinics(id,name) values(c,'Maternité fictive');
  insert into auth.users(id,email) values(nurse,'maternity-nurse@example.invalid'),(clerk,'civil-clerk@example.invalid');
  insert into profiles(id,clinic_id,full_name,role) values
    (nurse,c,'Soignant fictif','infirmier'),(clerk,c,'Agent fictif','accueil');
  insert into patients(clinic_id,first_name,last_name,sex) values(c,'Mère','Fictive','F') returning id into mother;
  insert into wards(clinic_id,name,kind) values(c,'Maternité fictive','maternite') returning id into ward;
  insert into admissions(clinic_id,patient_id,ward_id) values(c,mother,ward) returning id into stay;
  insert into pregnancies(clinic_id,patient_id,lmp,edd)
  values(c,mother,'2025-06-04','2026-03-11') returning id into pregnancy;
  details := jsonb_build_object('delivered_at', before_midnight, 'mode','voie_basse','labour_onset','spontane',
    'presentation','cephalique','amtsl',true,'complications','[]'::jsonb,'ga_weeks',40);

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',nurse::text,true);
  begin
    perform record_delivery_with_newborns(pregnancy,details,
      jsonb_build_array(child || jsonb_build_object('born_at',after_midnight),child || jsonb_build_object('born_at',before_midnight)));
    raise exception 'L’ordre des heures de naissance a été ignoré';
  exception when raise_exception then
    if sqlerrm not like 'L’heure de naissance%' then raise; end if;
  end;
  if exists(select from deliveries where pregnancy_id=pregnancy)
    or exists(select from patients where mother_id=mother) then
    raise exception 'Le refus a laissé un dossier partiel';
  end if;

  delivery := record_delivery_with_newborns(pregnancy,details,jsonb_build_array(
    child || jsonb_build_object('born_at',before_midnight,'bcg',true,'hepb0',true,'polio0',true),
    child || jsonb_build_object('born_at',after_midnight,'sex','M')
  ));
  if not exists (select from deliveries where id=delivery and admission_id=stay)
    or (select count(distinct n.patient_id) from newborns n join patients p on p.id=n.patient_id
        where n.delivery_id=delivery and p.mother_id=mother and p.birth_date=(n.born_at at time zone 'Africa/Dakar')::date) <> 2
    or (select status from pregnancies where id=pregnancy) is distinct from 'accouchee' then
    raise exception 'L’accouchement et les deux dossiers patients ne sont pas reliés';
  end if;
  select id into strict first_baby from newborns where delivery_id=delivery and rank=1;
  select id into strict second_baby from newborns where delivery_id=delivery and rank=2;
  if (select count(*) from vaccinations v join newborns n on n.patient_id=v.patient_id
      where n.id=first_baby and v.given_on='2026-03-10'
        and (v.vaccine,v.dose) in (('BCG',1),('HEPB',0),('VPO',0))) <> 3
    or exists(select from vaccinations v join newborns n on n.patient_id=v.patient_id where n.id=second_baby) then
    raise exception 'Vaccinations reportées au mauvais carnet ou à la mauvaise date';
  end if;

  perform set_config('request.jwt.claim.sub',clerk::text,true);
  begin
    perform prepare_birth_declaration(first_baby,'{}');
    raise exception 'Une déclaration sans nom confirmé a été créée';
  exception when raise_exception then
    if sqlerrm not like 'Renseignez le prénom%' then raise; end if;
  end;
  first_doc := prepare_birth_declaration(first_baby,'{"enfant_prenom":"Amaya","enfant_nom":"Fictive"}');
  second_doc := prepare_birth_declaration(second_baby,'{"enfant_prenom":"Ilyan","enfant_nom":"Fictive"}');
  if first_doc = second_doc or prepare_birth_declaration(first_baby,'{}') is distinct from first_doc
    or not exists(select from civil_declarations where id=first_doc and data->>'rang'='1' and data->>'enfant_prenom'='Amaya'
      and (data->>'ne_le')::timestamptz=before_midnight and status='a_transmettre')
    or not exists(select from civil_declarations where id=second_doc and data->>'rang'='2' and data->>'enfant_prenom'='Ilyan'
      and (data->>'ne_le')::timestamptz=after_midnight and status='a_transmettre')
    or exists(select from civil_declarations where id in(first_doc,second_doc) and data ?| array['weight_g','apgar1','apgar5','notes']) then
    raise exception 'Déclarations distinctes, dates ou cloisonnement incorrects';
  end if;
end $$;
rollback;
