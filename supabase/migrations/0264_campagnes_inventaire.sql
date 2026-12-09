create table public.asset_inventory_campaigns (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  label text not null check (length(trim(label)) between 3 and 180),
  department_id uuid references public.departments(id),
  opened_at timestamptz not null default now(),
  opened_by uuid not null references public.profiles(id),
  submitted_at timestamptz,
  submitted_by uuid references public.profiles(id),
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  check (approved_by is null or approved_by <> submitted_by)
);
create table public.asset_inventory_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  campaign_id uuid not null references public.asset_inventory_campaigns(id),
  asset_id uuid not null references public.fixed_assets(id),
  asset_number text,
  label text not null,
  inventory_number text,
  expected_location text,
  gross_value bigint not null,
  result text check (result in ('present','deplace','absent','non_applicable')),
  observed_location text,
  note text,
  counted_by uuid references public.profiles(id),
  counted_at timestamptz,
  unique(campaign_id,asset_id)
);
create index asset_inventory_campaign_clinic on public.asset_inventory_campaigns(clinic_id,opened_at desc);
alter table public.asset_inventory_campaigns enable row level security;
alter table public.asset_inventory_lines enable row level security;
revoke all on public.asset_inventory_campaigns,public.asset_inventory_lines from anon,authenticated;
grant select on public.asset_inventory_campaigns,public.asset_inventory_lines to authenticated;
create policy campaigns_read on public.asset_inventory_campaigns for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','comptable','direction')
);
create policy inventory_lines_read on public.asset_inventory_lines for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','comptable','direction')
);

create function public.open_asset_inventory(p_label text,p_department uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); campaign uuid;
begin
  if c is null or not has_role('admin','comptable') then raise exception 'Accès inventaire requis'; end if;
  if p_department is not null and not exists(select 1 from departments where id = p_department and clinic_id = c)
    then raise exception 'Service introuvable'; end if;
  insert into asset_inventory_campaigns(clinic_id,label,department_id,opened_by)
  values(c,trim(p_label),p_department,auth.uid()) returning id into campaign;
  insert into asset_inventory_lines(clinic_id,campaign_id,asset_id,asset_number,label,inventory_number,expected_location,gross_value)
  select c,campaign,a.id,a.number,a.label,e.inventory_number,e.location,a.cost
  from fixed_assets a left join equipment e on e.id = a.equipment_id and e.clinic_id = c
  where a.clinic_id = c and a.status = 'en_service' and (p_department is null or a.department_id = p_department);
  if not found then raise exception 'Aucune immobilisation en service dans ce périmètre'; end if;
  return campaign;
end $$;

create function public.update_asset_inventory(p_campaign uuid,p_line uuid,p_result text,p_location text,p_note text,p_step text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v asset_inventory_campaigns%rowtype;
begin
  if c is null or not has_role('admin','comptable') then raise exception 'Accès inventaire requis'; end if;
  select * into v from asset_inventory_campaigns where id = p_campaign and clinic_id = c for update;
  if not found or v.approved_at is not null then raise exception 'Campagne introuvable ou visée'; end if;
  if p_step = 'compter' and v.submitted_at is null then
    if p_result is null or p_result not in ('present','deplace','absent','non_applicable')
      or (p_result in ('present','deplace') and nullif(trim(p_location),'') is null)
      or (p_result <> 'present' and length(trim(coalesce(p_note,''))) < 3)
      or length(coalesce(p_location,'')) > 200 or length(coalesce(p_note,'')) > 1000 then
      raise exception 'Renseignez un constat valide, le lieu et la justification selon le résultat';
    end if;
    update asset_inventory_lines set result = p_result, observed_location = nullif(trim(p_location),''),
      note = nullif(trim(p_note),''), counted_by = auth.uid(), counted_at = now()
    where id = p_line and campaign_id = v.id and clinic_id = c;
    if not found then raise exception 'Ligne introuvable'; end if;
  elsif p_step = 'soumettre' and v.submitted_at is null then
    if exists(select 1 from asset_inventory_lines where campaign_id = v.id and result is null)
      then raise exception 'Terminez tous les constats avant soumission'; end if;
    update asset_inventory_campaigns set submitted_at = now(), submitted_by = auth.uid() where id = v.id;
  elsif p_step = 'viser' and v.submitted_at is not null and v.submitted_by <> auth.uid() then
    update asset_inventory_campaigns set approved_at = now(), approved_by = auth.uid() where id = v.id;
  else
    raise exception 'Transition indisponible ou second agent requis';
  end if;
end $$;

revoke all on function public.open_asset_inventory(text,uuid), public.update_asset_inventory(uuid,uuid,text,text,text,text) from public,anon;
grant execute on function public.open_asset_inventory(text,uuid), public.update_asset_inventory(uuid,uuid,text,text,text,text) to authenticated;
create trigger inventory_campaign_audit after insert or update on public.asset_inventory_campaigns
for each row execute function public.trg_audit();
create trigger inventory_line_audit after update on public.asset_inventory_lines
for each row execute function public.trg_audit();
