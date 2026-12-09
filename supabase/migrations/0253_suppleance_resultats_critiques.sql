alter table public.lab_critical_calls
  add column followup_delegate uuid references public.profiles(id),
  add column followup_due_at timestamptz,
  add column followup_assigned_by uuid references public.profiles(id);

create policy lab_critical_calls_delegate_read on public.lab_critical_calls for select to authenticated using (
  clinic_id = current_clinic_id() and followup_delegate = auth.uid() and has_role('medecin')
);

create function public.assign_lab_critical_followup(p_call uuid,p_delegate uuid,p_due timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); previous uuid;
begin
  if c is null or not has_role('admin','medecin') then raise exception 'Accès médical requis'; end if;
  if p_due is null or p_due <= now() then raise exception 'Choisissez une échéance à venir'; end if;
  if p_delegate is not null and not exists (
    select 1 from profiles p where p.id = p_delegate and p.clinic_id = c and p.active
      and (p.role = 'medecin' or 'medecin' = any(p.extra_roles))
  ) then raise exception 'Médecin actif introuvable dans cet établissement'; end if;
  select a.followup_delegate into previous
  from lab_critical_calls a join lab_orders o on o.id = a.order_id and o.clinic_id = a.clinic_id
    where a.id = p_call and a.clinic_id = c and a.retry_call_id is null and a.acknowledged_at is not null
      and o.status <> 'annulee' and (o.doctor_id = auth.uid() or has_role('admin')) for update of a;
  if not found or exists (select 1 from lab_critical_followups where call_id = p_call) then
    raise exception 'Suivi ouvert et acquitté requis';
  end if;
  update lab_critical_calls set followup_delegate = p_delegate, followup_due_at = p_due,
    followup_assigned_by = auth.uid() where id = p_call;
  if p_delegate is not null and p_delegate is distinct from previous then
    insert into notifications(clinic_id,user_id,level,title,body,link)
    values(c,p_delegate,'warn','Suivi de résultat attribué','Un résultat critique vous est confié.',
      '/labo/alertes-critiques?vue=acquittees');
  end if;
end $$;
revoke all on function public.assign_lab_critical_followup(uuid,uuid,timestamptz) from public,anon;
grant execute on function public.assign_lab_critical_followup(uuid,uuid,timestamptz) to authenticated;

create or replace function public.resolve_lab_critical_followup(p_call uuid,p_resolution text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); target uuid;
begin
  if c is null or not has_role('admin','medecin') then raise exception 'Accès médical requis'; end if;
  select a.id into target from lab_critical_calls a
  join lab_orders o on o.id = a.order_id and o.clinic_id = a.clinic_id
  where a.id = p_call and a.clinic_id = c and a.acknowledged_at is not null
    and a.retry_call_id is null and o.status <> 'annulee'
    and (o.doctor_id = auth.uid() or a.followup_delegate = auth.uid() or has_role('admin'))
  for update of a;
  if target is null then raise exception 'Alerte active et prise de connaissance requises'; end if;
  insert into lab_critical_followups(call_id,clinic_id,resolved_by,resolution)
  values(target,c,auth.uid(),trim(p_resolution))
  on conflict (call_id) do nothing;
end $$;

create function public.copy_lab_followup_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.retry_call_id is not null and new.retry_call_id is distinct from old.retry_call_id then
    update lab_critical_calls set followup_delegate = old.followup_delegate,
      followup_due_at = old.followup_due_at, followup_assigned_by = old.followup_assigned_by
    where id = new.retry_call_id and clinic_id = old.clinic_id and order_id = old.order_id;
  end if;
  return null;
end $$;
create trigger copy_lab_followup_assignment after update of retry_call_id on public.lab_critical_calls
for each row execute function public.copy_lab_followup_assignment();

create trigger lab_critical_assignment_audit after update of followup_delegate, followup_due_at
on public.lab_critical_calls for each row execute function public.trg_audit();
