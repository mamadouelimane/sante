begin;
insert into clinics(id, name) values ('00994206-0000-4000-8000-000000000001', 'Recette préadmission');
insert into auth.users(id, email) values ('00994206-0000-4000-8000-000000000002', 'preadmission@example.invalid');
insert into profiles(id, clinic_id, role, full_name) values
  ('00994206-0000-4000-8000-000000000002','00994206-0000-4000-8000-000000000001','accueil','Accueil fictif');
insert into patients(id, clinic_id, first_name, last_name) values
  ('00994206-0000-4000-8000-000000000003','00994206-0000-4000-8000-000000000001','Patient','Fictif'),
  ('00994206-0000-4000-8000-000000000004','00994206-0000-4000-8000-000000000001','Autre','Patient');
insert into pre_admissions(id, clinic_id, patient_id, planned_on, reason) values
  ('00994206-0000-4000-8000-000000000005','00994206-0000-4000-8000-000000000001',
   '00994206-0000-4000-8000-000000000003',current_date + 1,'Recette');
set local role service_role;
do $$
declare
  venue uuid := '00994206-0000-4000-8000-000000000005';
  clinic uuid := '00994206-0000-4000-8000-000000000001';
begin
  begin
    perform submit_preadmission_portal(venue,'00994206-0000-4000-8000-000000000004',clinic,true,true);
    raise exception 'Une déclaration pour un autre patient a été acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Venue indisponible' then raise; end if;
  end;
  begin
    perform deposit_preadmission_document(venue,'00994206-0000-4000-8000-000000000004',clinic,
      'identity','recette.pdf','application/pdf',repeat('0',64),convert_to('%PDF-recette','UTF8'));
    raise exception 'Dépôt pour un autre patient accepté' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Venue indisponible' then raise; end if;
  end;
  perform submit_preadmission_portal(venue,'00994206-0000-4000-8000-000000000003',clinic,true,false);
  perform deposit_preadmission_document(venue,'00994206-0000-4000-8000-000000000003',clinic,
    'identity','recette.pdf','application/pdf',repeat('0',64),convert_to('%PDF-recette','UTF8'));
  begin
    perform deposit_preadmission_document(venue,'00994206-0000-4000-8000-000000000003',clinic,
      'identity','recette.pdf','application/pdf',repeat('0',64),convert_to('%PDF-recette','UTF8'));
    raise exception 'Deux pièces du même type ont été acceptées' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Une pièce de ce type a déjà été déposée' then raise; end if;
  end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00994206-0000-4000-8000-000000000002',true);
do $$
declare
  venue uuid := '00994206-0000-4000-8000-000000000005';
  revision timestamptz;
begin
  select submitted_at into revision from preadmission_portal_responses where pre_admission_id = venue;
  if revision is null then raise exception 'Déclaration invisible au guichet'; end if;
  if not exists (
    select 1 from preadmission_portal_documents d join patient_attachments a on a.id = d.attachment_id
    where d.pre_admission_id = venue and d.kind = 'identity'
      and a.patient_id = '00994206-0000-4000-8000-000000000003' and a.file_name = 'recette.pdf'
  ) then raise exception 'Justificatif inaccessible au guichet ou dossier incorrect'; end if;
  begin
    perform review_preadmission_portal(venue,revision - interval '1 second');
    raise exception 'Une version obsolète a été acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Déclaration modifiée ou déjà examinée. Actualisez le dossier.' then raise; end if;
  end;
  perform review_preadmission_portal(venue,revision);
  if not exists (select 1 from preadmission_portal_responses where pre_admission_id = venue
    and identity_document_ready and not coverage_document_ready and reviewed_by = auth.uid() and reviewed_at is not null)
    or (select status from pre_admissions where id = venue) is distinct from 'prevue' then
    raise exception 'Examen ou statut de la venue incorrect';
  end if;
end $$;
rollback;
