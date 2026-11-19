-- Lot 24 : catalogue national des médicaments (liste des médicaments essentiels, prix de cession et prix public).
-- Référentiel commun à tous les établissements, mis à jour par les opérateurs (import du fichier diffusé par la PNA).
-- Les prix chargés ici sont INDICATIFS (version de démonstration 2026-1) : ils doivent être remplacés par le fichier officiel.

create table if not exists national_drugs (
  code text primary key,
  dci text not null,
  strength text,
  form text not null,
  unit text not null,
  atc text,
  category text not null,
  levels text[] not null default '{}',
  pna_price integer not null default 0 check (pna_price >= 0),
  public_price integer not null default 0 check (public_price >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists national_drugs_dci on national_drugs(lower(dci));
create table if not exists national_catalog_versions (
  id bigint generated always as identity primary key,
  label text not null,
  official boolean not null default false,
  items integer not null,
  imported_at timestamptz not null default now(),
  imported_by uuid references auth.users(id) on delete set null default auth.uid()
);
alter table national_drugs enable row level security;
alter table national_catalog_versions enable row level security;
drop policy if exists national_drugs_read on national_drugs;
drop policy if exists national_drugs_write on national_drugs;
drop policy if exists national_catalog_versions_read on national_catalog_versions;
drop policy if exists national_catalog_versions_write on national_catalog_versions;
create policy national_drugs_read on national_drugs for select using (auth.uid() is not null);
create policy national_drugs_write on national_drugs for all using (is_platform_operator()) with check (is_platform_operator());
create policy national_catalog_versions_read on national_catalog_versions for select using (auth.uid() is not null);
create policy national_catalog_versions_write on national_catalog_versions for insert with check (is_platform_operator());
grant select, insert, update on national_drugs to authenticated;
grant select, insert on national_catalog_versions to authenticated;
revoke all on national_drugs, national_catalog_versions from anon;
grant all on national_drugs, national_catalog_versions to service_role;

insert into national_drugs(code, dci, strength, form, unit, atc, category, levels, pna_price, public_price) values
('SN-001', 'Paracétamol', '500 mg', 'comprimé', 'comprimé', 'N02BE01', 'Antalgiques', '{poste,cs,hopital}', 8, 15),
('SN-002', 'Paracétamol', '125 mg/5 ml', 'sirop', 'flacon', 'N02BE01', 'Antalgiques', '{poste,cs,hopital}', 350, 600),
('SN-003', 'Paracétamol', '1 g/100 ml', 'perfusion', 'flacon', 'N02BE01', 'Antalgiques', '{hopital}', 900, 1500),
('SN-004', 'Ibuprofène', '400 mg', 'comprimé', 'comprimé', 'M01AE01', 'Anti-inflammatoires', '{poste,cs,hopital}', 12, 25),
('SN-005', 'Diclofénac', '75 mg/3 ml', 'injectable', 'ampoule', 'M01AB05', 'Anti-inflammatoires', '{cs,hopital}', 120, 250),
('SN-006', 'Tramadol', '50 mg', 'gélule', 'gélule', 'N02AX02', 'Antalgiques', '{cs,hopital}', 45, 90),
('SN-007', 'Morphine', '10 mg/ml', 'injectable', 'ampoule', 'N02AA01', 'Antalgiques', '{hopital}', 450, 800),
('SN-008', 'Morphine', '10 mg', 'comprimé', 'comprimé', 'N02AA01', 'Antalgiques', '{hopital}', 120, 220),
('SN-009', 'Amoxicilline', '500 mg', 'gélule', 'gélule', 'J01CA04', 'Anti-infectieux', '{poste,cs,hopital}', 20, 40),
('SN-010', 'Amoxicilline', '250 mg/5 ml', 'poudre pour suspension', 'flacon', 'J01CA04', 'Anti-infectieux', '{poste,cs,hopital}', 450, 800),
('SN-011', 'Amoxicilline + acide clavulanique', '1 g', 'comprimé', 'comprimé', 'J01CR02', 'Anti-infectieux', '{cs,hopital}', 140, 250),
('SN-012', 'Ampicilline', '1 g', 'injectable', 'flacon', 'J01CA01', 'Anti-infectieux', '{cs,hopital}', 220, 400),
('SN-013', 'Benzylpénicilline', '1 MUI', 'injectable', 'flacon', 'J01CE01', 'Anti-infectieux', '{cs,hopital}', 150, 300),
('SN-014', 'Benzathine benzylpénicilline', '2,4 MUI', 'injectable', 'flacon', 'J01CE08', 'Anti-infectieux', '{cs,hopital}', 450, 800),
('SN-015', 'Cloxacilline', '500 mg', 'gélule', 'gélule', 'J01CF02', 'Anti-infectieux', '{cs,hopital}', 45, 90),
('SN-016', 'Ceftriaxone', '1 g', 'injectable', 'flacon', 'J01DD04', 'Anti-infectieux', '{cs,hopital}', 650, 1200),
('SN-017', 'Céfixime', '200 mg', 'comprimé', 'comprimé', 'J01DD08', 'Anti-infectieux', '{hopital}', 150, 300),
('SN-018', 'Ciprofloxacine', '500 mg', 'comprimé', 'comprimé', 'J01MA02', 'Anti-infectieux', '{cs,hopital}', 45, 100),
('SN-019', 'Cotrimoxazole', '960 mg', 'comprimé', 'comprimé', 'J01EE01', 'Anti-infectieux', '{poste,cs,hopital}', 20, 40),
('SN-020', 'Cotrimoxazole', '240 mg/5 ml', 'suspension', 'flacon', 'J01EE01', 'Anti-infectieux', '{poste,cs,hopital}', 400, 700),
('SN-021', 'Gentamicine', '80 mg/2 ml', 'injectable', 'ampoule', 'J01GB03', 'Anti-infectieux', '{cs,hopital}', 120, 250),
('SN-022', 'Métronidazole', '250 mg', 'comprimé', 'comprimé', 'J01XD01', 'Anti-infectieux', '{poste,cs,hopital}', 10, 20),
('SN-023', 'Métronidazole', '500 mg/100 ml', 'perfusion', 'flacon', 'J01XD01', 'Anti-infectieux', '{hopital}', 500, 900),
('SN-024', 'Doxycycline', '100 mg', 'comprimé', 'comprimé', 'J01AA02', 'Anti-infectieux', '{cs,hopital}', 25, 50),
('SN-025', 'Azithromycine', '500 mg', 'comprimé', 'comprimé', 'J01FA10', 'Anti-infectieux', '{cs,hopital}', 150, 300),
('SN-026', 'Érythromycine', '500 mg', 'comprimé', 'comprimé', 'J01FA01', 'Anti-infectieux', '{cs,hopital}', 60, 120),
('SN-027', 'Nitrofurantoïne', '100 mg', 'comprimé', 'comprimé', 'J01XE01', 'Anti-infectieux', '{cs,hopital}', 30, 60),
('SN-028', 'Vancomycine', '500 mg', 'injectable', 'flacon', 'J01XA01', 'Anti-infectieux', '{hopital}', 2500, 4500),
('SN-029', 'Fluconazole', '150 mg', 'gélule', 'gélule', 'J02AC01', 'Antifongiques', '{cs,hopital}', 150, 300),
('SN-030', 'Nystatine', '100 000 UI/ml', 'suspension', 'flacon', 'A07AA02', 'Antifongiques', '{poste,cs,hopital}', 700, 1200),
('SN-031', 'Artéméther + luméfantrine', '20/120 mg (24 cp)', 'comprimé', 'plaquette', 'P01BF01', 'Antipaludiques', '{poste,cs,hopital}', 600, 1000),
('SN-032', 'Artéméther + luméfantrine', '20/120 mg (6 cp)', 'comprimé dispersible', 'plaquette', 'P01BF01', 'Antipaludiques', '{poste,cs,hopital}', 250, 450),
('SN-033', 'Artésunate', '60 mg', 'injectable', 'flacon', 'P01BE03', 'Antipaludiques', '{cs,hopital}', 1300, 2500),
('SN-034', 'Artésunate', '100 mg', 'suppositoire', 'suppositoire', 'P01BE03', 'Antipaludiques', '{poste,cs,hopital}', 600, 1100),
('SN-035', 'Quinine', '400 mg/4 ml', 'injectable', 'ampoule', 'P01BC01', 'Antipaludiques', '{cs,hopital}', 250, 500),
('SN-036', 'Sulfadoxine + pyriméthamine', '500/25 mg', 'comprimé', 'comprimé', 'P01BD51', 'Antipaludiques', '{poste,cs,hopital}', 25, 50),
('SN-037', 'Amodiaquine + sulfadoxine-pyriméthamine', 'CPS enfant', 'comprimé dispersible', 'plaquette', 'P01BF', 'Antipaludiques', '{poste,cs}', 300, 500),
('SN-038', 'Albendazole', '400 mg', 'comprimé', 'comprimé', 'P02CA03', 'Antiparasitaires', '{poste,cs,hopital}', 50, 100),
('SN-039', 'Mébendazole', '100 mg', 'comprimé', 'comprimé', 'P02CA01', 'Antiparasitaires', '{poste,cs,hopital}', 15, 30),
('SN-040', 'Praziquantel', '600 mg', 'comprimé', 'comprimé', 'P02BA01', 'Antiparasitaires', '{poste,cs,hopital}', 80, 150),
('SN-041', 'Sels de réhydratation orale', '20,5 g', 'sachet', 'sachet', 'A07CA', 'Gastro-entérologie', '{poste,cs,hopital}', 60, 100),
('SN-042', 'Zinc', '20 mg', 'comprimé dispersible', 'comprimé', 'A12CB01', 'Gastro-entérologie', '{poste,cs,hopital}', 15, 30),
('SN-043', 'Oméprazole', '20 mg', 'gélule', 'gélule', 'A02BC01', 'Gastro-entérologie', '{cs,hopital}', 25, 50),
('SN-044', 'Métoclopramide', '10 mg/2 ml', 'injectable', 'ampoule', 'A03FA01', 'Gastro-entérologie', '{cs,hopital}', 80, 150),
('SN-045', 'Butylscopolamine', '20 mg/ml', 'injectable', 'ampoule', 'A03BB01', 'Gastro-entérologie', '{cs,hopital}', 120, 250),
('SN-046', 'Amlodipine', '5 mg', 'comprimé', 'comprimé', 'C08CA01', 'Cardiologie', '{cs,hopital}', 10, 25),
('SN-047', 'Captopril', '25 mg', 'comprimé', 'comprimé', 'C09AA01', 'Cardiologie', '{cs,hopital}', 15, 30),
('SN-048', 'Énalapril', '10 mg', 'comprimé', 'comprimé', 'C09AA02', 'Cardiologie', '{cs,hopital}', 15, 30),
('SN-049', 'Hydrochlorothiazide', '25 mg', 'comprimé', 'comprimé', 'C03AA03', 'Cardiologie', '{cs,hopital}', 8, 20),
('SN-050', 'Furosémide', '40 mg', 'comprimé', 'comprimé', 'C03CA01', 'Cardiologie', '{cs,hopital}', 10, 20),
('SN-051', 'Furosémide', '20 mg/2 ml', 'injectable', 'ampoule', 'C03CA01', 'Cardiologie', '{cs,hopital}', 80, 150),
('SN-052', 'Méthyldopa', '250 mg', 'comprimé', 'comprimé', 'C02AB01', 'Cardiologie', '{cs,hopital}', 30, 60),
('SN-053', 'Nicardipine', '10 mg/10 ml', 'injectable', 'ampoule', 'C08CA04', 'Cardiologie', '{hopital}', 1200, 2200),
('SN-054', 'Aténolol', '50 mg', 'comprimé', 'comprimé', 'C07AB03', 'Cardiologie', '{cs,hopital}', 10, 25),
('SN-055', 'Acide acétylsalicylique', '100 mg', 'comprimé', 'comprimé', 'B01AC06', 'Cardiologie', '{cs,hopital}', 5, 15),
('SN-056', 'Héparine', '5 000 UI/ml', 'injectable', 'flacon', 'B01AB01', 'Hématologie', '{hopital}', 1500, 2800),
('SN-057', 'Énoxaparine', '4 000 UI/0,4 ml', 'injectable', 'seringue', 'B01AB05', 'Hématologie', '{hopital}', 1800, 3200),
('SN-058', 'Fer + acide folique', '200/0,4 mg', 'comprimé', 'comprimé', 'B03AD', 'Hématologie', '{poste,cs,hopital}', 5, 10),
('SN-059', 'Acide folique', '5 mg', 'comprimé', 'comprimé', 'B03BB01', 'Hématologie', '{poste,cs,hopital}', 5, 10),
('SN-060', 'Hydroxyurée', '500 mg', 'gélule', 'gélule', 'L01XX05', 'Hématologie', '{hopital}', 150, 300),
('SN-061', 'Metformine', '500 mg', 'comprimé', 'comprimé', 'A10BA02', 'Diabétologie', '{cs,hopital}', 10, 20),
('SN-062', 'Glibenclamide', '5 mg', 'comprimé', 'comprimé', 'A10BB01', 'Diabétologie', '{cs,hopital}', 8, 15),
('SN-063', 'Gliclazide', '80 mg', 'comprimé', 'comprimé', 'A10BB09', 'Diabétologie', '{cs,hopital}', 20, 40),
('SN-064', 'Insuline rapide', '100 UI/ml 10 ml', 'injectable', 'flacon', 'A10AB01', 'Diabétologie', '{cs,hopital}', 3500, 6000),
('SN-065', 'Insuline NPH', '100 UI/ml 10 ml', 'injectable', 'flacon', 'A10AC01', 'Diabétologie', '{cs,hopital}', 3500, 6000),
('SN-066', 'Salbutamol', '100 µg/dose', 'aérosol', 'flacon', 'R03AC02', 'Pneumologie', '{cs,hopital}', 1500, 2500),
('SN-067', 'Béclométasone', '250 µg/dose', 'aérosol', 'flacon', 'R03BA01', 'Pneumologie', '{hopital}', 2500, 4000),
('SN-068', 'Prednisolone', '5 mg', 'comprimé', 'comprimé', 'H02AB06', 'Corticoïdes', '{cs,hopital}', 10, 20),
('SN-069', 'Hydrocortisone', '100 mg', 'injectable', 'flacon', 'H02AB09', 'Corticoïdes', '{cs,hopital}', 600, 1100),
('SN-070', 'Dexaméthasone', '4 mg/ml', 'injectable', 'ampoule', 'H02AB02', 'Corticoïdes', '{cs,hopital}', 120, 250),
('SN-071', 'Adrénaline', '1 mg/ml', 'injectable', 'ampoule', 'C01CA24', 'Urgences', '{cs,hopital}', 300, 600),
('SN-072', 'Atropine', '0,5 mg/ml', 'injectable', 'ampoule', 'A03BA01', 'Urgences', '{hopital}', 120, 250),
('SN-073', 'Diazépam', '10 mg/2 ml', 'injectable', 'ampoule', 'N05BA01', 'Neurologie', '{cs,hopital}', 120, 250),
('SN-074', 'Phénobarbital', '100 mg', 'comprimé', 'comprimé', 'N03AA02', 'Neurologie', '{cs,hopital}', 10, 20),
('SN-075', 'Carbamazépine', '200 mg', 'comprimé', 'comprimé', 'N03AF01', 'Neurologie', '{cs,hopital}', 30, 60),
('SN-076', 'Valproate de sodium', '500 mg', 'comprimé', 'comprimé', 'N03AG01', 'Neurologie', '{hopital}', 60, 120),
('SN-077', 'Halopéridol', '5 mg/ml', 'injectable', 'ampoule', 'N05AD01', 'Psychiatrie', '{hopital}', 200, 400),
('SN-078', 'Amitriptyline', '25 mg', 'comprimé', 'comprimé', 'N06AA09', 'Psychiatrie', '{hopital}', 15, 30),
('SN-079', 'Ocytocine', '10 UI/ml', 'injectable', 'ampoule', 'H01BB02', 'Santé de la reproduction', '{poste,cs,hopital}', 200, 400),
('SN-080', 'Misoprostol', '200 µg', 'comprimé', 'comprimé', 'G02AD06', 'Santé de la reproduction', '{poste,cs,hopital}', 150, 300),
('SN-081', 'Sulfate de magnésium', '50 % 10 ml', 'injectable', 'ampoule', 'A12CC02', 'Santé de la reproduction', '{cs,hopital}', 250, 500),
('SN-082', 'Acide tranexamique', '500 mg/5 ml', 'injectable', 'ampoule', 'B02AA02', 'Santé de la reproduction', '{cs,hopital}', 400, 800),
('SN-083', 'Lévonorgestrel', '1,5 mg', 'comprimé', 'comprimé', 'G03AD01', 'Planification familiale', '{poste,cs,hopital}', 300, 500),
('SN-084', 'Lévonorgestrel + éthinylestradiol', '0,15/0,03 mg (28 cp)', 'comprimé', 'plaquette', 'G03AA07', 'Planification familiale', '{poste,cs,hopital}', 100, 200),
('SN-085', 'Médroxyprogestérone', '150 mg/ml', 'injectable', 'flacon', 'G03AC06', 'Planification familiale', '{poste,cs,hopital}', 200, 300),
('SN-086', 'Implant étonogestrel', '68 mg', 'implant', 'unité', 'G03AC08', 'Planification familiale', '{cs,hopital}', 1500, 2500),
('SN-087', 'Dispositif intra-utérin au cuivre', 'TCu 380A', 'dispositif', 'unité', 'G02BA02', 'Planification familiale', '{cs,hopital}', 500, 1000),
('SN-088', 'Préservatif masculin', null, 'dispositif', 'unité', null, 'Planification familiale', '{poste,cs,hopital}', 10, 25),
('SN-089', 'Ringer lactate', '500 ml', 'perfusion', 'flacon', 'B05BB01', 'Solutés', '{poste,cs,hopital}', 450, 800),
('SN-090', 'Sérum salé isotonique', '0,9 % 500 ml', 'perfusion', 'flacon', 'B05BB01', 'Solutés', '{poste,cs,hopital}', 400, 700),
('SN-091', 'Sérum glucosé', '5 % 500 ml', 'perfusion', 'flacon', 'B05BA03', 'Solutés', '{poste,cs,hopital}', 400, 700),
('SN-092', 'Sérum glucosé hypertonique', '10 % 500 ml', 'perfusion', 'flacon', 'B05BA03', 'Solutés', '{cs,hopital}', 500, 900),
('SN-093', 'Chlorure de potassium', '10 % 10 ml', 'injectable', 'ampoule', 'B05XA01', 'Solutés', '{hopital}', 150, 300),
('SN-094', 'Lidocaïne', '2 % 20 ml', 'injectable', 'flacon', 'N01BB02', 'Anesthésie', '{cs,hopital}', 400, 700),
('SN-095', 'Kétamine', '50 mg/ml 10 ml', 'injectable', 'flacon', 'N01AX03', 'Anesthésie', '{hopital}', 1500, 2800),
('SN-096', 'Propofol', '10 mg/ml 20 ml', 'injectable', 'ampoule', 'N01AX10', 'Anesthésie', '{hopital}', 1800, 3200),
('SN-097', 'Bupivacaïne hyperbare', '0,5 % 4 ml', 'injectable', 'ampoule', 'N01BB01', 'Anesthésie', '{hopital}', 900, 1600),
('SN-098', 'Vitamine A', '200 000 UI', 'capsule', 'capsule', 'A11CA01', 'Nutrition', '{poste,cs,hopital}', 20, 40),
('SN-099', 'Aliment thérapeutique prêt à l''emploi', '92 g', 'sachet', 'sachet', null, 'Nutrition', '{poste,cs,hopital}', 250, 400),
('SN-100', 'Rifampicine + isoniazide + pyrazinamide + éthambutol', '150/75/400/275 mg', 'comprimé', 'comprimé', 'J04AM06', 'Tuberculose', '{cs,hopital}', 0, 0),
('SN-101', 'Rifampicine + isoniazide', '150/75 mg', 'comprimé', 'comprimé', 'J04AM02', 'Tuberculose', '{cs,hopital}', 0, 0),
('SN-102', 'Ténofovir + lamivudine + dolutégravir', '300/300/50 mg', 'comprimé', 'comprimé', 'J05AR27', 'VIH', '{cs,hopital}', 0, 0),
('SN-103', 'Cotrimoxazole prophylaxie', '480 mg', 'comprimé', 'comprimé', 'J01EE01', 'VIH', '{cs,hopital}', 0, 0),
('SN-104', 'Test de diagnostic rapide paludisme', null, 'test', 'unité', null, 'Diagnostic', '{poste,cs,hopital}', 0, 0),
('SN-105', 'Povidone iodée', '10 % 125 ml', 'solution', 'flacon', 'D08AG02', 'Antiseptiques', '{poste,cs,hopital}', 600, 1000),
('SN-106', 'Chlorhexidine', '7,1 % (cordon)', 'gel', 'tube', 'D08AC02', 'Antiseptiques', '{poste,cs,hopital}', 300, 500),
('SN-107', 'Tétracycline pommade ophtalmique', '1 %', 'pommade', 'tube', 'S01AA09', 'Ophtalmologie', '{poste,cs,hopital}', 150, 300),
('SN-108', 'Vaccin antitétanique', null, 'injectable', 'dose', 'J07AM01', 'Vaccins', '{poste,cs,hopital}', 0, 0),
('SN-109', 'Immunoglobuline anti-D', '300 µg', 'injectable', 'seringue', 'J06BB01', 'Santé de la reproduction', '{hopital}', 25000, 35000),
('SN-110', 'Gluconate de calcium', '10 % 10 ml', 'injectable', 'ampoule', 'A12AA03', 'Urgences', '{hopital}', 200, 400)
on conflict (code) do nothing;
insert into national_catalog_versions(label, official, items, imported_by)
select 'Version de démonstration 2026-1 (prix indicatifs)', false, (select count(*) from national_drugs), null
where not exists (select 1 from national_catalog_versions);

-- ---------------------------------------------------------------- lien avec le catalogue de l'établissement
alter table drugs add column if not exists national_code text references national_drugs(code) on update cascade on delete set null;
create index if not exists drugs_national_code on drugs(clinic_id, national_code);

-- correspondance automatique : même DCI et même forme (et dosage s'il est renseigné des deux côtés)
create or replace function national_match(p_dci text, p_form text, p_strength text) returns text
language sql stable security definer set search_path = public as $$
  select n.code from national_drugs n
  where n.active and lower(n.dci) = lower(trim(p_dci))
    and (lower(n.form) = lower(trim(p_form)) or (p_form in ('comprimé','comprimé dispersible') and n.form in ('comprimé','comprimé dispersible')))
  order by (coalesce(lower(replace(n.strength, ' ', '')), '') = coalesce(lower(replace(p_strength, ' ', '')), '')) desc, n.code
  limit 1;
$$;
revoke execute on function national_match(text, text, text) from public, anon;
grant execute on function national_match(text, text, text) to authenticated;

-- relie en une fois tous les médicaments non reliés qui ont une correspondance certaine (DCI, forme et dosage identiques)
create or replace function link_national_catalog() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à l''administrateur et à la pharmacie'; end if;
  with m as (
    select d.id, nd.code from drugs d join national_drugs nd on nd.active and lower(nd.dci) = lower(d.dci) and lower(nd.form) = lower(d.form)
      and lower(replace(coalesce(nd.strength, ''), ' ', '')) = lower(replace(coalesce(d.strength, ''), ' ', ''))
    where d.clinic_id = current_clinic_id() and d.national_code is null
  )
  update drugs d set national_code = m.code from m where d.id = m.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function link_national_catalog() from public, anon;
grant execute on function link_national_catalog() to authenticated;

-- ajoute un médicament du catalogue national au catalogue de l'établissement (au prix public)
create or replace function add_national_drug(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare n national_drugs; v uuid;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à l''administrateur et à la pharmacie'; end if;
  select * into n from national_drugs where code = p_code and active;
  if n.code is null then raise exception 'Médicament inconnu du catalogue national'; end if;
  select id into v from drugs where clinic_id = current_clinic_id() and national_code = p_code;
  if v is not null then return v; end if;
  insert into drugs(clinic_id, dci, form, strength, unit, atc, price, essential, national_code, active)
  values (current_clinic_id(), n.dci, n.form, n.strength, n.unit, n.atc, n.public_price, true, n.code, true) returning id into v;
  return v;
end $$;
revoke execute on function add_national_drug(text) from public, anon;
grant execute on function add_national_drug(text) to authenticated;

-- aligne le prix de vente sur le prix public national (tous, ou une liste)
create or replace function align_national_prices(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à l''administrateur et à la pharmacie'; end if;
  update drugs d set price = nd.public_price from national_drugs nd
  where d.clinic_id = current_clinic_id() and d.national_code = nd.code and nd.public_price > 0 and d.price <> nd.public_price
    and (p_ids is null or d.id = any(p_ids));
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function align_national_prices(uuid[]) from public, anon;
grant execute on function align_national_prices(uuid[]) to authenticated;

-- tout médicament ajouté (catalogue initial d'un nouvel établissement, saisie manuelle, import) est relié automatiquement
-- au catalogue national quand DCI, forme et dosage correspondent exactement
create or replace function drugs_national_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.national_code is null then
    select nd.code into new.national_code from national_drugs nd
    where nd.active and lower(nd.dci) = lower(new.dci) and lower(nd.form) = lower(new.form)
      and lower(replace(coalesce(nd.strength, ''), ' ', '')) = lower(replace(coalesce(new.strength, ''), ' ', ''))
    order by nd.code limit 1;
  end if;
  return new;
end $$;
drop trigger if exists drugs_national_link_trg on drugs;
create trigger drugs_national_link_trg before insert on drugs for each row execute function drugs_national_link();
revoke execute on function drugs_national_link() from public, anon, authenticated;

update drugs d set national_code = (select nd.code from national_drugs nd where nd.active and lower(nd.dci) = lower(d.dci) and lower(nd.form) = lower(d.form)
    and lower(replace(coalesce(nd.strength, ''), ' ', '')) = lower(replace(coalesce(d.strength, ''), ' ', '')) order by nd.code limit 1)
where d.national_code is null;

-- comparaison du catalogue de l'établissement avec le référentiel national
create or replace function national_catalog_summary() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not has_role('admin', 'pharmacie', 'direction') then null else jsonb_build_object(
    'version', (select jsonb_build_object('label', label, 'official', official, 'items', items, 'imported_at', imported_at) from national_catalog_versions order by imported_at desc limit 1),
    'national', (select count(*) from national_drugs where active),
    'etablissement', (select count(*) from drugs where clinic_id = current_clinic_id() and active),
    'relies', (select count(*) from drugs where clinic_id = current_clinic_id() and active and national_code is not null),
    'hors_liste', (select count(*) from drugs where clinic_id = current_clinic_id() and active and national_code is null),
    'ecarts', (select count(*) from drugs d join national_drugs n on n.code = d.national_code where d.clinic_id = current_clinic_id() and d.active and n.public_price > 0 and d.price <> n.public_price),
    'au_dessus', (select count(*) from drugs d join national_drugs n on n.code = d.national_code where d.clinic_id = current_clinic_id() and d.active and n.public_price > 0 and d.price > n.public_price)
  ) end;
$$;
revoke execute on function national_catalog_summary() from public, anon;
grant execute on function national_catalog_summary() to authenticated;
