begin;
insert into clinics(id,name) values('34000000-0000-4000-8000-000000000001','UHCD recette');
insert into auth.users(id,email) values('34000000-0000-4000-8000-000000000011','uhcd-recette@example.invalid');
insert into profiles(id,clinic_id,full_name,role)
 values('34000000-0000-4000-8000-000000000011','34000000-0000-4000-8000-000000000001','Médecin recette','medecin');
insert into patients(id,clinic_id,first_name,last_name)
 values('34000000-0000-4000-8000-000000000021','34000000-0000-4000-8000-000000000001','Patient','Fictif');
insert into er_visits(id,clinic_id,patient_id,triage,complaint)
 values('34000000-0000-4000-8000-000000000031','34000000-0000-4000-8000-000000000001','34000000-0000-4000-8000-000000000021',4,'Recette');
update er_visits set status='observation' where id='34000000-0000-4000-8000-000000000031';
set local role authenticated;
select set_config('request.jwt.claim.sub','34000000-0000-4000-8000-000000000011',true);
do $$
declare o uuid; version timestamptz; exam uuid;
begin
  select id into strict o from er_observations where er_visit_id='34000000-0000-4000-8000-000000000031';
  perform set_uhcd_observation_plan(o,'Objectif fictif','Examen fictif',20,null);
  select updated_at into strict version from er_observation_plans where observation_id=o;
  perform manage_uhcd_expected_exam(o,null,'Examen détaillé',null);
  select id into strict exam from uhcd_expected_exams where observation_id=o;
  perform manage_uhcd_expected_exam(o,exam,'resultat_recu','Résultat de recette');
  if not exists(select from uhcd_expected_exams where id=exam and status='resultat_recu') then raise exception 'Examen non traité'; end if;
  reset role;
  update er_observation_plans set review_due_at=now()-interval '1 minute' where observation_id=o;
  set local role authenticated;
  perform uhcd_overdue_reviews();
  perform uhcd_overdue_reviews();
  if (select count(*) from notifications where title='UHCD · Réexamen en retard' and acknowledged_at is null)<>1 then
    raise exception 'Notification absente ou dupliquée';
  end if;
  perform record_uhcd_review(o,version,'Bilan fictif');
  if exists(select from uhcd_overdue_reviews()) or exists(select from notifications where title='UHCD · Réexamen en retard' and acknowledged_at is null) then
    raise exception 'Alerte non résolue';
  end if;

  begin
    perform record_uhcd_review(o,version,'Bilan en double');
    raise exception 'Doublon accepté';
  exception when raise_exception then
    if sqlerrm not like 'Ce réexamen%' then raise; end if;
  end;
  if not exists(select from er_observation_reviews where observation_id=o and summary='Bilan fictif') then
    raise exception 'Réexamen absent';
  end if;
end $$;
rollback;
