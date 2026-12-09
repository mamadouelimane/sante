create table public.rehab_devices (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  plan_id uuid not null references public.rehab_plans(id) on delete cascade,
  label text not null check (length(trim(label)) between 2 and 120),
  status text not null default 'prescrit' check (status in (
    'prescrit','essaye','prete','delivre','forme','retourne','maintenance'
  )),
  asset_reference text check (length(asset_reference) <= 100),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  note text not null check (length(trim(note)) between 3 and 500)
);
create index rehab_devices_plan_idx on public.rehab_devices(plan_id, updated_at desc);
alter table public.rehab_devices enable row level security;
revoke all on public.rehab_devices from public,anon,authenticated;
grant select on public.rehab_devices to authenticated;
create policy rehab_devices_read on public.rehab_devices for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists (select 1 from rehab_plans r join patients p on p.id = r.patient_id
    where r.id = plan_id and r.clinic_id = rehab_devices.clinic_id and p.clinic_id = r.clinic_id)
);
create trigger rehab_devices_audit after insert or update on public.rehab_devices
for each row execute function public.trg_audit();

create function public.track_rehab_device(p_plan uuid,p_device uuid,p_step text,p_label text,p_reference text,p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  p uuid;
  device rehab_devices;
  reference text := nullif(trim(p_reference),'');
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then
    raise exception 'Accès rééducation requis';
  end if;
  select patient_id into p from rehab_plans where id = p_plan and clinic_id = c;
  if not found or (staff_scope_wards() is not null and not coalesce(patient_in_scope(p),false)) then
    raise exception 'Plan de rééducation hors de votre périmètre';
  end if;
  if p_device is null then
    if p_step is distinct from 'prescrit' or not has_role('admin','medecin') then
      raise exception 'Prescription réservée au médecin ou à un administrateur habilité';
    end if;
    insert into rehab_devices(clinic_id,plan_id,label,note,updated_by)
    values(c,p_plan,trim(p_label),trim(p_note),auth.uid());
    return;
  end if;
  select * into device from rehab_devices where id = p_device and plan_id = p_plan and clinic_id = c for update;
  if not found then raise exception 'Aide technique introuvable'; end if;
  if not coalesce(case device.status
    when 'prescrit' then p_step = 'essaye'
    when 'essaye' then p_step in ('prete','delivre')
    when 'prete' then p_step in ('forme','retourne','maintenance')
    when 'delivre' then p_step in ('forme','retourne','maintenance')
    when 'forme' then p_step in ('retourne','maintenance')
    when 'maintenance' then p_step = 'retourne'
    else false end,false) then
    raise exception 'Cette étape ne correspond plus à l’état du dossier';
  end if;
  if p_step in ('prete','delivre') and reference is null then raise exception 'Référence du matériel requise'; end if;
  update rehab_devices set status = p_step, asset_reference = coalesce(reference,device.asset_reference),
    note = trim(p_note), updated_by = auth.uid(), updated_at = now()
  where id = device.id;
end $$;
revoke all on function public.track_rehab_device(uuid,uuid,text,text,text,text) from public,anon;
grant execute on function public.track_rehab_device(uuid,uuid,text,text,text,text) to authenticated;
