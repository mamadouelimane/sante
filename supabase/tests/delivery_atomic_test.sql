begin;
insert into clinics(id,name) values ('00994204-0000-4000-8000-000000000001','Recette maternité');
insert into auth.users(id,email) values ('00994204-0000-4000-8000-000000000002','maternite@example.invalid');
insert into profiles(id,clinic_id,role,full_name) values
  ('00994204-0000-4000-8000-000000000002','00994204-0000-4000-8000-000000000001','admin','Agent de recette');
insert into patients(id,clinic_id,first_name,last_name,sex) values
  ('00994204-0000-4000-8000-000000000003','00994204-0000-4000-8000-000000000001','Mère','Fictive','F');
insert into pregnancies(id,clinic_id,patient_id,lmp,edd) values
  ('00994204-0000-4000-8000-000000000004','00994204-0000-4000-8000-000000000001',
   '00994204-0000-4000-8000-000000000003',current_date - 280,current_date);

set local role authenticated;
select set_config('request.jwt.claim.sub','00994204-0000-4000-8000-000000000002',true);
do $$
declare
  g uuid := '00994204-0000-4000-8000-000000000004';
  m uuid := '00994204-0000-4000-8000-000000000003';
  details jsonb := jsonb_build_object('delivered_at', now(), 'mode','voie_basse','labour_onset','spontane',
    'presentation','cephalique','amtsl',true,'complications','[]'::jsonb,'ga_weeks',40);
  baby jsonb := '{"alive":true,"weight_g":3000,"resuscitated":false,"breastfed_1h":false,"vitamin_k":false,"bcg":false,"polio0":false,"hepb0":false}';
  d uuid;
begin
  begin
    perform record_delivery_with_newborns(g, details, jsonb_build_array(baby, baby || '{"weight_g":100}'::jsonb));
    raise exception 'Un enfant invalide a été enregistré';
  exception when check_violation then null;
  end;
  if exists(select 1 from deliveries where pregnancy_id = g)
    or exists(select 1 from patients where mother_id = m)
    or (select status from pregnancies where id = g) is distinct from 'en_cours' then
    raise exception 'L’échec a laissé un dossier partiel';
  end if;
  d := record_delivery_with_newborns(g, details, jsonb_build_array(baby, baby, baby));
  if (select count(distinct n.patient_id) from newborns n join patients p on p.id = n.patient_id
      where n.delivery_id = d and p.mother_id = m and n.rank between 1 and 3) <> 3
    or (select status from pregnancies where id = g) is distinct from 'accouchee' then
    raise exception 'Les trois enfants ou la clôture du dossier maternel sont absents';
  end if;
end $$;
rollback;
