create table public.mortuary_register (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  stay_id uuid not null references public.mortuary_stays(id),
  kind text not null check (kind in ('prelevement','effet','transfert','requisition','levee','rapport')),
  reference text not null check (length(trim(reference)) between 3 and 180),
  details text not null check (length(trim(details)) between 3 and 12000),
  recorded_by uuid not null references public.profiles(id),
  recorded_at timestamptz not null default now(),
  unique(stay_id,kind,reference)
);
create table public.mortuary_register_receipts (
  record_id uuid primary key references public.mortuary_register(id),
  clinic_id uuid not null references public.clinics(id),
  received_by uuid not null references public.profiles(id),
  received_at timestamptz not null default now()
);
alter table public.mortuary_register enable row level security;
alter table public.mortuary_register_receipts enable row level security;
revoke all on public.mortuary_register, public.mortuary_register_receipts from anon, authenticated;
grant select on public.mortuary_register, public.mortuary_register_receipts to authenticated;
create policy mortuary_register_read on public.mortuary_register for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin')
);
create policy mortuary_register_receipts_read on public.mortuary_register_receipts for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin')
);

create function public.record_mortuary_register(p_stay uuid,p_kind text,p_ref text,p_details text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); result uuid;
begin
  if c is null or not has_role('admin','medecin') or p_kind = 'rapport' then raise exception 'Accès réservé'; end if;
  perform id from mortuary_stays where id = p_stay and clinic_id = c and released_at is null for update;
  if not found then raise exception 'Séjour actif introuvable'; end if;
  if p_kind in ('prelevement','requisition') and not exists (
    select 1 from mortuary_autopsies where stay_id = p_stay and clinic_id = c
  ) then raise exception 'Ouvrez le dossier d’autopsie'; end if;
  insert into mortuary_register(clinic_id,stay_id,kind,reference,details,recorded_by)
  values(c,p_stay,p_kind,trim(p_ref),trim(p_details),auth.uid()) returning id into result;
  return result;
end $$;

create function public.verify_mortuary_register(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); item mortuary_register%rowtype;
begin
  if c is null or not has_role('admin','medecin') then raise exception 'Accès réservé'; end if;
  select * into item from mortuary_register where id = p_id and clinic_id = c;
  if not found or item.kind = 'rapport' then raise exception 'Entrée à confirmer introuvable'; end if;
  if item.recorded_by = auth.uid() then raise exception 'Confirmation par un second agent requise'; end if;
  perform id from mortuary_stays where id = item.stay_id and clinic_id = c for update;
  insert into mortuary_register_receipts(record_id,clinic_id,received_by)
  values(p_id,c,auth.uid()) on conflict (record_id) do nothing;
end $$;

create function public.archive_mortuary_report(p_actor uuid,p_stay uuid,p_ref text,p_content text)
returns void language plpgsql security invoker set search_path = public as $$
declare c uuid;
begin
  select s.clinic_id into c from mortuary_stays s join profiles p on p.clinic_id = s.clinic_id
  where s.id = p_stay and p.id = p_actor and p.active
    and (p.role in ('admin','medecin') or p.extra_roles && array['admin','medecin']::staff_role[]) for update of s;
  if c is null then raise exception 'Séjour ou signataire introuvable'; end if;
  if not exists (select 1 from mortuary_autopsies where stay_id = p_stay and clinic_id = c) then
    raise exception 'Dossier d’autopsie introuvable';
  end if;
  insert into mortuary_register(clinic_id,stay_id,kind,reference,details,recorded_by)
  values(c,p_stay,'rapport',trim(p_ref),trim(p_content),p_actor);
end $$;
grant select, insert on public.mortuary_register to service_role;
revoke all on function public.archive_mortuary_report(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.archive_mortuary_report(uuid,uuid,text,text) to service_role;
revoke all on function public.record_mortuary_register(uuid,text,text,text), public.verify_mortuary_register(uuid) from public,anon;
grant execute on function public.record_mortuary_register(uuid,text,text,text), public.verify_mortuary_register(uuid) to authenticated;

create or replace function public.mortuary_release_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.released_at is not null and (tg_op = 'INSERT' or old.released_at is null) then
    if exists (select 1 from death_certificates d where d.id = new.death_id and d.medicolegal_obstacle)
      and not exists (
        select 1 from mortuary_register r join mortuary_register_receipts v on v.record_id = r.id
        where r.stay_id = new.id and r.clinic_id = new.clinic_id and r.kind = 'levee'
      ) then raise exception 'Une levée d’obstacle enregistrée et vérifiée est requise'; end if;
    new.released_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger mortuary_release_check_trg on public.mortuary_stays;
create trigger mortuary_release_check_trg before insert or update on public.mortuary_stays
for each row execute function public.mortuary_release_check();
