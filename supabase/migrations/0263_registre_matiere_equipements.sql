create table public.equipment_material_register (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id),
  equipment_id uuid not null references public.equipment(id),
  kind text not null check (kind in ('entree','mutation','reforme','inventaire')),
  previous jsonb,
  details jsonb not null,
  recorded_by uuid references public.profiles(id),
  recorded_at timestamptz not null default now()
);
create index equipment_material_register_lookup on public.equipment_material_register(clinic_id,equipment_id,id desc);
alter table public.equipment_material_register enable row level security;
revoke all on public.equipment_material_register from anon,authenticated;
grant select on public.equipment_material_register to authenticated;
create policy material_register_read on public.equipment_material_register for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','direction','technique','comptable')
);

create function public.trace_equipment_material() returns trigger
language plpgsql security definer set search_path = public as $$
declare event text; prior jsonb;
begin
  if tg_op = 'INSERT' then
    event := 'entree';
  else
    if new.status = 'reforme' and old.status <> 'reforme' then event := 'reforme';
    elsif row(new.location,new.ward_id,new.department_id) is distinct from row(old.location,old.ward_id,old.department_id) then event := 'mutation';
    else return null;
    end if;
    prior := jsonb_build_object('location',old.location,'ward',old.ward_id,'department',old.department_id);
  end if;
  insert into equipment_material_register(clinic_id,equipment_id,kind,previous,details,recorded_by)
  values(new.clinic_id,new.id,event,prior,jsonb_build_object('location',new.location,'ward',new.ward_id,
    'department',new.department_id,'reason',new.retired_reason),auth.uid());
  return null;
end $$;
create trigger trace_equipment_material after insert or update on public.equipment
for each row execute function public.trace_equipment_material();

create function public.record_equipment_count(p_equipment uuid,p_found boolean,p_location text,p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); e equipment%rowtype;
begin
  if c is null or not has_role('admin','technique','comptable') then raise exception 'Accès inventaire requis'; end if;
  if p_found is null or (p_found and nullif(trim(p_location),'') is null)
    or (not p_found and length(trim(coalesce(p_note,''))) < 3) then raise exception 'Renseignez le lieu constaté ou le motif de l’absence'; end if;
  if length(coalesce(p_location,'')) > 200 or length(coalesce(p_note,'')) > 1000 then raise exception 'Observation trop longue'; end if;
  select * into e from equipment where clinic_id = c and id = p_equipment for share;
  if not found then raise exception 'Équipement introuvable'; end if;
  insert into equipment_material_register(clinic_id,equipment_id,kind,previous,details,recorded_by)
  values(c,e.id,'inventaire',jsonb_build_object('location',e.location),
    jsonb_build_object('found',p_found,'location',nullif(trim(p_location),''),'reason',p_note),auth.uid());
end $$;
revoke all on function public.record_equipment_count(uuid,boolean,text,text) from public,anon;
grant execute on function public.record_equipment_count(uuid,boolean,text,text) to authenticated;
