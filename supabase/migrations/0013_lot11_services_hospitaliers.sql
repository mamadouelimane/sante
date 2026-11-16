-- Gravity Santé — lot 11 : organisation hospitalière complète (pôles, services, unités, actes)
-- et rattachement financier de chaque service (centre de recettes et de coûts) aux finances centrales.
-- Idempotent.

-- ================================================================ services (départements)
alter table departments add column if not exists code text;
alter table departments add column if not exists pole text;
alter table departments add column if not exists kind text not null default 'clinique';
alter table departments add column if not exists cost_center text;          -- code analytique
alter table departments add column if not exists revenue_center boolean not null default true;
alter table departments add column if not exists head_id uuid references profiles(id) on delete set null;          -- chef de service
alter table departments add column if not exists nurse_manager_id uuid references profiles(id) on delete set null; -- major / surveillant(e)
alter table departments add column if not exists phone text;
alter table departments add column if not exists location text;
alter table departments add column if not exists consultation_price integer not null default 0;
alter table departments add column if not exists annual_budget bigint not null default 0;     -- dépenses prévues
alter table departments add column if not exists revenue_target bigint not null default 0;    -- recettes visées
alter table departments add column if not exists sort integer not null default 100;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'departments_kind_check') then
    alter table departments add constraint departments_kind_check
      check (kind in ('clinique','chirurgie','mere_enfant','critique','medico_technique','ambulatoire','soutien','administration'));
  end if;
end $$;
create unique index if not exists departments_code_idx on departments(clinic_id, code) where code is not null;

alter table wards add column if not exists department_id uuid references departments(id) on delete set null;
alter table equipment add column if not exists department_id uuid references departments(id) on delete set null;
alter table opd_visits add column if not exists department_id uuid references departments(id) on delete set null;
alter table invoice_items add column if not exists department_id uuid references departments(id) on delete set null;
create index if not exists invoice_items_dept_idx on invoice_items(clinic_id, department_id);
create index if not exists opd_visits_dept_idx on opd_visits(clinic_id, department_id, visit_date);

