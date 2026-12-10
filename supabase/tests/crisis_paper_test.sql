begin;
insert into clinics(id,name) values ('00994207-0000-4000-8000-000000000001','Recette crise');
insert into auth.users(id,email) values ('00994207-0000-4000-8000-000000000002','crise@example.invalid');
insert into profiles(id,clinic_id,role,full_name) values
  ('00994207-0000-4000-8000-000000000002','00994207-0000-4000-8000-000000000001','admin','Agent fictif');
insert into mci_events(id,clinic_id,code,title,declared_at) values
  ('00994207-0000-4000-8000-000000000003','00994207-0000-4000-8000-000000000001','RECETTE','Plan fictif',now()-interval '1 hour');
set local role authenticated;
select set_config('request.jwt.claim.sub','00994207-0000-4000-8000-000000000002',true);
do $$
declare
  event_id uuid := '00994207-0000-4000-8000-000000000003';
  happened_at timestamptz := now()-interval '30 minutes';
  offline_entry uuid := '00994207-0000-4000-8000-000000000004';
begin
  if recover_crisis_paper_entry(event_id,'ABCDEF123456-01',happened_at,'action','Zone ouverte') <> 'importe' then
    raise exception 'Première saisie non importée';
  end if;
  if recover_crisis_paper_entry(event_id,'ABCDEF123456-01',happened_at,'action','Zone ouverte') <> 'doublon' then
    raise exception 'Reprise identique non reconnue';
  end if;
  begin
    perform recover_crisis_paper_entry(event_id,'ABCDEF123456-01',happened_at,'action','Zone fermée');
    raise exception 'Contenu contradictoire importé' using errcode='23514';
  exception when raise_exception then
    if sqlerrm <> 'Cette référence est déjà utilisée pour une saisie différente' then raise; end if;
  end;
  begin
    perform recover_crisis_paper_entry(event_id,'ABCDEF123456-02',now()+interval '5 minutes','action','Zone ouverte');
    raise exception 'Horodatage futur importé' using errcode='23514';
  exception when raise_exception then
    if sqlerrm <> 'Horodatage hors de la période admise pour cette crise' then raise; end if;
  end;
  if sync_crisis_offline_entry(event_id,offline_entry,happened_at,'info','Renfort arrivé') <> 'importe' then
    raise exception 'Saisie hors connexion non importée';
  end if;
  if sync_crisis_offline_entry(event_id,offline_entry,happened_at,'info','Renfort arrivé') <> 'doublon' then
    raise exception 'Nouvel envoi hors connexion non reconnu';
  end if;
  begin
    perform sync_crisis_offline_entry(event_id,offline_entry,happened_at,'info','Texte différent');
    raise exception 'Identifiant hors connexion réutilisé' using errcode='23514';
  exception when raise_exception then
    if sqlerrm <> 'Identifiant déjà associé à une autre saisie' then raise; end if;
  end;
end $$;
rollback;
