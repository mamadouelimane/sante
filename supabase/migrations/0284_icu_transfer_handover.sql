create table public.icu_transfer_handovers (
  transfer_id uuid primary key references public.ward_transfers(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  monitoring text not null check (length(trim(monitoring)) between 3 and 1000),
  pending_actions text not null check (length(trim(pending_actions)) between 3 and 1000),
  written_by uuid references public.profiles(id) on delete set null,
  written_at timestamptz not null default now()
);
alter table public.icu_transfer_handovers enable row level security;
revoke all on public.icu_transfer_handovers from public,anon,authenticated;
grant select on public.icu_transfer_handovers to authenticated;
create policy icu_transfer_handover_read on public.icu_transfer_handovers for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier') and exists (
    select 1 from ward_transfers t
    where t.id = transfer_id and t.clinic_id = icu_transfer_handovers.clinic_id
      and (staff_scope_wards() is null or t.from_ward_id = any(staff_scope_wards())
        or t.to_ward_id = any(staff_scope_wards()))
  )
);
create trigger icu_transfer_handover_audit after insert on public.icu_transfer_handovers
for each row execute function public.trg_audit();

create function public.request_icu_transfer(p_admission uuid,p_destination uuid,p_reason text,
  p_monitoring text,p_pending text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  a admissions;
  t uuid;
  scope uuid[] := staff_scope_wards();
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then
    raise exception 'Accès soins requis';
  end if;
  select * into a from admissions where id = p_admission and clinic_id = c and status = 'en_cours' for update;
  if not found or (scope is not null and not coalesce(a.ward_id = any(scope),false)) then
    raise exception 'Séjour hors de votre périmètre';
  end if;
  if not exists (select 1 from wards where id = a.ward_id and clinic_id = c and kind = 'reanimation')
    or not exists (select 1 from wards where id = p_destination and clinic_id = c and active)
    or a.ward_id = p_destination then raise exception 'Unités de transfert invalides'; end if;
  insert into ward_transfers(clinic_id,admission_id,to_ward_id,reason)
  values(c,a.id,p_destination,trim(p_reason)) returning id into t;
  insert into icu_transfer_handovers(transfer_id,clinic_id,monitoring,pending_actions,written_by)
  values(t,c,trim(p_monitoring),trim(p_pending),auth.uid());
  return t;
end $$;
revoke all on function public.request_icu_transfer(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.request_icu_transfer(uuid,uuid,text,text,text) to authenticated;
