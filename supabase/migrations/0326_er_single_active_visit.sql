alter table public.er_visits add column transfer_destination text
  check (char_length(btrim(transfer_destination)) between 3 and 200);

-- Le verrou de dossier sérialise les arrivées enregistrées sur plusieurs postes.
create function public.guard_er_single_active_visit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sorti' then return new; end if;
  if tg_op = 'UPDATE' and old.status <> 'sorti'
    and old.patient_id = new.patient_id and old.clinic_id = new.clinic_id then return new; end if;
  perform id from patients where id = new.patient_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Dossier patient introuvable dans cet établissement'; end if;
  if exists (
    select 1 from er_visits where patient_id = new.patient_id and clinic_id = new.clinic_id
      and status <> 'sorti' and id <> new.id
  ) then raise exception 'Ce patient a déjà un passage ouvert aux urgences'; end if;
  return new;
end $$;
revoke all on function public.guard_er_single_active_visit() from public, anon, authenticated;
create trigger er_single_active_visit before insert or update of patient_id, clinic_id, status on public.er_visits
for each row execute function public.guard_er_single_active_visit();
