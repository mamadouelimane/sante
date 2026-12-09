begin;

insert into clinics(id, name) values
  ('00994203-0000-4000-8000-000000000001', 'Recette identité A'),
  ('00994203-0000-4000-8000-000000000002', 'Recette identité B');
insert into auth.users(id, email) values
  ('00994203-0000-4000-8000-000000000011', 'identite-a@example.invalid'),
  ('00994203-0000-4000-8000-000000000012', 'identite-b@example.invalid');
insert into profiles(id, clinic_id, full_name, role) values
  ('00994203-0000-4000-8000-000000000011', '00994203-0000-4000-8000-000000000001', 'Accueil A', 'accueil'),
  ('00994203-0000-4000-8000-000000000012', '00994203-0000-4000-8000-000000000002', 'Accueil B', 'accueil');
insert into patients (id, clinic_id, first_name, last_name, nin) values
  ('00994203-0000-4000-8000-000000000021', '00994203-0000-4000-8000-000000000001', 'X', 'INCONNU', null),
  ('00994203-0000-4000-8000-000000000022', '00994203-0000-4000-8000-000000000001', 'Dossier', 'Existant', '1234567890123');
insert into er_visits(id, clinic_id, patient_id, triage, complaint) values
  ('00994203-0000-4000-8000-000000000031', '00994203-0000-4000-8000-000000000001',
   '00994203-0000-4000-8000-000000000021', 3, 'Recette');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00994203-0000-4000-8000-000000000012', true);
do $$
begin
  if exists (select from er_identity_checks) then raise exception 'Fuite interétablissement'; end if;
  begin
    perform verify_er_identity('00994203-0000-4000-8000-000000000031','Patient','Fictif',null,null,'Recette');
    raise exception 'Modification interétablissement acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Identité provisoire introuvable ou déjà vérifiée' then raise; end if;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00994203-0000-4000-8000-000000000011', true);
do $$
begin
  begin
    perform verify_er_identity('00994203-0000-4000-8000-000000000031','Patient','Fictif',null,'1234567890123','Recette');
    raise exception 'Un doublon a été accepté' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Un dossier similaire existe. Utilisez le circuit de vérification des doublons.' then raise; end if;
  end;
end $$;
select verify_er_identity('00994203-0000-4000-8000-000000000031','Patient','Fictif',null,null,'Recette');

reset role;
do $$
begin
  if not exists (
    select from er_visits e join patients p on p.id = e.patient_id
    join er_identity_checks i on i.patient_id = p.id
    where e.id = '00994203-0000-4000-8000-000000000031'
      and p.id = '00994203-0000-4000-8000-000000000021'
      and p.last_name = 'Fictif' and i.verified_at is not null
      and i.verified_by = '00994203-0000-4000-8000-000000000011'
  ) then raise exception 'Identité, passage ou auteur incorrect'; end if;
end $$;
rollback;
