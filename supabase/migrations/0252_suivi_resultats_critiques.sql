create table public.lab_critical_followups (
  call_id uuid primary key references public.lab_critical_calls(id),
  clinic_id uuid not null references public.clinics(id),
  resolved_by uuid not null references public.profiles(id),
  resolved_at timestamptz not null default now(),
  resolution text not null check (length(trim(resolution)) between 3 and 1000)
);
alter table public.lab_critical_followups enable row level security;
revoke all on public.lab_critical_followups from anon, authenticated;
grant select on public.lab_critical_followups to authenticated;
create policy lab_critical_followups_read on public.lab_critical_followups for select to authenticated using (
  clinic_id = current_clinic_id() and exists (
    select 1 from public.lab_critical_calls c where c.id = call_id
  )
);

create function public.resolve_lab_critical_followup(p_call uuid, p_resolution text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); target uuid;
begin
  if c is null or not has_role('admin','medecin') then raise exception 'Accès médical requis'; end if;
  select a.id into target from lab_critical_calls a
  join lab_orders o on o.id = a.order_id and o.clinic_id = a.clinic_id
  where a.id = p_call and a.clinic_id = c and a.acknowledged_at is not null
    and a.retry_call_id is null and o.status <> 'annulee'
    and (o.doctor_id = auth.uid() or has_role('admin'))
  for update of a;
  if target is null then raise exception 'Alerte active et prise de connaissance requises'; end if;
  insert into lab_critical_followups(call_id,clinic_id,resolved_by,resolution)
  values(target,c,auth.uid(),trim(p_resolution))
  on conflict (call_id) do nothing;
end $$;
revoke all on function public.resolve_lab_critical_followup(uuid,text) from public,anon;
grant execute on function public.resolve_lab_critical_followup(uuid,text) to authenticated;
create function public.guard_resolved_lab_critical_retry() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.retry_call_id is not null and new.retry_call_id is distinct from old.retry_call_id
    and exists (select 1 from lab_critical_followups f where f.call_id = old.id) then
    raise exception 'Le suivi de cette alerte est déjà clôturé';
  end if;
  return new;
end $$;
create trigger guard_resolved_lab_critical_retry before update of retry_call_id on public.lab_critical_calls
for each row execute function public.guard_resolved_lab_critical_retry();
