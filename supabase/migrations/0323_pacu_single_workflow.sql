-- La réception en SSPI porte l’horodatage d’arrivée du patient. La fin de l'anesthésie
-- et la sortie de salle opératoire conservent leurs propres horodatages.
create or replace function public.receive_pacu_handover(p_surgery uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  procedure_row surgeries;
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'), false) then
    raise exception 'Accès à la salle de réveil requis';
  end if;
  if length(trim(coalesce(p_note, ''))) not between 3 and 1000 then
    raise exception 'Documentez la transmission reçue';
  end if;
  select * into procedure_row from surgeries where id = p_surgery and clinic_id = c for update;
  if not found or procedure_row.status = 'annulee' or procedure_row.out_room_at is null
    or procedure_row.pacu_out_at is not null then raise exception 'Intervention indisponible pour la transmission'; end if;
  if staff_scope_wards() is not null and not coalesce(patient_in_scope(procedure_row.patient_id), false) then
    raise exception 'Patient hors de votre périmètre';
  end if;
  insert into pacu_handovers(surgery_id, clinic_id, received_by, note)
  values(p_surgery, c, auth.uid(), trim(p_note))
  on conflict (surgery_id) do nothing;
  if not found then raise exception 'Transmission déjà confirmée'; end if;
  if procedure_row.pacu_in_at is null then
    update surgeries set pacu_in_at = greatest(now(), procedure_row.out_room_at)
    where id = p_surgery and clinic_id = c;
  end if;
  update anesthesia_records
    set pacu_in_at = coalesce(procedure_row.pacu_in_at, greatest(now(), procedure_row.out_room_at))
  where surgery_id = p_surgery and clinic_id = c and pacu_in_at is null;
end $$;

create function public.require_pacu_handover_for_discharge() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from pacu_handovers h join surgeries s on s.id = h.surgery_id and s.clinic_id = h.clinic_id
    where h.surgery_id = new.surgery_id and h.clinic_id = new.clinic_id and s.status <> 'annulee'
      and (staff_scope_wards() is null or patient_in_scope(s.patient_id))
  ) then raise exception 'Confirmez la transmission reçue en SSPI avant la sortie'; end if;
  return new;
end $$;
create trigger pacu_discharges_require_handover before insert on public.pacu_discharges
for each row execute function public.require_pacu_handover_for_discharge();

-- Les horodatages de réveil sont des projections de la transmission et du dossier de sortie.
create function public.guard_pacu_timestamps() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  procedure_id uuid;
begin
  if tg_table_name = 'surgeries' then procedure_id := new.id;
  else procedure_id := new.surgery_id;
  end if;
  if new.pacu_in_at is not null and (tg_op = 'INSERT' or new.pacu_in_at is distinct from old.pacu_in_at)
    and not exists (select 1 from pacu_handovers where surgery_id = procedure_id and clinic_id = new.clinic_id) then
    raise exception 'Confirmez l’arrivée et la transmission depuis la salle de réveil';
  end if;
  if new.pacu_out_at is not null and (tg_op = 'INSERT' or new.pacu_out_at is distinct from old.pacu_out_at)
    and not exists (select 1 from pacu_discharges where surgery_id = procedure_id and clinic_id = new.clinic_id) then
    raise exception 'Enregistrez la sortie depuis la salle de réveil après la surveillance';
  end if;
  return new;
end $$;
create trigger surgeries_guard_pacu before insert or update of pacu_in_at, pacu_out_at on public.surgeries
for each row execute function public.guard_pacu_timestamps();
create trigger anesthesia_guard_pacu before insert or update of pacu_in_at, pacu_out_at on public.anesthesia_records
for each row execute function public.guard_pacu_timestamps();
revoke all on function public.require_pacu_handover_for_discharge(), public.guard_pacu_timestamps() from public, anon, authenticated;
