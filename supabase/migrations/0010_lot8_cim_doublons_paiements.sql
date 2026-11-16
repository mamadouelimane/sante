-- Gravity Santé — lot 8 : codage CIM-10 et liste de problèmes, maladies à déclaration
-- obligatoire, détection et fusion des doublons, reprise de données, paiement mobile
-- (Wave, Orange Money) confirmé automatiquement.
-- Idempotent.

-- ================================================================ CIM-10
create table if not exists icd10 (
  code text primary key,
  label text not null,
  chapter text not null,
  notifiable boolean not null default false   -- maladie à déclaration obligatoire (SIMR / IDSR)
);
alter table icd10 enable row level security;
drop policy if exists icd10_read on icd10;
create policy icd10_read on icd10 for select using (true);
grant select on icd10 to authenticated, service_role;

insert into icd10(code, label, chapter, notifiable) values
-- I. Maladies infectieuses et parasitaires
('A00','Choléra','I',true),
('A01.0','Fièvre typhoïde','I',false),
('A01.4','Paratyphoïde, sans précision','I',false),
('A03','Shigellose','I',false),
('A06.0','Dysenterie amibienne aiguë','I',false),
('A07.1','Giardiase','I',false),
('A08.0','Entérite à rotavirus','I',false),
('A09','Diarrhée et gastro-entérite d''origine présumée infectieuse','I',false),
('A15.0','Tuberculose pulmonaire, confirmée par examen microscopique','I',true),
('A16.2','Tuberculose pulmonaire, sans confirmation','I',true),
('A18.0','Tuberculose osseuse et articulaire','I',true),
('A20','Peste','I',true),
('A22','Charbon','I',true),
('A27','Leptospirose','I',false),
('A30','Lèpre','I',true),
('A33','Tétanos néonatal','I',true),
('A35','Tétanos (autre)','I',true),
('A36','Diphtérie','I',true),
('A37','Coqueluche','I',true),
('A39.0','Méningite à méningocoques','I',true),
('A40','Septicémie à streptocoques','I',false),
('A41.9','Septicémie, sans précision','I',false),
('A46','Érysipèle','I',false),
('A49.9','Infection bactérienne, sans précision','I',false),
('A50','Syphilis congénitale','I',false),
('A53.9','Syphilis, sans précision','I',false),
('A54','Infection gonococcique','I',false),
('A56','Infection à Chlamydia, sexuellement transmise','I',false),
('A59','Trichomonase','I',false),
('A63.8','Autres infections sexuellement transmissibles précisées','I',false),
('A64','Infection sexuellement transmissible, sans précision','I',false),
('A80','Poliomyélite aiguë (paralysie flasque aiguë)','I',true),
('A82','Rage','I',true),
('A87.9','Méningite virale, sans précision','I',true),
('A90','Dengue','I',true),
('A91','Dengue hémorragique','I',true),
('A92.0','Chikungunya','I',true),
('A92.4','Fièvre de la vallée du Rift','I',true),
('A95','Fièvre jaune','I',true),
('A96.2','Fièvre de Lassa','I',true),
('A98.3','Maladie à virus de Marburg','I',true),
('A98.4','Maladie à virus Ebola','I',true),
('B01','Varicelle','I',false),
('B02','Zona','I',false),
('B04','Variole du singe (mpox)','I',true),
('B05','Rougeole','I',true),
('B06','Rubéole','I',true),
('B15','Hépatite aiguë A','I',false),
('B16','Hépatite aiguë B','I',false),
('B17.1','Hépatite aiguë C','I',false),
('B18.1','Hépatite virale chronique B','I',false),
('B18.2','Hépatite virale chronique C','I',false),
('B20','Maladie due au VIH','I',false),
('B24','Infection par le VIH, sans précision','I',false),
('B26','Oreillons','I',false),
('B35.0','Teigne de la barbe et du cuir chevelu','I',false),
('B36.0','Pityriasis versicolor','I',false),
('B37.0','Candidose buccale','I',false),
('B37.3','Candidose vulvo-vaginale','I',false),
('B50.0','Paludisme à P. falciparum avec complications cérébrales','I',true),
('B50.8','Paludisme grave à P. falciparum, autres formes','I',true),
('B50.9','Paludisme à P. falciparum, sans précision','I',true),
('B53.8','Paludisme confirmé, autre parasite','I',true),
('B54','Paludisme, sans précision','I',true),
('B55.1','Leishmaniose cutanée','I',false),
('B65.0','Schistosomiase urinaire (bilharziose)','I',false),
('B65.1','Schistosomiase intestinale','I',false),
('B68','Téniase','I',false),
('B76','Ankylostomiase','I',false),
('B77','Ascaridiase','I',false),
('B80','Oxyurose','I',false),
('B82.9','Parasitose intestinale, sans précision','I',false),
('B86','Gale','I',false),
-- II. Tumeurs
('C16','Tumeur maligne de l''estomac','II',false),
('C18','Tumeur maligne du côlon','II',false),
('C22.0','Carcinome hépatocellulaire','II',false),
('C34','Tumeur maligne des bronches et du poumon','II',false),
('C50','Tumeur maligne du sein','II',false),
('C53','Tumeur maligne du col de l''utérus','II',false),
('C61','Tumeur maligne de la prostate','II',false),
('C91.0','Leucémie lymphoblastique aiguë','II',false),
('C95.9','Leucémie, sans précision','II',false),
('D25','Léiomyome de l''utérus (fibrome)','II',false),
('D36.9','Tumeur bénigne, siège non précisé','II',false),
-- III. Sang
('D50.9','Anémie par carence en fer','III',false),
('D53.9','Anémie nutritionnelle, sans précision','III',false),
('D57.0','Drépanocytose avec crise','III',false),
('D57.1','Drépanocytose sans crise','III',false),
('D58.2','Autres hémoglobinopathies','III',false),
('D64.9','Anémie, sans précision','III',false),
('D69.6','Thrombopénie, sans précision','III',false),
-- IV. Endocrinologie, nutrition
('E03.9','Hypothyroïdie, sans précision','IV',false),
('E05.9','Hyperthyroïdie, sans précision','IV',false),
('E10','Diabète de type 1','IV',false),
('E11','Diabète de type 2','IV',false),
('E14.9','Diabète, sans précision, sans complication','IV',false),
('E16.2','Hypoglycémie, sans précision','IV',false),
('E40','Kwashiorkor','IV',false),
('E41','Marasme nutritionnel','IV',false),
('E43','Malnutrition protéino-énergétique grave','IV',false),
('E44.0','Malnutrition protéino-énergétique modérée','IV',false),
('E46','Malnutrition protéino-énergétique, sans précision','IV',false),
('E66.9','Obésité, sans précision','IV',false),
('E78.5','Hyperlipidémie, sans précision','IV',false),
('E86','Déshydratation','IV',false),
('E87.6','Hypokaliémie','IV',false),
-- V. Troubles mentaux
('F10.2','Troubles liés à l''alcool, syndrome de dépendance','V',false),
('F20.9','Schizophrénie, sans précision','V',false),
('F31.9','Trouble affectif bipolaire, sans précision','V',false),
('F32.9','Épisode dépressif, sans précision','V',false),
('F41.1','Anxiété généralisée','V',false),
('F41.9','Trouble anxieux, sans précision','V',false),
-- VI. Système nerveux
('G00.9','Méningite bactérienne, sans précision','VI',true),
('G03.9','Méningite, sans précision','VI',true),
('G40.9','Épilepsie, sans précision','VI',false),
('G41.9','État de mal épileptique','VI',false),
('G43.9','Migraine, sans précision','VI',false),
('G44.2','Céphalée de tension','VI',false),
('G51.0','Paralysie faciale (de Bell)','VI',false),
('G62.9','Polynévrite, sans précision','VI',false),
('G80.9','Paralysie cérébrale, sans précision','VI',false),
-- VII-VIII. Œil, oreille
('H10.9','Conjonctivite, sans précision','VII',false),
('H25.9','Cataracte sénile, sans précision','VII',false),
('H40.9','Glaucome, sans précision','VII',false),
('H52.1','Myopie','VII',false),
('H66.9','Otite moyenne, sans précision','VIII',false),
('H60.9','Otite externe, sans précision','VIII',false),
-- IX. Appareil circulatoire
('I10','Hypertension artérielle essentielle','IX',false),
('I11.9','Cardiopathie hypertensive sans insuffisance cardiaque','IX',false),
('I20.9','Angine de poitrine, sans précision','IX',false),
('I21.9','Infarctus aigu du myocarde, sans précision','IX',false),
('I26.9','Embolie pulmonaire','IX',false),
('I42.9','Cardiomyopathie, sans précision','IX',false),
('I48','Fibrillation et flutter auriculaires','IX',false),
('I50.9','Insuffisance cardiaque, sans précision','IX',false),
('I61.9','Hémorragie intracérébrale, sans précision','IX',false),
('I63.9','Infarctus cérébral, sans précision','IX',false),
('I64','Accident vasculaire cérébral, non précisé','IX',false),
('I80.2','Thrombose veineuse profonde des membres inférieurs','IX',false),
('I83.9','Varices des membres inférieurs','IX',false),
('I84','Hémorroïdes','IX',false),
-- X. Appareil respiratoire
('J00','Rhinopharyngite aiguë','X',false),
('J01.9','Sinusite aiguë, sans précision','X',false),
('J02.9','Pharyngite aiguë, sans précision','X',false),
('J03.9','Amygdalite aiguë, sans précision','X',false),
('J06.9','Infection aiguë des voies respiratoires supérieures','X',false),
('J09','Grippe due à un virus grippal zoonotique ou pandémique','X',true),
('J11.1','Grippe, virus non identifié','X',false),
('J15.9','Pneumonie bactérienne, sans précision','X',false),
('J18.9','Pneumonie, sans précision','X',false),
('J20.9','Bronchite aiguë, sans précision','X',false),
('J21.9','Bronchiolite aiguë, sans précision','X',false),
('J30.4','Rhinite allergique, sans précision','X',false),
('J44.9','Bronchopneumopathie chronique obstructive','X',false),
('J45.9','Asthme, sans précision','X',false),
('J46','État de mal asthmatique','X',false),
('J81','Œdème pulmonaire','X',false),
('J90','Épanchement pleural','X',false),
('J96.0','Insuffisance respiratoire aiguë','X',false),
-- XI. Appareil digestif
('K02.9','Carie dentaire, sans précision','XI',false),
('K04.7','Abcès dentaire','XI',false),
('K05.1','Gingivite chronique','XI',false),
('K21.9','Reflux gastro-œsophagien','XI',false),
('K25.9','Ulcère de l''estomac','XI',false),
('K27.9','Ulcère digestif, sans précision','XI',false),
('K29.7','Gastrite, sans précision','XI',false),
('K30','Dyspepsie','XI',false),
('K35.8','Appendicite aiguë','XI',false),
('K40.9','Hernie inguinale','XI',false),
('K42.9','Hernie ombilicale','XI',false),
('K56.6','Occlusion intestinale','XI',false),
('K57.3','Diverticulose du côlon','XI',false),
('K59.0','Constipation','XI',false),
('K65.0','Péritonite aiguë','XI',false),
('K70.3','Cirrhose alcoolique du foie','XI',false),
('K74.6','Cirrhose du foie, autre et sans précision','XI',false),
('K80.2','Lithiase biliaire sans cholécystite','XI',false),
('K81.0','Cholécystite aiguë','XI',false),
('K85.9','Pancréatite aiguë','XI',false),
('K92.2','Hémorragie digestive, sans précision','XI',false),
-- XII. Peau
('L01.0','Impétigo','XII',false),
('L02.9','Abcès cutané, furoncle','XII',false),
('L03.9','Cellulite (phlegmon), sans précision','XII',false),
('L08.9','Infection de la peau, sans précision','XII',false),
('L20.9','Dermatite atopique (eczéma)','XII',false),
('L23.9','Dermatite allergique de contact','XII',false),
('L30.9','Dermatite, sans précision','XII',false),
('L50.9','Urticaire, sans précision','XII',false),
('L89','Escarre','XII',false),
-- XIII. Ostéo-articulaire
('M10.9','Goutte, sans précision','XIII',false),
('M13.9','Arthrite, sans précision','XIII',false),
('M17.9','Gonarthrose','XIII',false),
('M19.9','Arthrose, sans précision','XIII',false),
('M25.5','Douleur articulaire','XIII',false),
('M54.2','Cervicalgie','XIII',false),
('M54.4','Lombosciatique','XIII',false),
('M54.5','Lombalgie basse','XIII',false),
('M79.1','Myalgie','XIII',false),
('M86.9','Ostéomyélite, sans précision','XIII',false),
-- XIV. Appareil génito-urinaire
('N03.9','Syndrome néphritique chronique','XIV',false),
('N04.9','Syndrome néphrotique','XIV',false),
('N17.9','Insuffisance rénale aiguë','XIV',false),
('N18.9','Maladie rénale chronique','XIV',false),
('N20.0','Calcul du rein','XIV',false),
('N30.0','Cystite aiguë','XIV',false),
('N39.0','Infection des voies urinaires, siège non précisé','XIV',false),
('N40','Hypertrophie (adénome) de la prostate','XIV',false),
('N45.9','Orchi-épididymite','XIV',false),
('N70.9','Salpingite et ovarite (infection génitale haute)','XIV',false),
('N73.9','Maladie inflammatoire pelvienne','XIV',false),
('N76.0','Vaginite aiguë','XIV',false),
('N92.0','Ménorragie','XIV',false),
('N94.6','Dysménorrhée','XIV',false),
('N97.9','Stérilité de la femme','XIV',false),
-- XV. Grossesse, accouchement, puerpéralité
('O00.9','Grossesse extra-utérine','XV',false),
('O03.9','Avortement spontané complet','XV',false),
('O06.9','Avortement, sans précision','XV',false),
('O10.0','Hypertension essentielle préexistante compliquant la grossesse','XV',false),
('O13','Hypertension gestationnelle','XV',false),
('O14.1','Prééclampsie sévère','XV',false),
('O14.9','Prééclampsie, sans précision','XV',false),
('O15.0','Éclampsie au cours de la grossesse','XV',false),
('O20.0','Menace d''avortement','XV',false),
('O21.0','Hyperémèse gravidique bénigne','XV',false),
('O23.4','Infection urinaire au cours de la grossesse','XV',false),
('O24.4','Diabète sucré survenant au cours de la grossesse','XV',false),
('O36.5','Retard de croissance fœtale','XV',false),
('O41.1','Infection du sac amniotique et des membranes','XV',false),
('O42.9','Rupture prématurée des membranes','XV',false),
('O44.1','Placenta prævia avec hémorragie','XV',false),
('O45.9','Hématome rétroplacentaire','XV',false),
('O48','Grossesse prolongée','XV',false),
('O60.1','Accouchement prématuré','XV',false),
('O62.2','Inertie utérine','XV',false),
('O64.9','Dystocie due à une position ou présentation anormale','XV',false),
('O65.4','Dystocie due à une disproportion fœto-pelvienne','XV',false),
('O68.0','Souffrance fœtale aiguë pendant le travail','XV',false),
('O71.1','Rupture utérine pendant le travail','XV',false),
('O72.1','Hémorragie du post-partum immédiat','XV',false),
('O80','Accouchement unique et spontané','XV',false),
('O82','Accouchement unique par césarienne','XV',false),
('O85','Infection puerpérale','XV',false),
('O95','Mort maternelle de cause non précisée','XV',true),
('O99.0','Anémie compliquant la grossesse','XV',false),
-- XVI. Période périnatale
('P05.9','Retard de croissance fœtale (petit poids)','XVI',false),
('P07.3','Prématurité (autres enfants nés avant terme)','XVI',false),
('P21.9','Asphyxie obstétricale, sans précision','XVI',false),
('P22.0','Détresse respiratoire du nouveau-né','XVI',false),
('P36.9','Infection néonatale (sepsis), sans précision','XVI',false),
('P59.9','Ictère néonatal, sans précision','XVI',false),
('P95','Mort fœtale (mort-né)','XVI',false),
-- XVII. Malformations
('Q21.0','Communication interventriculaire','XVII',false),
('Q35.9','Fente palatine','XVII',false),
('Q36.9','Fente labiale (bec-de-lièvre)','XVII',false),
('Q66.0','Pied bot varus équin','XVII',false),
-- XVIII. Symptômes
('R05','Toux','XVIII',false),
('R06.0','Dyspnée','XVIII',false),
('R10.4','Douleurs abdominales','XVIII',false),
('R11','Nausées et vomissements','XVIII',false),
('R50.9','Fièvre, sans précision','XVIII',false),
('R51','Céphalée','XVIII',false),
('R56.0','Convulsions fébriles','XVIII',false),
('R57.9','Choc, sans précision','XVIII',false),
('R63.4','Perte de poids anormale','XVIII',false),
('R68.8','Altération de l''état général','XVIII',false),
('R73.9','Hyperglycémie, sans précision','XVIII',false),
-- XIX. Traumatismes, intoxications
('S01.9','Plaie ouverte de la tête','XIX',false),
('S06.0','Commotion cérébrale','XIX',false),
('S06.9','Traumatisme intracrânien','XIX',false),
('S42.0','Fracture de la clavicule','XIX',false),
('S52.5','Fracture de l''extrémité inférieure du radius','XIX',false),
('S61.9','Plaie ouverte du poignet et de la main','XIX',false),
('S72.0','Fracture du col du fémur','XIX',false),
('S82.2','Fracture de la diaphyse du tibia','XIX',false),
('S93.4','Entorse de la cheville','XIX',false),
('T07','Traumatismes multiples','XIX',false),
('T14.1','Plaie ouverte, siège non précisé','XIX',false),
('T30.0','Brûlure, siège non précisé','XIX',false),
('T50.9','Intoxication médicamenteuse','XIX',false),
('T60.9','Intoxication par pesticide','XIX',false),
('T63.0','Envenimation par morsure de serpent','XIX',false),
('T63.2','Piqûre de scorpion','XIX',false),
('T78.2','Choc anaphylactique','XIX',false),
-- XX. Causes externes
('V89.2','Accident de la circulation','XX',false),
('W19','Chute','XX',false),
('W54','Morsure de chien','XX',true),
('X99','Agression par objet tranchant','XX',false),
-- XXI. Facteurs influant sur l'état de santé
('Z00.0','Examen médical général','XXI',false),
('Z00.1','Examen de santé de routine de l''enfant','XXI',false),
('Z01.4','Examen gynécologique','XXI',false),
('Z23','Vaccination','XXI',false),
('Z30.0','Conseils en contraception','XXI',false),
('Z34.9','Surveillance d''une grossesse normale','XXI',false),
('Z39.2','Suivi postnatal de routine','XXI',false),
('Z48.0','Soins de pansement et de sutures','XXI',false),
('Z71.1','Personne venue pour un conseil, sans diagnostic','XXI',false),
('Z76.0','Renouvellement d''ordonnance','XXI',false),
-- XXII. Codes d'urgence
('U07.1','COVID-19, virus identifié','XXII',true),
('U07.2','COVID-19, virus non identifié','XXII',true)
on conflict (code) do update set label = excluded.label, chapter = excluded.chapter, notifiable = excluded.notifiable;

