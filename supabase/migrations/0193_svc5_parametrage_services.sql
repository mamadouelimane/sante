-- Lot SVC5 : paramétrage des services par ceux qui les dirigent.
--  * unités d'hospitalisation et lits : créés par l'administrateur, le chef de service ou un médecin du service ;
--    le prix de journée reste fixé par l'administrateur (0 tant qu'il ne l'a pas fixé quand un médecin crée l'unité) ;
--  * rattachement des agents : par l'administrateur, ou par le chef de service pour son propre service ;
--  * établissement de démonstration : tarifs, actes et unités de démonstration pour les nouveaux services.
-- Rejouable.
create or replace function can_manage_department(p_department uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_role('admin') or exists (
    select 1 from departments d join profiles p on p.id = auth.uid()
    where d.id = p_department and d.clinic_id = p.clinic_id and p.active
      and (d.head_id = p.id or (p.role = 'medecin' and p.department_id = d.id)))
$$;
grant execute on function can_manage_department(uuid) to authenticated;

create or replace function create_ward(p_department uuid, p_name text, p_kind text, p_beds integer, p_daily_rate integer default null, p_room text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare d departments; w uuid; i integer; pre text;
begin
  select * into d from departments where id = p_department and clinic_id = (select current_clinic_id());
  if d.id is null then raise exception 'Service introuvable'; end if;
  if not can_manage_department(d.id) then raise exception 'Réservé à l''administrateur, au chef de service et aux médecins du service'; end if;
  if length(trim(coalesce(p_name, ''))) < 3 then raise exception 'Nom de l''unité trop court'; end if;
  if p_beds is null or p_beds < 1 or p_beds > 80 then raise exception 'Nombre de lits : de 1 à 80'; end if;
  if exists (select 1 from wards where clinic_id = d.clinic_id and lower(name) = lower(trim(p_name))) then raise exception 'Une unité porte déjà ce nom'; end if;
  insert into wards (clinic_id, name, kind, daily_rate, department_id)
  values (d.clinic_id, trim(p_name), coalesce(nullif(p_kind, ''), 'medecine'), case when has_role('admin') then greatest(coalesce(p_daily_rate, 0), 0) else 0 end, d.id)
  returning id into w;
  pre := coalesce(nullif(trim(p_room), ''), upper(left(regexp_replace(d.code, '[^A-Za-z]', '', 'g'), 3)));
  for i in 1..p_beds loop
    insert into beds (clinic_id, ward_id, room, number) values (d.clinic_id, w, pre || '-' || lpad(((i + 1) / 2)::text, 2, '0'), pre || '-' || lpad(i::text, 2, '0'));
  end loop;
  return w;
end $$;
grant execute on function create_ward(uuid, text, text, integer, integer, text) to authenticated;

create or replace function add_ward_beds(p_ward uuid, p_count integer) returns integer
language plpgsql security definer set search_path = public as $$
declare w wards; n integer; i integer; pre text;
begin
  select * into w from wards where id = p_ward and clinic_id = (select current_clinic_id());
  if w.id is null or w.department_id is null then raise exception 'Unité introuvable'; end if;
  if not can_manage_department(w.department_id) then raise exception 'Réservé à l''administrateur, au chef de service et aux médecins du service'; end if;
  if p_count is null or p_count < 1 or p_count > 40 then raise exception 'De 1 à 40 lits à la fois'; end if;
  select count(*) into n from beds where ward_id = w.id;
  select coalesce(split_part(min(number), '-', 1), upper(left(w.name, 3))) into pre from beds where ward_id = w.id;
  for i in 1..p_count loop
    insert into beds (clinic_id, ward_id, room, number) values (w.clinic_id, w.id, pre || '-' || lpad(((n + i + 1) / 2)::text, 2, '0'), pre || '-' || lpad((n + i)::text, 2, '0'));
  end loop;
  return n + p_count;
end $$;
grant execute on function add_ward_beds(uuid, integer) to authenticated;

-- Rattachement d'un agent : l'administrateur partout ; le chef de service vers son service ou hors de son service.
create or replace function assign_staff_department(p_profile uuid, p_department uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p profiles; c uuid := (select current_clinic_id()); head boolean;
begin
  select * into p from profiles where id = p_profile and clinic_id = c;
  if p.id is null then raise exception 'Agent introuvable'; end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and clinic_id = c) then raise exception 'Service introuvable'; end if;
  if not has_role('admin') then
    head := (p_department is not null and exists (select 1 from departments where id = p_department and head_id = auth.uid()) and p.department_id is null)
         or (p_department is null and exists (select 1 from departments where id = p.department_id and head_id = auth.uid()));
    if not head then raise exception 'Réservé à l''administrateur ; un chef de service rattache à son service un agent sans service, ou le retire de son service'; end if;
  end if;
  update profiles set department_id = p_department, updated_at = now() where id = p.id;
end $$;
grant execute on function assign_staff_department(uuid, uuid) to authenticated;

-- Démonstration : tarifs, actes et unités des nouveaux services (montants indicatifs, en francs CFA).
create or replace function seed_demo_services(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record; d uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  for r in select * from (values
    ('CIR',25000),('UNV',15000),('ALL',15000),('ADD',10000),('PDP',10000),('PAL',10000),('MNU',25000),('GEN',20000),('MSP',15000),('MLG',20000),
    ('CVA',20000),('CCA',20000),('CEB',20000),('UCA',15000),('TRE',25000),('PMA',25000),('SEN',15000),('GRS',10000),('PDS',10000),
    ('UGO',10000),('RPN',0),('CGB',15000),('DCH',0),('ENE',0),('KTC',0),('KIN',7500),('ORP',7500),('ERG',7500),('PSM',7500),('APP',10000),
    ('DIE',7500),('PCL',10000),('HAD',15000),('CTE',0)) as t(code, price) loop
    update departments set consultation_price = r.price where clinic_id = p_clinic and code = r.code and consultation_price = 0;
  end loop;
  for r in select * from (values
    ('CIR','Coronarographie diagnostique',350000),('CIR','Pose de stimulateur cardiaque (hors matériel)',500000),('CIR','Holter ECG (24 h)',35000),
    ('UNV','Thrombolyse de l''AVC (hors médicament)',150000),('ALL','Tests cutanés allergologiques (prick-tests)',25000),('ADD','Entretien motivationnel',7500),
    ('PDP','Bilan psychologique de l''enfant',25000),('PAL','Consultation douleur',10000),('MNU','Scintigraphie osseuse',150000),('MNU','Scintigraphie thyroïdienne',75000),
    ('GEN','Consultation de conseil génétique',20000),('MSP','Certificat d''aptitude sportive',10000),('MSP','Épreuve d''effort',40000),
    ('MLG','Certificat médical initial (coups et blessures)',15000),('MLG','Examen médico-légal sur réquisition',25000),
    ('CVA','Cure chirurgicale de varices',250000),('CVA','Fistule artério-veineuse pour hémodialyse',300000),
    ('CCA','Mastectomie',400000),('CCA','Exérèse tumorale (hors organe)',350000),('CEB','Thyroïdectomie totale',350000),('CEB','Sleeve gastrectomie',1500000),
    ('UCA','Forfait de chirurgie ambulatoire (journée)',35000),('PMA','Bilan d''infertilité du couple',35000),('PMA','Insémination intra-utérine',150000),
    ('SEN','Mammographie et échographie mammaire',35000),('SEN','Microbiopsie mammaire',50000),('GRS','Échographie obstétricale morphologique',25000),('GRS','Monitoring fœtal',10000),
    ('PDS','Échographie cardiaque de l''enfant',30000),('PDS','Échange transfusionnel de l''enfant drépanocytaire',50000),
    ('UGO','Examen gynéco-obstétrical en urgence',10000),('CGB','Pansement de grand brûlé sous sédation',35000),('CGB','Greffe de peau mince',250000),
    ('ENE','Électroencéphalogramme (EEG)',30000),('ENE','Électromyogramme (EMG)',35000),('KTC','Angioplastie coronaire (hors stent)',800000),
    ('KIN','Séance de kinésithérapie',7500),('KIN','Séance de rééducation respiratoire',7500),('ORP','Bilan orthophonique',20000),('ORP','Séance d''orthophonie',7500),
    ('ERG','Séance d''ergothérapie',7500),('PSM','Séance de psychomotricité',7500),('APP','Prise de mesures et essayage d''orthèse',15000),('APP','Prothèse de membre inférieur (main-d''œuvre)',150000),
    ('DIE','Consultation diététique',7500),('DIE','Bilan nutritionnel',10000),('PCL','Entretien psychologique',10000),('PCL','Bilan psychométrique',25000),
    ('HAD','Visite à domicile (médecin)',15000),('HAD','Visite à domicile (infirmier)',7500),('CTE','Prise en charge en isolement (journée)',0)) as t(code, name, price) loop
    select id into d from departments where clinic_id = p_clinic and code = r.code;
    if d is not null and not exists (select 1 from services where clinic_id = p_clinic and name = r.name) then
      insert into services (clinic_id, department_id, name, price) values (p_clinic, d, r.name, r.price);
    end if;
  end loop;
  -- unités d'hospitalisation des nouveaux services qui hospitalisent
  for r in select * from (values
    ('UNV','Unité neuro-vasculaire','medecine',20000,6,'UV'),('PAL','Soins palliatifs','medecine',12000,6,'PL'),('ADD','Sevrage et addictologie','autre',10000,6,'AD'),
    ('PDP','Pédopsychiatrie','pediatrie',10000,4,'PP'),('CVA','Chirurgie vasculaire','chirurgie',15000,6,'VA'),('CCA','Chirurgie oncologique','chirurgie',15000,8,'CO'),
    ('CEB','Chirurgie endocrinienne','chirurgie',15000,4,'CE'),('UCA','Chirurgie ambulatoire','chirurgie',0,8,'UA'),('GRS','Grossesses à risque','maternite',12000,8,'GR'),
    ('PDS','Pédiatrie spécialisée','pediatrie',12000,6,'PS'),('UGO','Urgences gynéco-obstétricales — observation','urgences',10000,4,'UO'),
    ('RPN','Réanimation pédiatrique et néonatale','reanimation',50000,6,'RP'),('CGB','Grands brûlés','reanimation',40000,6,'GB'),('CTE','Centre de traitement des épidémies','autre',0,10,'CT')) as t(code, name, kind, rate, beds, pre) loop
    select id into d from departments where clinic_id = p_clinic and code = r.code;
    if d is not null and not exists (select 1 from wards where clinic_id = p_clinic and department_id = d) and not exists (select 1 from wards where clinic_id = p_clinic and name = r.name) then
      insert into wards (clinic_id, name, kind, daily_rate, department_id) values (p_clinic, r.name, r.kind, r.rate, d) returning id into d;
      insert into beds (clinic_id, ward_id, room, number) select p_clinic, d, r.pre || '-' || lpad(((i + 1) / 2)::text, 2, '0'), r.pre || '-' || lpad(i::text, 2, '0') from generate_series(1, r.beds) i;
    end if;
  end loop;
end $$;
revoke execute on function seed_demo_services(uuid) from public, anon, authenticated;
select seed_demo_services(id) from clinics where is_demo and exists (select 1 from departments where clinic_id = clinics.id and code = 'CIR');
grant execute on function seed_demo_services(uuid) to service_role;
