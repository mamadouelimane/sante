-- Lot 57 : éditions imprimables. Nouveaux documents médicaux vérifiables par code :
-- certificat de constatation de lésions (avec ITT), attestation d'hospitalisation, attestation de présence.
alter table medical_documents drop constraint if exists medical_documents_kind_check;
alter table medical_documents add constraint medical_documents_kind_check check (kind in ('certificat_medical', 'arret_travail', 'certificat_aptitude',
  'certificat_grossesse', 'certificat_vaccination', 'courrier', 'compte_rendu', 'certificat_lesions', 'attestation_hospitalisation', 'attestation_presence'));

create or replace function medical_documents_dates() returns trigger
language plpgsql as $$
begin
  if new.kind in ('certificat_lesions', 'attestation_hospitalisation') and (new.start_date is null or new.end_date is null) then
    raise exception '% : indiquez les dates de début et de fin', case when new.kind = 'certificat_lesions' then 'Incapacité totale de travail (ITT)' else 'Séjour' end;
  end if;
  return new;
end $$;
drop trigger if exists medical_documents_dates on medical_documents;
create trigger medical_documents_dates before insert on medical_documents for each row execute function medical_documents_dates();