-- diagnostics codés : consultation, hospitalisation ou liste de problèmes
create table if not exists diagnoses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete cascade,
  admission_id uuid references admissions(id) on delete cascade,
  code text not null references icd10(code),
  label text not null,
  rank text not null default 'principal' check (rank in ('principal','associe')),
  certainty text not null default 'confirme' check (certainty in ('confirme','presume')),
  chronic boolean not null default false,      -- reste dans la liste des problèmes actifs
  status text not null default 'actif' check (status in ('actif','resolu','errone')),
  onset_date date not null default current_date,
  resolved_at timestamptz,
  note text,
  recorded_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists diagnoses_patient_idx on diagnoses(patient_id, status);
create index if not exists diagnoses_clinic_date_idx on diagnoses(clinic_id, onset_date, code);
create index if not exists diagnoses_visit_idx on diagnoses(visit_id);
create index if not exists diagnoses_adm_idx on diagnoses(admission_id);
create unique index if not exists diagnoses_one_principal_visit on diagnoses(visit_id) where rank = 'principal' and visit_id is not null and status <> 'errone';
create unique index if not exists diagnoses_one_principal_adm on diagnoses(admission_id) where rank = 'principal' and admission_id is not null and status <> 'errone';

alter table clinics add column if not exists require_icd boolean not null default true;
alter table admissions add column if not exists icd_code text references icd10(code);

