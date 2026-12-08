create table public.patient_message_handoffs (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.message_threads(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  transferred_by uuid references public.profiles(id) on delete set null,
  previous_assignee uuid references public.profiles(id) on delete set null,
  recipient_id uuid references public.profiles(id) on delete set null,
  recipient_name text not null,
  reason text not null check (length(reason) between 5 and 250),
  transferred_at timestamptz not null default now()
);
create index patient_message_handoffs_thread_idx on public.patient_message_handoffs(thread_id, id desc);
alter table public.patient_message_handoffs enable row level security;
revoke all on public.patient_message_handoffs from public, anon, authenticated;
grant select on public.patient_message_handoffs to authenticated;
create policy patient_message_handoffs_read on public.patient_message_handoffs for select to authenticated using (
  clinic_id = public.current_clinic_id()
  and exists (select 1 from public.message_threads t where t.id = thread_id and t.clinic_id = patient_message_handoffs.clinic_id)
);

create function public.transfer_patient_message(p_thread uuid, p_previous uuid, p_recipient uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  tenant uuid := public.current_clinic_id();
  employee uuid := auth.uid();
  permissions staff_role[] := array['admin','medecin','infirmier','accueil']::staff_role[];
  conversation public.message_threads;
  recipient_name text;
begin
  if not public.has_role(variadic permissions) then raise exception 'Accès réservé à la messagerie'; end if;
  if coalesce(length(trim(p_reason)),0) not between 5 and 250 then raise exception 'Indiquez le motif du transfert'; end if;
  select * into conversation from public.message_threads
    where id = p_thread and clinic_id = tenant and status = 'ouvert' for update;
  if not found or (conversation.assigned_to is distinct from employee and not public.has_role('admin')) then
    raise exception 'Conversation indisponible ou affectée à un autre agent';
  end if;
  if conversation.assigned_to is distinct from p_previous then raise exception 'Le responsable a changé. Rechargez la conversation'; end if;
  if p_recipient is not distinct from conversation.assigned_to then raise exception 'Sélectionnez un autre responsable'; end if;

  select full_name into recipient_name from public.profiles p
    where p.id = p_recipient and p.clinic_id = tenant and p.active and (p.role = any(permissions) or p.extra_roles && permissions)
    for share;
  if not found then raise exception 'Agent indisponible ou non habilité'; end if;

  update public.message_threads set assigned_to = p_recipient, staff_unread = true where id = p_thread;
  insert into public.patient_message_handoffs(thread_id,clinic_id,transferred_by,previous_assignee,recipient_id,recipient_name,reason)
    values(p_thread,tenant,employee,conversation.assigned_to,p_recipient,recipient_name,trim(p_reason));
  insert into public.notifications(clinic_id,user_id,level,title,body,link)
    values(tenant,p_recipient,'info','Conversation patient transférée','Une conversation vous a été affectée.','/messagerie/' || p_thread);
end;
$$;
revoke all on function public.transfer_patient_message(uuid,uuid,uuid,text) from public, anon;
grant execute on function public.transfer_patient_message(uuid,uuid,uuid,text) to authenticated;
