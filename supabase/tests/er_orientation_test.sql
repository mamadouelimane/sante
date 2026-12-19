begin;

do $$
declare
  clinic uuid := gen_random_uuid();
  patient uuid := gen_random_uuid();
  visit uuid := gen_random_uuid();
begin
  insert into clinics(id, name) values (clinic, 'Recette orientations');
  insert into patients(id, clinic_id, first_name, last_name) values (patient, clinic, 'Patient', 'Fictif');
  insert into er_visits(id, clinic_id, patient_id, triage, complaint) values (visit, clinic, patient, 4, 'Recette');

  begin
    insert into er_visits(clinic_id, patient_id, triage, complaint) values (clinic, patient, 4, 'Doublon');
    raise exception 'Un deuxième passage ouvert a été accepté';
  exception when raise_exception then
    if sqlerrm <> 'Ce patient a déjà un passage ouvert aux urgences' then raise; end if;
  end;

  update er_visits set status = 'en_soins' where id = visit;
  update er_visits set status = 'sorti', orientation = 'transfert', transfer_destination = 'Centre de recette' where id = visit;
  if not exists (select 1 from er_visits where id = visit and seen_at is not null and transfer_destination = 'Centre de recette') then
    raise exception 'Évaluation ou destination du transfert manquante';
  end if;
  insert into er_visits(clinic_id, patient_id, triage, complaint) values (clinic, patient, 4, 'Retour en recette');
end $$;

rollback;