-- un diagnostic de maladie à déclaration obligatoire alerte les administrateurs
create or replace function diagnoses_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare d icd10; u uuid; p patients;
begin
  select * into d from icd10 where code = new.code;
  if tg_op = 'INSERT' and d.notifiable then
    select * into p from patients where id = new.patient_id;
    for u in select id from profiles where clinic_id = new.clinic_id and active and role in ('admin','direction') loop
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (new.clinic_id, u, 'warn', 'Maladie à déclaration obligatoire',
              d.code || ' ' || d.label || ' — ' || p.first_name || ' ' || p.last_name || ' (' || p.file_number || ')',
              '/rapports/surveillance', new.patient_id);
    end loop;
  end if;
  -- le diagnostic principal d'un séjour est reporté sur l'hospitalisation
  if new.admission_id is not null and new.rank = 'principal' and new.status <> 'errone' then
    update admissions set icd_code = new.code, diagnosis = coalesce(diagnosis, new.label) where id = new.admission_id;
  elsif new.admission_id is not null and new.rank = 'principal' and new.status = 'errone' then
    update admissions set icd_code = null where id = new.admission_id and icd_code = new.code;
  end if;
  return null;
end $$;
drop trigger if exists diagnoses_after on diagnoses;
create trigger diagnoses_after after insert or update on diagnoses for each row execute function diagnoses_after();

