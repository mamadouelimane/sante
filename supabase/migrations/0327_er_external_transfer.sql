alter table external_transfers
  alter column admission_id drop not null,
  add column er_visit_id uuid references er_visits(id),
  add column received_by text,
  add column received_at timestamptz,
  add constraint external_transfer_origin check (num_nonnulls(admission_id, er_visit_id) = 1);
alter table external_transfers drop constraint external_transfers_status_check;
alter table external_transfers add constraint external_transfers_status_check
  check (status in ('recherche','accepte','refuse','parti','annule','recu') and (status <> 'recu' or er_visit_id is not null));
create unique index external_transfer_er_active on external_transfers(er_visit_id)
  where status in ('recherche','accepte','parti','recu');

create function guard_er_transfer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.er_visit_id is null then return new; end if;
  if tg_op = 'INSERT' then
    perform 1 from er_visits where id = new.er_visit_id and clinic_id = new.clinic_id
      and patient_id = new.patient_id and seen_at is not null and status <> 'sorti' and admission_id is null for update;
    if not found or new.status <> 'recherche' then raise exception 'Le passage doit être ouvert et évalué.'; end if;
  else
    if (new.er_visit_id,new.clinic_id,new.patient_id,new.facility_name) is distinct from
       (old.er_visit_id,old.clinic_id,old.patient_id,old.facility_name) then
      raise exception 'Le passage et la destination du transfert sont fixes.';
    end if;
    if not ((old.status = 'recherche' and new.status in ('accepte','refuse','annule'))
         or (old.status = 'accepte' and new.status in ('parti','annule'))
         or (old.status = 'parti' and new.status = 'recu')) then
      raise exception 'Cette étape du transfert a déjà été traitée ou est indisponible.';
    end if;
    if new.status in ('parti','recu') then
      new.contacted_name := old.contacted_name;
      new.contacted_at := old.contacted_at;
    end if;
    if new.status = 'recu' then
      if coalesce(char_length(btrim(new.received_by)),0) not between 3 and 200 then
        raise exception 'Indiquez le nom de la personne qui a confirmé la réception.';
      end if;
      new.received_at := now();
      new.departure_at := old.departure_at;
      new.transport := old.transport;
      new.doc_letter := old.doc_letter;
      new.doc_summary := old.doc_summary;
    end if;
  end if;
  if new.status <> 'recu' then
    new.received_by := null;
    new.received_at := null;
  end if;
  return new;
end $$;
create function close_er_on_external_departure() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update er_visits set status = 'sorti', orientation = 'transfert', transfer_destination = new.facility_name
    where id = new.er_visit_id and status <> 'sorti' and admission_id is null;
  if not found then raise exception 'Le passage est déjà clôturé ou lié à un séjour.'; end if;
  return new;
end $$;
revoke all on function close_er_on_external_departure() from public, anon, authenticated;
create trigger external_departure_close after update of status on external_transfers
  for each row when (new.er_visit_id is not null and new.status = 'parti' and old.status <> 'parti')
  execute function close_er_on_external_departure();

create function guard_er_pending_external_transfer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if ((new.status = 'sorti' and old.status <> 'sorti') or new.admission_id is distinct from old.admission_id)
    and exists (select 1 from external_transfers where er_visit_id = old.id and status in ('recherche','accepte')) then
    raise exception 'Annulez ou terminez le transfert externe en cours.';
  end if;
  return new;
end $$;
revoke all on function guard_er_pending_external_transfer() from public, anon, authenticated;
create trigger er_pending_external_transfer before update of status, admission_id on er_visits
  for each row execute function guard_er_pending_external_transfer();
revoke all on function guard_er_transfer() from public, anon, authenticated;
create trigger er_external_transfer_guard before insert or update on external_transfers
  for each row execute function guard_er_transfer();
create or replace function external_transfers_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'TRE-' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'transfert_ext')::text, 4, '0');
    if new.er_visit_id is null and not exists (select 1 from admissions where id = new.admission_id and status = 'en_cours') then raise exception 'Le patient n''est plus hospitalisé.'; end if;
  else
    new.number := old.number;
    if old.status in ('parti', 'annule', 'refuse') and new.status <> old.status and not (new.er_visit_id is not null and old.status = 'parti' and new.status = 'recu') then raise exception 'Ce transfert est clos.'; end if;
    if new.status = 'refuse' and coalesce(trim(new.refusal_reason), '') = '' then raise exception 'Indiquez le motif du refus.'; end if;
    if new.status = 'accepte' and coalesce(trim(new.contacted_name), '') = '' then raise exception 'Indiquez le médecin qui a accepté le patient.'; end if;
    if new.status = 'parti' then
      if old.status <> 'accepte' then raise exception 'Le départ suppose l''accord de l''établissement d''accueil.'; end if;
      if new.transport is null then raise exception 'Indiquez le mode de transport.'; end if;
      if not (new.doc_letter and new.doc_summary) then raise exception 'La lettre de transfert et le résumé médical doivent accompagner le patient.'; end if;
      new.departure_at := coalesce(new.departure_at, now());
    end if;
    if new.status = 'accepte' and old.status <> 'accepte' then new.contacted_at := coalesce(new.contacted_at, now()); end if;
  end if;
  return new;
end $$;
