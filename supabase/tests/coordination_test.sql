-- Scénario de recette transactionnel pour une base CI après toutes les migrations.
begin;

insert into public.clinics (id, name) values
  ('00994201-0000-4000-8000-000000000001', 'Recette coordination A'),
  ('00994201-0000-4000-8000-000000000002', 'Recette coordination B');
insert into public.departments (id, clinic_id, name, code) values
  ('00994201-0000-4000-8000-000000000011', '00994201-0000-4000-8000-000000000001', 'Laboratoire recette', 'LAB'),
  ('00994201-0000-4000-8000-000000000012', '00994201-0000-4000-8000-000000000001', 'Imagerie recette', 'IMG');
insert into auth.users (id, email) values
  ('00994201-0000-4000-8000-000000000021', 'coordination-labo@example.invalid'),
  ('00994201-0000-4000-8000-000000000022', 'coordination-img@example.invalid'),
  ('00994201-0000-4000-8000-000000000023', 'coordination-autre@example.invalid');
insert into public.profiles (id, clinic_id, full_name, role, department_id) values
  ('00994201-0000-4000-8000-000000000021', '00994201-0000-4000-8000-000000000001', 'Agent laboratoire', 'labo', '00994201-0000-4000-8000-000000000011'),
  ('00994201-0000-4000-8000-000000000022', '00994201-0000-4000-8000-000000000001', 'Agent imagerie', 'imagerie', '00994201-0000-4000-8000-000000000012'),
  ('00994201-0000-4000-8000-000000000023', '00994201-0000-4000-8000-000000000002', 'Admin autre site', 'admin', null);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00994201-0000-4000-8000-000000000021', true);

do $$
declare
  dossier uuid;
  saved_revision integer;
  total_steps integer;
begin
  if (select count(*) from public.coordination_templates) <> 28
    or (select count(distinct service_code) from public.coordination_service_templates) <> 94 then
    raise exception 'Le catalogue des workflows est incomplet';
  end if;

  dossier := public.open_coordination_case(
    '00994201-0000-4000-8000-000000000011', 'W06', 'RECETTE-001',
    '00994201-0000-4000-8000-000000000021', current_date
  );
  perform public.advance_coordination_case(dossier, 0, 'bloquer', 'Contrôle en attente');
  begin
    perform public.advance_coordination_case(dossier, 0, 'reprendre', null);
    raise exception 'La révision obsolète a été acceptée' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Le dossier a changé. Rechargez avant de poursuivre' then raise; end if;
  end;
  perform public.advance_coordination_case(dossier, 1, 'reprendre', null);

  begin
    perform public.transfer_coordination_case(dossier, 2, '00994201-0000-4000-8000-000000000023');
    raise exception 'Le transfert interétablissements a été accepté' using errcode = '23514';
  exception when raise_exception then
    if sqlerrm <> 'Choisissez un agent actif d’un service associé au workflow' then raise; end if;
  end;
  perform public.transfer_coordination_case(dossier, 2, '00994201-0000-4000-8000-000000000022');

  perform set_config('request.jwt.claim.sub', '00994201-0000-4000-8000-000000000023', true);
  if exists (select 1 from public.coordination_cases where id = dossier)
    or exists (select 1 from public.coordination_events where case_id = dossier) then
    raise exception 'Le dossier de coordination est visible hors établissement';
  end if;

  perform set_config('request.jwt.claim.sub', '00994201-0000-4000-8000-000000000022', true);
  select revision, cardinality(steps) into strict saved_revision, total_steps
  from public.coordination_cases where id = dossier;

  for step in 1..total_steps loop
    perform public.advance_coordination_case(dossier, saved_revision + step - 1, 'valider', null);
  end loop;
  if not exists (select 1 from public.coordination_cases where id = dossier and state = 'termine')
    or (select count(*) from public.coordination_events where case_id = dossier) <> total_steps + 4 then
    raise exception 'Clôture ou historique incohérent';
  end if;
end;
$$;

rollback;