-- on ne sort pas un patient hospitalisé sans diagnostic principal codé (si la clinique l'exige)
create or replace function admissions_require_icd() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('sortie','transfere','decede') and old.status = 'en_cours' and new.icd_code is null
     and (select require_icd from clinics where id = new.clinic_id) then
    raise exception 'Diagnostic principal CIM-10 obligatoire avant la sortie';
  end if;
  return new;
end $$;
drop trigger if exists admissions_require_icd on admissions;
create trigger admissions_require_icd before update on admissions for each row execute function admissions_require_icd();

-- ================================================================ doublons
-- clé phonétique adaptée aux noms d'Afrique de l'Ouest : Ndiaye / Ndiay / N'Diaye,
-- Mouhamed / Mohamed / Muhamad, Sy / Si, Thiam / Tiam, Cissé / Sisse…
create or replace function name_key(s text) returns text
language plpgsql immutable as $$
declare k text;
begin
  if s is null then return ''; end if;
  k := lower(translate(s, 'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÇçÑñŸÿ', 'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYy'));
  k := regexp_replace(k, '[^a-z]', '', 'g');
  k := replace(k, 'ph', 'f');
  k := replace(k, 'th', 't');
  k := replace(k, 'ch', 'x');
  k := replace(k, 'sh', 'x');
  k := replace(k, 'ou', 'u');
  k := replace(k, 'oo', 'u');
  k := replace(k, 'w', 'u');
  k := replace(k, 'qu', 'k');
  k := replace(k, 'q', 'k');
  k := replace(k, 'ck', 'k');
  k := regexp_replace(k, 'c([eiy])', 's\1', 'g');
  k := replace(k, 'c', 'k');
  k := replace(k, 'z', 's');
  k := replace(k, 'y', 'i');
  k := replace(k, 'h', '');
  k := regexp_replace(k, '(.)\1+', '\1', 'g');   -- lettres doublées
  k := regexp_replace(k, '([aeiou])[aeiou]+', '\1', 'g');
  k := regexp_replace(k, '(.)e$', '\1');          -- e final muet
  k := replace(k, 'o', 'u');
  -- squelette : première lettre, consonnes, puis la première voyelle
  return left(k, 1) || regexp_replace(substr(k, 2), '[aeiou]', '', 'g') || coalesce(substring(k from '[aeiou]'), '');
end $$;

create or replace function phone_key(s text) returns text
language sql immutable as $$ select right(regexp_replace(coalesce(s, ''), '\D', '', 'g'), 9) $$;

alter table patients add column if not exists first_key text generated always as (name_key(first_name)) stored;
alter table patients add column if not exists last_key text generated always as (name_key(last_name)) stored;
alter table patients add column if not exists legacy_number text;          -- n° de dossier de l'ancien logiciel
create index if not exists patients_keys_idx on patients(clinic_id, last_key, first_key);
create index if not exists patients_legacy_idx on patients(clinic_id, legacy_number);

create or replace function dup_score(a_first text, a_last text, a_birth date, a_phone text, a_nin text,
                                     b patients) returns integer
language plpgsql immutable as $$
declare s integer := 0; fa text := name_key(a_first); la text := name_key(a_last);
begin
  if a_nin is not null and a_nin <> '' and a_nin = b.nin then return 100; end if;
  if la = b.last_key and fa = b.first_key then s := 60;
  elsif la = b.first_key and fa = b.last_key then s := 50;           -- prénom et nom inversés
  elsif la = b.last_key then s := 25;
  elsif fa = b.first_key then s := 15;
  end if;
  if a_birth is not null and b.birth_date is not null then
    if a_birth = b.birth_date then s := s + 30;
    elsif extract(year from a_birth) = extract(year from b.birth_date) then s := s + 10;
    else s := s - 20; end if;
  end if;
  if phone_key(a_phone) <> '' and phone_key(a_phone) = phone_key(b.phone) then s := s + 25; end if;
  return greatest(least(s, 99), 0);
end $$;

create or replace function find_duplicates(p_first text, p_last text, p_birth date default null,
  p_phone text default null, p_nin text default null, p_exclude uuid default null)
returns table(id uuid, file_number text, first_name text, last_name text, birth_date date, phone text, score integer)
language sql stable security definer set search_path = public as $$
  select p.id, p.file_number, p.first_name, p.last_name, p.birth_date, p.phone,
         dup_score(p_first, p_last, p_birth, p_phone, p_nin, p) as score
  from patients p
  where p.clinic_id = current_clinic_id()
    and (p_exclude is null or p.id <> p_exclude)
    and (p.last_key in (name_key(p_last), name_key(p_first)) or p.first_key = name_key(p_first)
         or (phone_key(p_phone) <> '' and phone_key(p.phone) = phone_key(p_phone))
         or (p_nin is not null and p.nin = p_nin))
    and can_see_patient(p.id, p.confidential, p.created_by)
    and dup_score(p_first, p_last, p_birth, p_phone, p_nin, p) >= 50
  order by score desc
  limit 8
$$;

-- paires suspectes dans toute la base de la clinique
create or replace function duplicate_pairs(p_min integer default 70)
returns table(a uuid, b uuid, score integer)
language sql stable security definer set search_path = public as $$
  select x.id, y.id, dup_score(x.first_name, x.last_name, x.birth_date, x.phone, x.nin, y)
  from patients x
  join patients y on y.clinic_id = x.clinic_id and y.id > x.id
       and (y.last_key = x.last_key or y.last_key = x.first_key or (x.nin is not null and y.nin = x.nin))
  where x.clinic_id = current_clinic_id() and has_role('admin','accueil','direction')
    and dup_score(x.first_name, x.last_name, x.birth_date, x.phone, x.nin, y) >= p_min
  order by 3 desc
  limit 200
$$;

create table if not exists patient_merges (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kept_id uuid not null references patients(id) on delete cascade,
  merged_file_number text not null,
  merged_snapshot jsonb not null,
  moved jsonb not null default '{}',
  reason text,
  merged_by uuid references profiles(id) on delete set null,
  merged_at timestamptz not null default now()
);
create table if not exists duplicate_dismissals (
  clinic_id uuid not null references clinics(id) on delete cascade,
  a uuid not null references patients(id) on delete cascade,
  b uuid not null references patients(id) on delete cascade,
  dismissed_by uuid references profiles(id) on delete set null,
  dismissed_at timestamptz not null default now(),
  primary key (a, b)
);

-- fusion : toutes les données du dossier supprimé passent sur le dossier conservé
create or replace function merge_patients(p_keep uuid, p_drop uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare k patients; d patients; r record; n integer; moved jsonb := '{}';
begin
  if not has_role('admin') then raise exception 'Fusion réservée à l''administrateur'; end if;
  if p_keep = p_drop then raise exception 'Choisissez deux dossiers différents'; end if;
  select * into k from patients where id = p_keep and clinic_id = current_clinic_id() for update;
  select * into d from patients where id = p_drop and clinic_id = current_clinic_id() for update;
  if k.id is null or d.id is null then raise exception 'Dossier introuvable'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Motif de la fusion obligatoire'; end if;
  if k.nin is not null and d.nin is not null and k.nin <> d.nin then
    raise exception 'Les deux dossiers ont des NIN différents : ce ne sont pas les mêmes personnes';
  end if;

  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.confrelid = 'public.patients'::regclass
      and c.conrelid <> 'public.duplicate_dismissals'::regclass
  loop
    execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using p_keep, p_drop;
    get diagnostics n = row_count;
    if n > 0 then moved := moved || jsonb_build_object(r.tbl || '.' || r.col, n); end if;
  end loop;

  insert into patient_merges(clinic_id, kept_id, merged_file_number, merged_snapshot, moved, reason, merged_by)
  values (k.clinic_id, k.id, d.file_number, to_jsonb(d) - 'first_key' - 'last_key', moved, p_reason, auth.uid());

  delete from duplicate_dismissals where a = p_drop or b = p_drop;
  delete from patients where id = p_drop;

  update patients set
    nin = coalesce(k.nin, d.nin),
    birth_date = coalesce(k.birth_date, d.birth_date),
    sex = coalesce(k.sex, d.sex),
    phone = coalesce(k.phone, d.phone),
    address = coalesce(k.address, d.address),
    emergency_contact = coalesce(k.emergency_contact, d.emergency_contact),
    blood_group = coalesce(k.blood_group, d.blood_group),
    payer_id = coalesce(k.payer_id, d.payer_id),
    member_number = coalesce(k.member_number, d.member_number),
    legacy_number = coalesce(k.legacy_number, d.legacy_number, d.file_number),
    allergies = array(select distinct unnest(k.allergies || d.allergies)),
    conditions = array(select distinct unnest(k.conditions || d.conditions)),
    confidential = k.confidential or d.confidential
  where id = k.id;
  return moved;
end $$;

-- ================================================================ reprise de données
create table if not exists import_batches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('patients','actes','medicaments')),
  filename text,
  status text not null default 'apercu' check (status in ('apercu','importe','abandonne')),
  rows jsonb not null default '[]',      -- lignes analysées : { line, data, errors[], duplicate }
  total integer not null default 0,
  valid integer not null default 0,
  imported integer not null default 0,
  skipped integer not null default 0,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  imported_at timestamptz
);