-- ================================================================ catalogue de référence
create or replace function seed_hospital_departments(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record; a record; w record; v_dep uuid; v_ward uuid; i integer;
begin
  for d in select * from (values
    -- code, nom, pôle, nature, prix de consultation, ordre, actif
    ('URG','Urgences adultes (SAU)','Urgences et soins critiques','critique',10000,10,true),
    ('URP','Urgences pédiatriques','Urgences et soins critiques','critique',7000,11,true),
    ('REA','Réanimation polyvalente','Urgences et soins critiques','critique',0,12,true),
    ('USIC','Soins intensifs de cardiologie','Urgences et soins critiques','critique',0,13,true),
    ('ANE','Anesthésie-réanimation','Urgences et soins critiques','critique',10000,14,true),
    ('CEX','Consultations externes (médecine générale)','Médecine','clinique',5000,20,true),
    ('MI','Médecine interne','Médecine','clinique',10000,21,true),
    ('CAR','Cardiologie','Médecine','clinique',15000,22,true),
    ('PNE','Pneumologie et phtisiologie','Médecine','clinique',10000,23,true),
    ('GAS','Gastro-entérologie et hépatologie','Médecine','clinique',15000,24,true),
    ('NEP','Néphrologie et hémodialyse','Médecine','clinique',15000,25,true),
    ('NEU','Neurologie','Médecine','clinique',15000,26,true),
    ('END','Endocrinologie, diabétologie et nutrition','Médecine','clinique',15000,27,true),
    ('MIT','Maladies infectieuses et tropicales','Médecine','clinique',10000,28,true),
    ('DER','Dermatologie et vénérologie','Médecine','clinique',10000,29,true),
    ('RHU','Rhumatologie','Médecine','clinique',15000,30,true),
    ('HEM','Hématologie clinique','Médecine','clinique',15000,31,true),
    ('ONC','Oncologie médicale','Médecine','clinique',15000,32,true),
    ('RTH','Radiothérapie','Médecine','clinique',20000,33,false),
    ('PSY','Psychiatrie et santé mentale','Médecine','clinique',10000,34,true),
    ('GER','Gériatrie','Médecine','clinique',10000,35,true),
    ('MPR','Médecine physique et réadaptation','Médecine','clinique',10000,36,true),
    ('CGD','Chirurgie générale et digestive','Chirurgie','chirurgie',10000,40,true),
    ('ORT','Chirurgie orthopédique et traumatologique','Chirurgie','chirurgie',15000,41,true),
    ('NCH','Neurochirurgie','Chirurgie','chirurgie',20000,42,true),
    ('URO','Urologie et andrologie','Chirurgie','chirurgie',15000,43,true),
    ('CCV','Chirurgie thoracique et cardio-vasculaire','Chirurgie','chirurgie',20000,44,true),
    ('CPE','Chirurgie pédiatrique','Chirurgie','chirurgie',10000,45,true),
    ('CPL','Chirurgie plastique, reconstructrice et brûlés','Chirurgie','chirurgie',15000,46,true),
    ('ORL','ORL et chirurgie cervico-faciale','Chirurgie','chirurgie',15000,47,true),
    ('OPH','Ophtalmologie','Chirurgie','chirurgie',15000,48,true),
    ('SMF','Stomatologie et chirurgie maxillo-faciale','Chirurgie','chirurgie',15000,49,true),
    ('ODO','Odontologie (chirurgie dentaire)','Chirurgie','chirurgie',10000,50,true),
    ('BLOC','Bloc opératoire central','Chirurgie','medico_technique',0,51,true),
    ('GYN','Gynécologie-obstétrique et maternité','Mère et enfant','mere_enfant',10000,60,true),
    ('NEO','Néonatologie','Mère et enfant','mere_enfant',0,61,true),
    ('PED','Pédiatrie','Mère et enfant','mere_enfant',7000,62,true),
    ('SMI','Santé de la mère et de l''enfant (PF, vaccination, CPN)','Mère et enfant','ambulatoire',0,63,true),
    ('LAB','Laboratoire de biologie médicale','Plateau médico-technique','medico_technique',0,70,true),
    ('ANP','Anatomie et cytologie pathologiques','Plateau médico-technique','medico_technique',0,71,true),
    ('BTS','Banque de sang et transfusion','Plateau médico-technique','medico_technique',0,72,true),
    ('IMG','Imagerie médicale','Plateau médico-technique','medico_technique',0,73,true),
    ('EXP','Explorations fonctionnelles et endoscopies','Plateau médico-technique','medico_technique',0,74,true),
    ('PHA','Pharmacie hospitalière','Plateau médico-technique','medico_technique',0,75,true),
    ('STE','Stérilisation centrale','Plateau médico-technique','medico_technique',0,76,true),
    ('CDT','Dépistage et suivi VIH, tuberculose et hépatites','Santé publique','ambulatoire',0,80,true),
    ('MTR','Médecine du travail','Santé publique','ambulatoire',10000,81,true),
    ('HYG','Hygiène hospitalière et prévention des infections','Santé publique','soutien',0,82,true),
    ('SOC','Service social','Santé publique','soutien',0,83,true),
    ('MOR','Morgue et service mortuaire','Soutien et logistique','soutien',0,90,true),
    ('AMB','Transport sanitaire et ambulances','Soutien et logistique','soutien',0,91,true),
    ('TEC','Services techniques et biomédical','Soutien et logistique','soutien',0,92,true),
    ('RES','Restauration','Soutien et logistique','soutien',0,93,true),
    ('BLA','Blanchisserie et lingerie','Soutien et logistique','soutien',0,94,true),
    ('INF','Informatique et information médicale','Soutien et logistique','soutien',0,95,true),
    ('DIR','Direction générale','Administration','administration',0,100,true),
    ('FIN','Direction financière et comptabilité','Administration','administration',0,101,true),
    ('ADM','Accueil, admissions et facturation','Administration','administration',0,102,true),
    ('GRH','Ressources humaines','Administration','administration',0,103,true),
    ('QUA','Qualité et gestion des risques','Administration','administration',0,104,true)
  ) as t(code, name, pole, kind, price, sort, active)
  loop
    insert into departments(clinic_id, code, name, pole, kind, consultation_price, sort, active, cost_center, revenue_center)
    values (p_clinic, d.code, d.name, d.pole, d.kind, d.price, d.sort, d.active, 'CC-' || d.code,
            d.kind not in ('soutien','administration') or d.code in ('MOR','AMB'))
    on conflict (clinic_id, name) do update set code = coalesce(departments.code, excluded.code), pole = excluded.pole,
      kind = excluded.kind, sort = excluded.sort, cost_center = coalesce(departments.cost_center, excluded.cost_center),
      revenue_center = excluded.revenue_center;
  end loop;

  -- unités d'hospitalisation : les unités existantes sont rattachées, les autres sont créées
  update wards set department_id = (select id from departments where clinic_id = p_clinic and code = m.code)
  from (values ('Médecine interne','MI'),('Chirurgie générale','CGD'),('Maternité','GYN'),('Pédiatrie','PED'),
               ('Réanimation','REA'),('Urgences — observation','URG')) as m(name, code)
  where wards.clinic_id = p_clinic and wards.name = m.name and wards.department_id is null;

  for w in select * from (values
    ('Urgences pédiatriques — observation','URP','urgences',10000,6,'UP'),
    ('Soins intensifs de cardiologie','USIC','reanimation',50000,6,'SI'),
    ('Cardiologie','CAR','medecine',15000,10,'CA'),
    ('Pneumologie','PNE','medecine',10000,10,'PN'),
    ('Gastro-entérologie','GAS','medecine',12000,8,'GA'),
    ('Néphrologie','NEP','medecine',12000,8,'NE'),
    ('Neurologie','NEU','medecine',12000,8,'NR'),
    ('Endocrinologie','END','medecine',12000,6,'EN'),
    ('Maladies infectieuses (isolement)','MIT','medecine',12000,10,'MT'),
    ('Hématologie','HEM','medecine',15000,6,'HE'),
    ('Oncologie','ONC','medecine',15000,8,'ON'),
    ('Psychiatrie','PSY','autre',10000,10,'PS'),
    ('Orthopédie-traumatologie','ORT','chirurgie',15000,12,'OR'),
    ('Neurochirurgie','NCH','chirurgie',20000,6,'NC'),
    ('Urologie','URO','chirurgie',15000,8,'UR'),
    ('Chirurgie thoracique et cardio-vasculaire','CCV','chirurgie',25000,6,'CV'),
    ('Chirurgie pédiatrique','CPE','pediatrie',12000,8,'CP'),
    ('Brûlés et chirurgie plastique','CPL','chirurgie',20000,6,'BR'),
    ('ORL','ORL','chirurgie',12000,6,'OL'),
    ('Ophtalmologie','OPH','chirurgie',12000,4,'OP'),
    ('Stomatologie et maxillo-facial','SMF','chirurgie',12000,4,'SM'),
    ('Néonatologie','NEO','pediatrie',20000,10,'NN'),
    ('Suites de couches','GYN','maternite',10000,10,'SC')
  ) as t(name, code, kind, rate, n, prefix)
  loop
    select id into v_dep from departments where clinic_id = p_clinic and code = w.code;
    insert into wards(clinic_id, name, kind, daily_rate, department_id) values (p_clinic, w.name, w.kind, w.rate, v_dep)
      on conflict (clinic_id, name) do update set department_id = coalesce(wards.department_id, excluded.department_id);
    select id into v_ward from wards where clinic_id = p_clinic and name = w.name;
    for i in 1..w.n loop
      insert into beds(clinic_id, ward_id, room, number)
        values (p_clinic, v_ward, 'Salle ' || ((i - 1) / 4 + 1), w.prefix || lpad(i::text, 2, '0'))
        on conflict (ward_id, number) do nothing;
    end loop;
  end loop;

  -- actes et tarifs indicatifs par service (modifiables)
  for a in select * from (values
    ('URG','Consultation d''urgence',10000), ('URG','Mise en observation (moins de 24 h)',15000), ('URG','Suture simple',7500),
    ('URP','Consultation d''urgence pédiatrique',7000), ('URP','Nébulisation',3000), ('URP','Réhydratation par voie veineuse',10000),
    ('REA','Journée de ventilation mécanique',75000), ('REA','Pose de cathéter veineux central',35000),
    ('USIC','Monitorage cardiaque continu (24 h)',30000),
    ('ANE','Consultation pré-anesthésique',10000), ('ANE','Anesthésie générale (forfait)',75000), ('ANE','Rachianesthésie',45000),
    ('CEX','Consultation de médecine générale',5000), ('CEX','Certificat médical',5000),
    ('MI','Consultation de médecine interne',10000),
    ('CAR','Consultation de cardiologie',15000), ('CAR','Électrocardiogramme (ECG)',10000), ('CAR','Échocardiographie',35000), ('CAR','Holter tensionnel (MAPA)',25000), ('CAR','Holter ECG',30000), ('CAR','Épreuve d''effort',40000),
    ('PNE','Consultation de pneumologie',10000), ('PNE','Spirométrie (EFR)',20000), ('PNE','Fibroscopie bronchique',60000), ('PNE','Ponction pleurale',15000),
    ('GAS','Consultation de gastro-entérologie',15000), ('GAS','Fibroscopie œso-gastro-duodénale',40000), ('GAS','Coloscopie',60000), ('GAS','Ponction d''ascite',15000),
    ('NEP','Consultation de néphrologie',15000), ('NEP','Séance d''hémodialyse',50000), ('NEP','Pose de cathéter de dialyse',75000),
    ('NEU','Consultation de neurologie',15000), ('NEU','Électroencéphalogramme (EEG)',30000), ('NEU','Ponction lombaire',15000),
    ('END','Consultation de diabétologie',15000), ('END','Éducation thérapeutique du diabétique',5000), ('END','Soins du pied diabétique',7500),
    ('MIT','Consultation de maladies infectieuses',10000), ('MIT','Conseil et dépistage VIH',0),
    ('DER','Consultation de dermatologie',10000), ('DER','Biopsie cutanée',15000), ('DER','Cryothérapie',10000),
    ('RHU','Consultation de rhumatologie',15000), ('RHU','Infiltration articulaire',15000),
    ('HEM','Consultation d''hématologie',15000), ('HEM','Myélogramme',30000), ('HEM','Échange transfusionnel (drépanocytose)',50000),
    ('ONC','Consultation d''oncologie',15000), ('ONC','Séance de chimiothérapie (hors médicaments)',35000),
    ('PSY','Consultation de psychiatrie',10000), ('PSY','Entretien psychologique',7500),
    ('GER','Consultation de gériatrie',10000), ('GER','Évaluation gériatrique globale',15000),
    ('MPR','Consultation de médecine physique',10000), ('MPR','Séance de kinésithérapie',7500), ('MPR','Séance d''orthophonie',7500),
    ('CGD','Consultation de chirurgie générale',10000), ('CGD','Appendicectomie',150000), ('CGD','Cure de hernie inguinale',125000), ('CGD','Cholécystectomie',250000), ('CGD','Laparotomie exploratrice',200000), ('CGD','Pansement chirurgical',3000),
    ('ORT','Consultation de traumatologie',15000), ('ORT','Plâtre (membre supérieur)',15000), ('ORT','Plâtre (membre inférieur)',20000), ('ORT','Ostéosynthèse (fracture)',350000), ('ORT','Prothèse de hanche (hors implant)',600000),
    ('NCH','Consultation de neurochirurgie',20000), ('NCH','Évacuation d''hématome intracrânien',600000), ('NCH','Dérivation ventriculo-péritonéale',450000),
    ('URO','Consultation d''urologie',15000), ('URO','Cystoscopie',50000), ('URO','Adénomectomie prostatique',400000), ('URO','Résection endoscopique de prostate',450000), ('URO','Circoncision',35000), ('URO','Lithotritie / urétéroscopie',350000),
    ('CCV','Consultation de chirurgie cardio-vasculaire',20000), ('CCV','Drainage thoracique',50000), ('CCV','Cure de varices',250000),
    ('CPE','Consultation de chirurgie pédiatrique',10000), ('CPE','Cure de hernie de l''enfant',100000),
    ('CPL','Consultation de chirurgie plastique',15000), ('CPL','Pansement de brûlé',10000), ('CPL','Greffe de peau',250000),
    ('ORL','Consultation ORL',15000), ('ORL','Audiométrie',15000), ('ORL','Nasofibroscopie',20000), ('ORL','Ablation de corps étranger',10000), ('ORL','Amygdalectomie',150000), ('ORL','Thyroïdectomie',350000),
    ('OPH','Consultation d''ophtalmologie',15000), ('OPH','Fond d''œil',7500), ('OPH','Mesure de la tension oculaire',5000), ('OPH','Réfraction et prescription de lunettes',7500), ('OPH','Chirurgie de la cataracte (œil)',150000), ('OPH','Chirurgie du ptérygion',75000), ('OPH','Chirurgie du glaucome',175000),
    ('SMF','Consultation de stomatologie',15000), ('SMF','Réduction de fracture de la mâchoire',300000),
    ('ODO','Consultation dentaire',10000), ('ODO','Extraction dentaire simple',10000), ('ODO','Soin de carie',15000), ('ODO','Détartrage',15000), ('ODO','Dévitalisation',35000),
    ('GYN','Consultation de gynécologie',10000), ('GYN','Consultation prénatale',3000), ('GYN','Accouchement normal',25000), ('GYN','Césarienne',150000), ('GYN','Échographie gynécologique au cabinet',15000), ('GYN','Frottis cervico-vaginal',10000), ('GYN','Inspection visuelle du col (IVA)',0), ('GYN','Hystérectomie',300000), ('GYN','Myomectomie',250000),
    ('NEO','Journée de couveuse',20000), ('NEO','Photothérapie (24 h)',15000), ('NEO','Méthode mère kangourou (journée)',5000),
    ('PED','Consultation de pédiatrie',7000), ('PED','Consultation du nourrisson',5000),
    ('SMI','Vaccination (PEV)',0), ('SMI','Consultation de planification familiale',0), ('SMI','Pose d''implant contraceptif',2000), ('SMI','Pose de DIU',2000),
    ('EXP','Endoscopie digestive haute',40000), ('EXP','Électromyogramme (EMG)',35000),
    ('BTS','Poche de sang total',15000), ('BTS','Concentré de globules rouges',15000), ('BTS','Plasma frais congelé',15000),
    ('ANP','Examen anatomopathologique (biopsie)',35000), ('ANP','Frottis cervical (cytologie)',15000),
    ('CDT','Dépistage du VIH',0), ('CDT','Suivi antirétroviral (consultation)',0), ('CDT','Dépistage de l''hépatite B',5000),
    ('MTR','Visite d''embauche',15000), ('MTR','Visite périodique',10000),
    ('MOR','Conservation du corps (par jour)',10000), ('MOR','Toilette mortuaire',15000), ('MOR','Mise en bière',20000),
    ('AMB','Transport en ambulance (dans la ville)',25000), ('AMB','Transport en ambulance médicalisée',75000), ('AMB','Évacuation sanitaire (par km hors ville)',1000)
  ) as t(code, name, price)
  loop
    select id into v_dep from departments where clinic_id = p_clinic and code = a.code;
    if not exists (select 1 from services where clinic_id = p_clinic and name = a.name) then
      insert into services(clinic_id, department_id, name, price) values (p_clinic, v_dep, a.name, a.price);
    end if;
  end loop;
end $$;
revoke execute on function seed_hospital_departments(uuid) from public, anon, authenticated;

-- ================================================================ rattachement financier automatique
-- chaque ligne facturée est affectée à un service (centre de recettes) selon sa nature
create or replace function invoice_items_department() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv invoices; dep uuid;
begin
  if new.department_id is not null then return new; end if;
  if new.kind in ('service','acte') and new.ref_id is not null then
    select department_id into dep from services where id = new.ref_id;
  elsif new.kind = 'consultation' and new.ref_id is not null then
    select department_id into dep from profiles where id = new.ref_id;
  elsif new.kind = 'sejour' and new.ref_id is not null then
    select w.department_id into dep from admissions a join wards w on w.id = a.ward_id where a.id = new.ref_id;
  elsif new.kind = 'medicament' then
    select id into dep from departments where clinic_id = new.clinic_id and code = 'PHA';
  elsif new.kind = 'examen' then
    select id into dep from departments where clinic_id = new.clinic_id
      and code = case when new.label ilike 'imagerie%' then 'IMG' else 'LAB' end;
  end if;
  if dep is null then
    select * into inv from invoices where id = new.invoice_id;
    if inv.imaging_order_id is not null then
      select id into dep from departments where clinic_id = new.clinic_id and code = 'IMG';
    elsif inv.admission_id is not null then
      select w.department_id into dep from admissions a join wards w on w.id = a.ward_id where a.id = inv.admission_id;
    elsif inv.visit_id is not null then
      select department_id into dep from opd_visits where id = inv.visit_id;
    end if;
  end if;
  new.department_id := dep;
  return new;
end $$;
drop trigger if exists invoice_items_department on invoice_items;
create trigger invoice_items_department before insert on invoice_items for each row execute function invoice_items_department();

-- une consultation appartient au service du médecin, sauf choix explicite
create or replace function opd_visits_department() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.department_id is null and new.doctor_id is not null then
    select department_id into new.department_id from profiles where id = new.doctor_id;
  end if;
  return new;
end $$;
drop trigger if exists opd_visits_department on opd_visits;
create trigger opd_visits_department before insert or update of doctor_id on opd_visits for each row execute function opd_visits_department();

-- ================================================================ tableau financier par service
-- facturé, part des organismes, part des patients, encaissé (au prorata des lignes), coûts de maintenance
create or replace function department_finance(p_from date, p_to date)
returns table(department_id uuid, billed bigint, payer_part bigint, patient_part bigint, collected bigint, lines bigint, maintenance_cost bigint)
language sql stable security definer set search_path = public as $$
  with li as (
    select ii.department_id, ii.quantity::numeric * ii.unit_price as amount, i.total::numeric as total, i.payer_amount::numeric as payer_amount, i.paid::numeric as paid
    from invoice_items ii join invoices i on i.id = ii.invoice_id
    where i.clinic_id = current_clinic_id() and i.status <> 'annulee'
      and i.issued_at::date between p_from and p_to
  ), rev as (
    select department_id, sum(amount)::bigint billed,
      sum(case when total > 0 then amount * payer_amount / total else 0 end)::bigint payer_part,
      sum(case when total > 0 then amount * (total - payer_amount) / total else amount end)::bigint patient_part,
      sum(case when total > 0 then amount * least(paid, total) / total else 0 end)::bigint collected,
      count(*) lines
    from li group by department_id
  ), mnt as (
    select e.department_id, sum(w.parts_cost + w.external_cost)::bigint cost
    from work_orders w join equipment e on e.id = w.equipment_id
    where w.clinic_id = current_clinic_id() and w.finished_at::date between p_from and p_to
    group by e.department_id
  )
  , ids as (select department_id from rev union select department_id from mnt)
  select ids.department_id, coalesce(r.billed, 0), coalesce(r.payer_part, 0), coalesce(r.patient_part, 0),
         coalesce(r.collected, 0), coalesce(r.lines, 0), coalesce(m.cost, 0)
  from ids left join rev r on r.department_id is not distinct from ids.department_id
           left join mnt m on m.department_id is not distinct from ids.department_id
  where has_role('admin','direction','caisse')
     -- un chef de service voit les chiffres de son propre service
     or ids.department_id in (select id from departments where head_id = auth.uid() and clinic_id = current_clinic_id())
$$;

-- activité d'un service (consultations, séjours, lits)
create or replace function department_activity(p_from date, p_to date)
returns table(department_id uuid, consultations bigint, admissions bigint, beds bigint, occupied bigint)
language sql stable security definer set search_path = public as $$
  with c as (select department_id, count(*) n from opd_visits where clinic_id = current_clinic_id() and visit_date between p_from and p_to and status <> 'annulee' group by 1),
       a as (select w.department_id, count(*) n from admissions ad join wards w on w.id = ad.ward_id where ad.clinic_id = current_clinic_id() and ad.admitted_at::date between p_from and p_to group by 1),
       b as (select w.department_id, count(*) n, count(*) filter (where bd.status = 'occupe') occ from beds bd join wards w on w.id = bd.ward_id where bd.clinic_id = current_clinic_id() and w.active group by 1),
       ids as (select department_id from c union select department_id from a union select department_id from b)
  select ids.department_id, coalesce(c.n, 0), coalesce(a.n, 0), coalesce(b.n, 0), coalesce(b.occ, 0)
  from ids left join c using (department_id) left join a using (department_id) left join b using (department_id)
$$;

-- ================================================================ création d'établissement
create or replace function create_clinic(p_name text, p_full_name text, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_clinic uuid; v_email text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if exists (select 1 from profiles where id = auth.uid()) then
    raise exception 'Ce compte est déjà rattaché à une clinique';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into clinics(name, phone, email) values (p_name, p_phone, v_email) returning id into v_clinic;
  insert into profiles(id, clinic_id, full_name, email, phone, role)
    values (auth.uid(), v_clinic, p_full_name, v_email, p_phone, 'admin');
  perform seed_clinic_reference(v_clinic);
  perform seed_drug_catalog(v_clinic);
  perform seed_theatres(v_clinic);
  perform seed_imaging_catalog(v_clinic);
  perform seed_hospital_departments(v_clinic);
  return v_clinic;
end $$;

-- établissements existants
do $$ declare c uuid; begin
  for c in select id from clinics loop perform seed_hospital_departments(c); end loop;
end $$;

-- suppression d'un établissement : le journal ne bloque plus la suppression en cascade
create or replace function trg_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  r := coalesce(new, old);
  if tg_op = 'DELETE' and not exists (select 1 from clinics where id = r.clinic_id) then return null; end if;
  insert into audit_log(clinic_id, user_id, action, table_name, row_id)
  values (r.clinic_id, auth.uid(), lower(tg_op), tg_table_name,
          coalesce(to_jsonb(r)->>'id', to_jsonb(r)->>'visit_id', to_jsonb(r)->>'order_id'));
  return null;
end $$;

grant execute on function department_finance(date, date), department_activity(date, date) to authenticated;
