create table public.maintenance_part_compatibility (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  part_id uuid not null references public.spare_parts(id),
  brand text not null check (length(trim(brand)) between 1 and 120),
  model text not null check (length(trim(model)) between 1 and 120),
  evidence text not null check (length(trim(evidence)) between 3 and 500),
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  recorded_at timestamptz not null default now()
);
create unique index maintenance_part_compatibility_model on public.maintenance_part_compatibility
  (part_id, lower(trim(brand)), lower(trim(model)));
alter table public.maintenance_part_compatibility enable row level security;
revoke all on public.maintenance_part_compatibility from anon, authenticated;
grant select, insert on public.maintenance_part_compatibility to authenticated;
create policy part_compatibility_read on public.maintenance_part_compatibility for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','technique','direction')
);
create policy part_compatibility_add on public.maintenance_part_compatibility for insert to authenticated with check (
  clinic_id = current_clinic_id() and has_role('admin','technique') and recorded_by = auth.uid()
  and exists (select 1 from spare_parts p where p.id = part_id and p.clinic_id = current_clinic_id())
);

create function public.check_work_order_part_compatibility() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from maintenance_part_compatibility r where r.part_id = new.part_id and r.clinic_id = new.clinic_id)
    and not exists (
      select 1 from work_orders w join equipment e on e.id = w.equipment_id and e.clinic_id = w.clinic_id
      join maintenance_part_compatibility r on r.part_id = new.part_id and r.clinic_id = w.clinic_id
        and lower(trim(r.brand)) = lower(trim(e.brand)) and lower(trim(r.model)) = lower(trim(e.model))
      where w.id = new.work_order_id and w.clinic_id = new.clinic_id
    ) then raise exception 'La marque et le modèle de cet appareil doivent figurer dans les compatibilités documentées de la pièce'; end if;
  return new;
end $$;
create trigger work_order_part_compatibility before insert on public.work_order_parts
for each row execute function public.check_work_order_part_compatibility();
