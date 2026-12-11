begin;
set local jit = off;

insert into clinics(id,name,is_demo) values
  ('eb5d891c-0000-4000-8000-000000000001','Hôpital de démonstration Gravity Santé',true);
select seed_hospital_departments('eb5d891c-0000-4000-8000-000000000001');

create temporary table first_visit_test_routes as
select id, code, name, active, gen_random_uuid() as secretary, null::uuid as request
from departments where clinic_id='eb5d891c-0000-4000-8000-000000000001' and code in (
  'URG','URP','REA','USIC','ANE','CEX','MI','CAR','PNE','GAS','NEP','NEU','END','MIT','DER','RHU','HEM','ONC','RTH','PSY','GER','MPR',
  'CGD','ORT','NCH','URO','CCV','CPE','CPL','ORL','OPH','SMF','ODO','BLOC','GYN','NEO','PED','SMI',
  'LAB','ANP','BTS','IMG','EXP','PHA','STE','CDT','MTR','HYG','SOC','MOR','AMB','TEC','RES','BLA','INF','DIR','FIN','ADM','GRH','QUA'
);
grant select on first_visit_test_routes to authenticated;

insert into auth.users(id,email)
select secretary, lower(code) || '@route-test.example.invalid' from first_visit_test_routes
union all select 'eb5d891c-0000-4000-8000-000000000003','accueil@route-test.example.invalid';

insert into profiles(id,clinic_id,department_id,full_name,role)
select secretary,'eb5d891c-0000-4000-8000-000000000001'::uuid,id,'Secrétariat ' || code,'secretariat'::staff_role
from first_visit_test_routes where active and code <> 'CAR'
union all select 'eb5d891c-0000-4000-8000-000000000003','eb5d891c-0000-4000-8000-000000000001',null,'Accueil','accueil'::staff_role;

do $$
declare
  d record;
  n integer := 0;
  phone text;
  req uuid;
  expected uuid;
begin
  for d in select * from first_visit_test_routes order by code loop
    n := n + 1;
    phone := '+1202555' || lpad((100+n)::text,4,'0');
    expected := case when d.active then d.id end;
    req := submit_first_visit(d.code,d.name,phone,'any');
    if not exists (select 1 from first_visit_requests where id=req and department_id is not distinct from expected and status='pending')
       or req is distinct from submit_first_visit(d.code,d.name,phone,'any') then
      raise exception 'Demande mal routée ou dupliquée pour %', d.code;
    end if;
    update first_visit_test_routes set request=req where id=d.id;
  end loop;
  if n <> 60 then raise exception 'Nombre de services inattendu : %',n; end if;
  perform submit_first_visit(null,'Accueil central','+12025550199','any');
end $$;

set local role authenticated;
do $$
declare
  d record;
begin
  for d in select * from first_visit_test_routes where active and code <> 'CAR' loop
    perform set_config('request.jwt.claim.sub',d.secretary::text,true);
    if not exists (select id from first_visit_requests where id=d.request)
       or exists (
         select id from first_visit_requests
         where id=(select request from first_visit_test_routes where id<>d.id order by code limit 1)
       ) then
      raise exception 'File incorrecte pour le secrétariat %',d.code;
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub','eb5d891c-0000-4000-8000-000000000003',true);
  if (select count(id) from first_visit_requests) <> 3
     or not exists (select r.id from first_visit_requests r join first_visit_test_routes t on t.request=r.id where t.code='CAR')
     or not exists (select r.id from first_visit_requests r join first_visit_test_routes t on t.request=r.id where t.code='RTH') then
    raise exception 'L’accueil doit traiter les services sans couverture et la demande centrale';
  end if;
end $$;
reset role;

insert into profiles(id,clinic_id,department_id,full_name,role)
select secretary,'eb5d891c-0000-4000-8000-000000000001',id,'Secrétariat Cardiologie','secretariat'
from first_visit_test_routes where code='CAR';

set local role authenticated;
do $$
declare d record;
begin
  select * into strict d from first_visit_test_routes where code='CAR';
  perform set_config('request.jwt.claim.sub','eb5d891c-0000-4000-8000-000000000003',true);
  if exists (select id from first_visit_requests where id=d.request) then
    raise exception 'La demande est toujours exposée à l’accueil après rattachement';
  end if;
  perform set_config('request.jwt.claim.sub',d.secretary::text,true);
  if (select count(id) from first_visit_requests) <> 1
     or not exists (select id from first_visit_requests where id=d.request) then
    raise exception 'Le secrétariat nouvellement rattaché ne reçoit pas la demande';
  end if;
end $$;
reset role;
rollback;