-- ================================================================ paiement mobile
create table if not exists payment_accounts (
  clinic_id uuid not null references clinics(id) on delete cascade,
  provider text not null check (provider in ('wave','orange_money')),
  mode text not null default 'test' check (mode in ('test','live')),
  enabled boolean not null default true,
  api_key text,              -- Wave : clé API ; Orange Money : client_id:client_secret
  webhook_secret text,       -- Wave : secret de signature des webhooks
  merchant_key text,         -- Orange Money : merchant_key
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, provider)
);
-- aucune politique : les secrets ne sont lisibles que par le serveur (service_role)
alter table payment_accounts enable row level security;
revoke all on payment_accounts from authenticated, anon;
grant select, insert, update, delete on payment_accounts to service_role;

create or replace function payment_providers() returns table(provider text, mode text, enabled boolean)
language sql stable security definer set search_path = public as $$
  select provider, mode, enabled from payment_accounts where clinic_id = current_clinic_id()
$$;

create table if not exists payment_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  provider text not null check (provider in ('wave','orange_money')),
  mode text not null default 'test',
  amount integer not null check (amount > 0),
  status text not null default 'en_attente'
    check (status in ('en_attente','payee','echouee','expiree','annulee','a_rembourser')),
  provider_ref text,         -- Wave : id de session ; Orange Money : pay_token
  notif_token text,          -- Orange Money : jeton à retrouver dans la notification
  checkout_url text,
  public_token text not null default replace(gen_random_uuid()::text, '-', ''),
  transaction_id text,
  payment_id uuid references payments(id) on delete set null,
  error text,
  raw jsonb,
  expires_at timestamptz not null default now() + interval '30 minutes',
  paid_at timestamptz,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_requests_invoice_idx on payment_requests(invoice_id);
