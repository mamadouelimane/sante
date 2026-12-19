-- Les vaccinations déjà documentées à la naissance alimentent le carnet du même enfant.
create function public.copy_birth_vaccinations() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not new.alive or new.patient_id is null then return null; end if;

  insert into vaccinations(clinic_id, patient_id, vaccine, dose, given_on, given_by_name, notes)
  select new.clinic_id, new.patient_id, v.vaccine, v.dose,
    (coalesce(new.born_at, d.delivered_at) at time zone 'Africa/Dakar')::date,
    'Dossier de naissance', 'Administration enregistrée dans le dossier de naissance'
  from deliveries d
  join patients p on p.id = new.patient_id and p.clinic_id = new.clinic_id
  cross join (values ('BCG', 1, new.bcg), ('HEPB', 0, new.hepb0), ('VPO', 0, new.polio0)) v(vaccine, dose, given)
  where d.id = new.delivery_id and d.clinic_id = new.clinic_id and v.given
  on conflict (patient_id, vaccine, dose) do nothing;
  return null;
end $$;

revoke all on function public.copy_birth_vaccinations() from public, anon, authenticated;
create trigger newborn_copy_birth_vaccinations after insert on public.newborns
for each row execute function public.copy_birth_vaccinations();
