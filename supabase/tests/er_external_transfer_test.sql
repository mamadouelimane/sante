begin;
do $$
declare
  c uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  t uuid;
begin
  insert into clinics(id,name) values(c,'Recette');
  insert into patients(id,clinic_id,first_name,last_name) values(p,c,'Patient','Fictif');
  insert into er_visits(id,clinic_id,patient_id,triage,complaint) values(v,c,p,4,'Recette');
  update er_visits set status='en_soins' where id=v;
  insert into external_transfers(clinic_id,patient_id,er_visit_id,facility_name,reason)
    values(c,p,v,'Centre fictif','Recette') returning id into t;
  begin
    update external_transfers set status='parti' where id=t;
    raise exception 'Départ sans accord accepté';
  exception when raise_exception then
    if sqlerrm not like 'Cette étape%' then raise; end if;
  end;
  update external_transfers set status='accepte',contacted_name='Dr fictif' where id=t;
  begin
    update external_transfers set status='parti',transport='ambulance' where id=t;
    raise exception 'Départ sans documents accepté';
  exception when raise_exception then
    if sqlerrm not like 'La lettre%' then raise; end if;
  end;
  if exists(select from er_visits where id=v and status='sorti') then raise exception 'Clôture prématurée'; end if;
  update external_transfers set status='parti',transport='ambulance',doc_letter=true,doc_summary=true where id=t;
  update external_transfers set status='recu',received_by='Agent fictif' where id=t;
  if not exists(select from external_transfers x join er_visits e on e.id=x.er_visit_id
    where x.id=t and x.received_at >= x.departure_at and x.contacted_at is not null
    and e.status='sorti' and e.transfer_destination='Centre fictif') then raise exception 'Traçabilité manquante'; end if;
end $$;
rollback;
