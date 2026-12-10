begin;
insert into clinics(id,name) values ('00994205-0000-4000-8000-000000000001','Recette lits');
insert into auth.users(id,email) values ('00994205-0000-4000-8000-000000000002','lits@example.invalid');
insert into profiles(id,clinic_id,role,full_name) values
  ('00994205-0000-4000-8000-000000000002','00994205-0000-4000-8000-000000000001','admin','Agent de recette');
insert into wards(id,clinic_id,name) values
  ('00994205-0000-4000-8000-000000000003','00994205-0000-4000-8000-000000000001','Unité fictive');
insert into beds(id,clinic_id,ward_id,number,status) values
  ('00994205-0000-4000-8000-000000000004','00994205-0000-4000-8000-000000000001',
   '00994205-0000-4000-8000-000000000003','1','nettoyage');
set local role authenticated;
select set_config('request.jwt.claim.sub','00994205-0000-4000-8000-000000000002',true);
do $$
declare b uuid := '00994205-0000-4000-8000-000000000004';
begin
  begin
    update beds set status = 'libre' where id = b;
    raise exception 'Modification directe acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Utilisez le circuit de gestion des lits pour modifier la disponibilité' then raise; end if;
  end;
  begin
    perform change_bed_availability(b,'libre',null);
    raise exception 'Libération sans note acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Consignez le contrôle du nettoyage avant de libérer le lit' then raise; end if;
  end;
  perform change_bed_availability(b,'libre','Nettoyage contrôlé');
  perform change_bed_availability(b,'libre','Nettoyage contrôlé');
  if (select status from beds where id = b) is distinct from 'libre'
    or (select count(*) from bed_cleaning_checks where bed_id = b and checked_by = auth.uid()) <> 1 then
    raise exception 'Libération ou trace de contrôle incorrecte';
  end if;
end $$;
rollback;
