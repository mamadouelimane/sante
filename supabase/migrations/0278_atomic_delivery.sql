create function public.record_delivery_with_newborns(p_pregnancy uuid, p_delivery jsonb, p_newborns jsonb)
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
    patient := null;
    if child.alive then
      insert into patients(clinic_id, created_by, file_number, first_name, last_name, sex, birth_date, address, phone, mother_id)
      values(c, auth.uid(), '', 'Bébé ' || case when total > 1 then birth_rank || ' ' else '' end ||
        'de ' || mother.first_name, mother.last_name, child.sex, (birth.delivered_at at time zone 'UTC')::date,
        mother.address, mother.phone, mother.id)
      returning id into patient;
    end if;
    insert into newborns(clinic_id, delivery_id, patient_id, rank, sex, alive, weight_g, apgar1, apgar5,
      resuscitated, breastfed_1h, vitamin_k, bcg, polio0, hepb0)
    values(c, delivery, patient, birth_rank, child.sex, child.alive, child.weight_g, child.apgar1, child.apgar5,
      child.resuscitated, child.breastfed_1h, child.vitamin_k, child.bcg, child.polio0, child.hepb0);
  end loop;
  return delivery;
end $$;

revoke all on function public.record_delivery_with_newborns(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.record_delivery_with_newborns(uuid,jsonb,jsonb) to authenticated;
