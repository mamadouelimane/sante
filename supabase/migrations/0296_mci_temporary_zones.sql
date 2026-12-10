create table public.mci_temporary_zones (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  event_id uuid not null references public.mci_events(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 100),
  capacity integer not null check (capacity between 0 and 5000),
  occupied integer not null check (occupied >= 0),
  reinforcements integer not null check (reinforcements between 0 and 5000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  unique(event_id,name)
);
alter table public.mci_temporary_zones enable row level security;
revoke all on public.mci_temporary_zones from public,anon,authenticated;
grant select on public.mci_temporary_zones to authenticated;
create policy mci_temporary_zones_read on public.mci_temporary_zones for select to authenticated using (
  clinic_id=current_clinic_id() and has_role('admin','direction','medecin','infirmier','accueil')
);
create trigger mci_temporary_zones_audit after insert or update on public.mci_temporary_zones
for each row execute function public.trg_audit();

create function public.save_mci_temporary_zone(p_event uuid,p_zone uuid,p_name text,p_capacity integer,
  p_occupied integer,p_reinforcements integer,p_version timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not coalesce(has_role('admin','direction','medecin','infirmier'),false) then
    raise exception 'Accès coordination du plan blanc requis';
  end if;
  perform 1 from mci_events where id=p_event and clinic_id=c and ended_at is null for update;
  if not found then raise exception 'Plan blanc inactif'; end if;
  if p_zone is null then
    insert into mci_temporary_zones(event_id,clinic_id,name,capacity,occupied,reinforcements,updated_by)
    values(p_event,c,trim(p_name),p_capacity,p_occupied,p_reinforcements,auth.uid());
  else
    update mci_temporary_zones set capacity=p_capacity,occupied=p_occupied,reinforcements=p_reinforcements,
      updated_at=now(),updated_by=auth.uid() where event_id=p_event and clinic_id=c and id=p_zone and updated_at=p_version;
    if not found then raise exception 'La zone a changé. Actualisez le tableau.'; end if;
  end if;
end $$;
revoke all on function public.save_mci_temporary_zone(uuid,uuid,text,integer,integer,integer,timestamptz) from public,anon;
grant execute on function public.save_mci_temporary_zone(uuid,uuid,text,integer,integer,integer,timestamptz) to authenticated;
