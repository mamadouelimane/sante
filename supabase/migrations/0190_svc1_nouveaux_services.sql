-- Lot SVC1 : services de soins spécialisés supplémentaires d'un grand hôpital (34 services). Créés pour chaque
-- établissement, sans tarif de consultation (0 : chaque établissement fixe le sien) et sans unité d'hospitalisation
-- (créée par l'établissement s'il en a une). Rejouable.
create or replace function seed_specialized_departments(p_clinic uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d record;
begin
  for d in select * from (values
    ('CIR','Cardiologie interventionnelle et rythmologie','Médecine','clinique',35,true),
    ('UNV','Unité neuro-vasculaire (AVC)','Médecine','clinique',36,true),
    ('ALL','Allergologie et immunologie clinique','Médecine','clinique',37,true),
    ('ADD','Addictologie','Médecine','clinique',38,true),
    ('PDP','Pédopsychiatrie','Médecine','clinique',39,true),
    ('PAL','Soins palliatifs et centre de la douleur','Médecine','clinique',40,true),
    ('MNU','Médecine nucléaire','Médecine','clinique',41,true),
    ('GEN','Génétique médicale','Médecine','clinique',42,true),
    ('MSP','Médecine du sport','Médecine','clinique',43,true),
    ('MLG','Médecine légale','Médecine','clinique',44,true),
    ('CVA','Chirurgie vasculaire','Chirurgie','chirurgie',55,true),
    ('CCA','Chirurgie oncologique (carcinologique)','Chirurgie','chirurgie',56,true),
    ('CEB','Chirurgie endocrinienne et bariatrique','Chirurgie','chirurgie',57,true),
    ('UCA','Unité de chirurgie ambulatoire','Chirurgie','chirurgie',58,true),
    ('TRE','Transplantation rénale','Chirurgie','chirurgie',59,false),
    ('PMA','Médecine de la reproduction (PMA)','Mère et enfant','mere_enfant',65,true),
    ('SEN','Sénologie','Mère et enfant','mere_enfant',66,true),
    ('GRS','Grossesses à risque','Mère et enfant','mere_enfant',67,true),
    ('PDS','Pédiatrie spécialisée (cardio, néphro, onco-pédiatrie, drépanocytose)','Mère et enfant','mere_enfant',68,true),
    ('UGO','Urgences gynéco-obstétricales','Urgences et soins critiques','critique',15,true),
    ('RPN','Réanimation pédiatrique et néonatale','Urgences et soins critiques','critique',16,true),
    ('CGB','Centre des grands brûlés','Urgences et soins critiques','critique',17,true),
    ('DCH','Salle de déchocage','Urgences et soins critiques','critique',18,true),
    ('ENE','Explorations neurologiques (EEG, EMG)','Plateau médico-technique','medico_technique',78,true),
    ('KTC','Salle de cathétérisme cardiaque','Plateau médico-technique','medico_technique',79,true),
    ('KIN','Kinésithérapie','Rééducation et soins de support','ambulatoire',84,true),
    ('ORP','Orthophonie','Rééducation et soins de support','ambulatoire',85,true),
    ('ERG','Ergothérapie','Rééducation et soins de support','ambulatoire',86,true),
    ('PSM','Psychomotricité','Rééducation et soins de support','ambulatoire',87,true),
    ('APP','Appareillage et orthopédie technique','Rééducation et soins de support','ambulatoire',88,true),
    ('DIE','Diététique et nutrition clinique','Rééducation et soins de support','ambulatoire',89,true),
    ('PCL','Psychologie clinique','Rééducation et soins de support','ambulatoire',90,true),
    ('HAD','Hospitalisation à domicile','Rééducation et soins de support','ambulatoire',91,true),
    ('CTE','Centre de traitement des épidémies','Santé publique','critique',92,true)
  ) as t(code, name, pole, kind, sort, active)
  loop
    insert into departments (clinic_id, code, name, pole, kind, consultation_price, sort, active, cost_center, revenue_center)
    values (p_clinic, d.code, d.name, d.pole, d.kind, 0, d.sort, d.active, 'CC-' || d.code, true)
    on conflict (clinic_id, name) do update set code = coalesce(departments.code, excluded.code), pole = excluded.pole, kind = excluded.kind,
      sort = excluded.sort, cost_center = coalesce(departments.cost_center, excluded.cost_center);
  end loop;
end $$;
revoke execute on function seed_specialized_departments(uuid) from public, anon, authenticated;

-- Établissements existants qui ont déjà leurs services, et tout nouvel établissement (après la création des services de base).
select seed_specialized_departments(c.id) from clinics c where exists (select 1 from departments d where d.clinic_id = c.id and d.code = 'OPH');
create or replace function departments_seed_specialized() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.code = 'OPH' then perform seed_specialized_departments(new.clinic_id); end if;
  return new;
end $$;
drop trigger if exists departments_seed_specialized on departments;
create trigger departments_seed_specialized after insert on departments for each row execute function departments_seed_specialized();