create index if not exists payment_requests_status_idx on payment_requests(clinic_id, status, created_at desc);
create unique index if not exists payment_requests_ref_idx on payment_requests(provider, provider_ref) where provider_ref is not null;
create unique index if not exists payment_requests_tx_idx on payment_requests(provider, transaction_id) where transaction_id is not null;

-- confirmation par l'opérateur (webhook) : idempotente, n'est appelée que par le serveur
create or replace function confirm_payment_request(p_request uuid, p_amount integer, p_tx text, p_raw jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare r payment_requests; i invoices; v_paid integer; v_pay uuid; u uuid;
begin
  select * into r from payment_requests where id = p_request for update;
  if r.id is null then return 'introuvable'; end if;
  if r.status = 'payee' or r.status = 'a_rembourser' then return 'deja'; end if;
  if p_tx is not null and exists (select 1 from payment_requests where provider = r.provider and transaction_id = p_tx and id <> r.id) then
    return 'transaction_deja_utilisee';
  end if;
  if p_amount <> r.amount then
    update payment_requests set status = 'a_rembourser', transaction_id = p_tx, raw = p_raw, paid_at = now(),
      error = format('Montant reçu %s FCFA ≠ montant demandé %s FCFA', p_amount, r.amount) where id = r.id;
    return 'montant';
  end if;
  select * into i from invoices where id = r.invoice_id for update;
  select coalesce(sum(amount), 0) into v_paid from payments where invoice_id = i.id;
  if i.status = 'annulee' or v_paid + p_amount > i.total - i.payer_amount then
    update payment_requests set status = 'a_rembourser', transaction_id = p_tx, raw = p_raw, paid_at = now(),
      error = 'Facture déjà réglée ou annulée : à rembourser au patient' where id = r.id;
    for u in select id from profiles where clinic_id = r.clinic_id and active and role in ('admin','caisse') loop
      insert into notifications(clinic_id, user_id, level, title, body, link)
      values (r.clinic_id, u, 'warn', 'Paiement mobile à rembourser',
              format('%s FCFA reçus sur la facture n° %s déjà réglée', replace(to_char(p_amount, 'FM999,999,999'), ',', ' '), i.number), '/caisse/mobile');
    end loop;
    return 'trop_percu';
  end if;
  insert into payments(invoice_id, clinic_id, amount, method, reference, received_by)
  values (i.id, i.clinic_id, p_amount, r.provider, p_tx, null) returning id into v_pay;
  update payment_requests set status = 'payee', transaction_id = p_tx, raw = p_raw, paid_at = now(), payment_id = v_pay
  where id = r.id;
  if r.created_by is not null then
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
    values (r.clinic_id, r.created_by, 'info', 'Paiement reçu',
            format('%s FCFA par %s — facture n° %s', replace(to_char(p_amount, 'FM999,999,999'), ',', ' '), case r.provider when 'wave' then 'Wave' else 'Orange Money' end, i.number),
            '/factures/' || i.id, i.patient_id);
  end if;
  return 'ok';
end $$;

create or replace function fail_payment_request(p_request uuid, p_status text, p_error text, p_raw jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('echouee','expiree','annulee') then raise exception 'Statut invalide'; end if;
  update payment_requests set status = p_status, error = p_error, raw = coalesce(p_raw, raw)
  where id = p_request and status = 'en_attente';
end $$;

-- ================================================================ droits
select apply_tenant_policies('diagnoses', array['admin','medecin','infirmier']::staff_role[]);
-- données cliniques : lecture réservée aux soignants et à la direction
drop policy if exists diagnoses_select on diagnoses;
create policy diagnoses_select on diagnoses for select
  using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
select apply_tenant_policies('patient_merges', array['admin']::staff_role[]);
select apply_tenant_policies('duplicate_dismissals', array['admin','accueil']::staff_role[]);
select apply_tenant_policies('import_batches', array['admin']::staff_role[]);
select apply_tenant_policies('payment_requests', array['admin','accueil','caisse']::staff_role[]);

do $$
declare t text;
begin
  foreach t in array array['diagnoses','payment_requests','import_batches'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
  foreach t in array array['diagnoses','payment_requests'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function trg_touch()', t, t);
  end loop;
end $$;

grant select, insert, update, delete on diagnoses, patient_merges, duplicate_dismissals, import_batches, payment_requests to authenticated;
grant select, insert, update on diagnoses, payment_requests, payments, invoices, notifications to service_role;
grant select on patients, profiles, clinics to service_role;
grant insert on audit_log to service_role;
revoke execute on function confirm_payment_request(uuid, integer, text, jsonb) from public, anon, authenticated;
revoke execute on function fail_payment_request(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function confirm_payment_request(uuid, integer, text, jsonb), fail_payment_request(uuid, text, text, jsonb) to service_role;
grant execute on function find_duplicates(text, text, date, text, text, uuid), duplicate_pairs(integer),
  merge_patients(uuid, uuid, text), payment_providers(), name_key(text), phone_key(text) to authenticated;
