create table public.bed_cleaning_checks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  bed_id uuid not null references public.beds(id) on delete cascade,
  cleaning_started_at timestamptz not null,
  checked_at timestamptz not null default now(),
  checked_by uuid references public.profiles(id) on delete set null,
  note text not null check (length(trim(note)) between 3 and 300)
);
create index bed_cleaning_checks_bed_idx on public.bed_cleaning_checks(bed_id, checked_at desc);
alter table public.bed_cleaning_checks enable row level security;
revoke all on public.bed_cleaning_checks from public,anon,authenticated;
grant select on public.bed_cleaning_checks to authenticated;
create policy bed_cleaning_checks_read on public.bed_cleaning_checks for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','direction')
  and exists (select 1 from beds b where b.id = bed_id and b.clinic_id = bed_cleaning_checks.clinic_id
    and (staff_scope_wards() is null or b.ward_id = any(staff_scope_wards())))
);

create function public.change_bed_availability(p_bed uuid,p_status text,p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  target beds;
  scope uuid[] := staff_scope_wards();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier','accueil'),false) then
    raise exception 'Accès à la gestion des lits requis';
  end if;
  select * into target from beds where id = p_bed and clinic_id = c for update;
  if not found or (scope is not null and not coalesce(target.ward_id = any(scope),false)) then
    raise exception 'Lit introuvable dans votre périmètre';
  end if;
  if p_status is null or p_status not in ('libre','nettoyage','bloque')
    or target.status = 'occupe' or exists (select 1 from admissions a where a.clinic_id = c
      and a.bed_id = target.id and a.status = 'en_cours')
    or exists(select 1 from ward_transfers t where t.clinic_id = c and t.bed_id = target.id and t.status = 'acceptee') then
    raise exception 'Le lit est occupé ou réservé, ou le changement est indisponible';
  end if;
  if target.status = 'nettoyage' and p_status <> 'nettoyage' then
    if p_status <> 'libre' or length(trim(coalesce(p_note,''))) not between 3 and 300 then
      raise exception 'Consignez le contrôle du nettoyage avant de libérer le lit';
    end if;
    insert into bed_cleaning_checks(clinic_id,bed_id,cleaning_started_at,checked_by,note)
    values(c,target.id,target.status_since,auth.uid(),trim(p_note));
  end if;
  update beds set status = p_status where id = target.id and clinic_id = c;
end $$;
revoke all on function public.change_bed_availability(uuid,text,text) from public,anon;
grant execute on function public.change_bed_availability(uuid,text,text) to authenticated;

create function public.guard_direct_bed_availability()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and old.status is distinct from new.status then
    raise exception 'Utilisez le circuit de gestion des lits pour modifier la disponibilité';
  end if;
  return new;
end $$;
create trigger guard_direct_bed_availability before update of status on public.beds
for each row execute function public.guard_direct_bed_availability();
