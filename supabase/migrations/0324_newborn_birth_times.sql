-- L'heure maternelle reste le repli pour les dossiers anciens ou sans heure individuelle.
alter table public.newborns add column born_at timestamptz;

create or replace function public.record_delivery_with_newborns(p_pregnancy uuid, p_delivery jsonb, p_newborns jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  c uuid := current_clinic_id();
  pregnancy_row pregnancies;
  mother patients;
  birth deliveries := jsonb_populate_record(null::deliveries, p_delivery);
  child newborns;
  item jsonb;
  admission uuid;
  delivery uuid;
  patient uuid;
  birth_rank integer := 0;
  total integer;
  baby_time timestamptz;
  previous_time timestamptz;
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'), false) then
    raise exception 'Accès maternité requis';
  end if;
  if jsonb_typeof(p_newborns) is distinct from 'array' then raise exception 'Liste des enfants requise'; end if;
  total := jsonb_array_length(p_newborns);
  if total not between 1 and 4 then raise exception 'Saisissez un à quatre enfants'; end if;

  select * into pregnancy_row from pregnancies where id = p_pregnancy and clinic_id = c for update;
  if not found or pregnancy_row.status <> 'en_cours' then raise exception 'Grossesse introuvable ou clôturée'; end if;
  select * into mother from patients where id = pregnancy_row.patient_id and clinic_id = c;
  if not found then raise exception 'Dossier maternel inaccessible'; end if;
  select id into admission from admissions where patient_id = mother.id and clinic_id = c and status = 'en_cours'
  order by admitted_at desc, id limit 1;

  insert into deliveries(clinic_id, pregnancy_id, admission_id, delivered_at, ga_weeks, mode, labour_onset,
    presentation, amtsl, blood_loss_ml, perineum, complications, attendant_id, notes)
  values(c, p_pregnancy, admission, birth.delivered_at, birth.ga_weeks, birth.mode, birth.labour_onset,
    birth.presentation, birth.amtsl, birth.blood_loss_ml, birth.perineum, birth.complications, auth.uid(), birth.notes)
  returning id into delivery;

  for item in select value from jsonb_array_elements(p_newborns) loop
    child := jsonb_populate_record(null::newborns, item);
    if child.alive is null then raise exception 'Renseignez l’état de chaque enfant'; end if;
    birth_rank := birth_rank + 1;
    baby_time := coalesce(child.born_at, birth.delivered_at);
    if baby_time < birth.delivered_at or (previous_time is not null and baby_time < previous_time) then
      raise exception 'L’heure de naissance doit respecter l’ordre des enfants et l’heure d’accouchement';
    end if;
    previous_time := baby_time;
    patient := null;
    if child.alive then
      insert into patients(clinic_id, created_by, file_number, first_name, last_name, sex, birth_date, address, phone, mother_id)
      values(c, auth.uid(), '', 'Bébé ' || case when total > 1 then birth_rank || ' ' else '' end ||
        'de ' || mother.first_name, mother.last_name, child.sex, (baby_time at time zone 'Africa/Dakar')::date,
        mother.address, mother.phone, mother.id)
      returning id into patient;
    end if;
    insert into newborns(clinic_id, delivery_id, patient_id, rank, sex, alive, born_at, weight_g, apgar1, apgar5,
      resuscitated, breastfed_1h, vitamin_k, bcg, polio0, hepb0)
    values(c, delivery, patient, birth_rank, child.sex, child.alive, child.born_at, child.weight_g, child.apgar1, child.apgar5,
      child.resuscitated, child.breastfed_1h, child.vitamin_k, child.bcg, child.polio0, child.hepb0);
  end loop;
  return delivery;
end $$;

create or replace function prepare_birth_declaration(p_newborn uuid, p_extra jsonb default '{}') returns uuid
language plpgsql security definer set search_path = public as $$
declare
  n record;
  v uuid;
  v_clinic uuid := current_clinic_id();
  first_name_confirmed text := nullif(trim(p_extra->>'enfant_prenom'), '');
  last_name_confirmed text := nullif(trim(p_extra->>'enfant_nom'), '');
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Accès refusé'; end if;
  select nb.id, nb.sex, nb.alive, nb.rank, coalesce(nb.born_at, d.delivered_at) as delivered_at, m.first_name mf, m.last_name ml, m.birth_date mb, m.nin mnin, m.address maddr, c.name cname, c.address caddr, c.region, c.district
    into n from newborns nb join deliveries d on d.id = nb.delivery_id join pregnancies pg on pg.id = d.pregnancy_id join patients m on m.id = pg.patient_id
    join clinics c on c.id = nb.clinic_id
   where nb.id = p_newborn and nb.clinic_id = v_clinic
     and (staff_scope_wards() is null or patient_in_scope(m.id)) for update of nb;
  if n.id is null then raise exception 'Nouveau-né introuvable'; end if;
  if not n.alive then raise exception 'Enfant mort-né : la déclaration suit une procédure particulière, à faire sur papier'; end if;
  select id into v from civil_declarations where kind = 'naissance' and newborn_id = p_newborn and clinic_id = v_clinic;
  if v is not null then return v; end if;
  if first_name_confirmed is null or last_name_confirmed is null then
    raise exception 'Renseignez le prénom et le nom confirmés de l’enfant.';
  end if;
  insert into civil_declarations(kind, newborn_id, data) values ('naissance', p_newborn, jsonb_strip_nulls(jsonb_build_object(
    'enfant_prenom', first_name_confirmed, 'enfant_nom', last_name_confirmed,
    'sexe', n.sex, 'rang', n.rank, 'ne_le', n.delivered_at, 'lieu', n.cname, 'adresse_lieu', n.caddr, 'region', n.region, 'district', n.district,
    'mere_prenom', n.mf, 'mere_nom', n.ml, 'mere_naissance', n.mb, 'mere_nin', n.mnin, 'mere_adresse', n.maddr,
    'pere_prenom', nullif(p_extra->>'pere_prenom', ''), 'pere_nom', nullif(p_extra->>'pere_nom', ''), 'pere_nin', nullif(p_extra->>'pere_nin', ''),
    'declarant', (select full_name from profiles where id = auth.uid()))))
  returning id into v;
  return v;
end $$;
