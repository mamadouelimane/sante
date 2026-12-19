begin;
insert into clinics(id,name) values('33030000-0000-4000-8000-000000000001','SAMU recette');
insert into auth.users(id,email) values('33030000-0000-4000-8000-000000000011','samu@example.invalid');
insert into profiles(id,clinic_id,full_name,role)
 values('33030000-0000-4000-8000-000000000011','33030000-0000-4000-8000-000000000001','Infirmier recette','infirmier');
insert into ambulances(id,clinic_id,call_sign,kind)
 values('33030000-0000-4000-8000-000000000021','33030000-0000-4000-8000-000000000001','SAMU-REC','secours');
set local role authenticated;
select set_config('request.jwt.claim.sub','33030000-0000-4000-8000-000000000011',true);
do $$
declare
  a uuid := '33030000-0000-4000-8000-000000000021';
  c uuid;
  v uuid;
  r uuid;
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
  v := call_arrive(c,4,null);
  if not exists(select from ambulances where id=a and status='engagee') then raise exception 'Ambulance libérée trop tôt'; end if;
  perform confirm_ambulance_handover(c);
  if not exists(select from ambulance_handover_receipts where call_id=c and emergency_visit_id=v)
    or not exists(select from ambulances where id=a and status='disponible') then raise exception 'Remise ou libération manquante'; end if;
  r := take_call(null,null,'Autre lieu fictif',null,null,'Deuxième trajet',1,null,null,null);
  perform regulate_call(r,'P2','ambulance',null);
  perform dispatch_ambulance(r,a);
  perform confirm_ambulance_handover(c);
  if not exists(select from ambulances where id=a and status='engagee') then raise exception 'La remise répétée a libéré le nouveau trajet'; end if;
end $$;
rollback;
