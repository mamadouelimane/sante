alter table public.message_threads add column follow_up_due date;
create index message_threads_follow_up_due on public.message_threads(clinic_id, follow_up_due, id)
  where status = 'ouvert' and follow_up_due is not null;

create function public.set_patient_message_follow_up(p_thread uuid, p_due date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('admin','medecin','infirmier','accueil') then raise exception 'Accès réservé à la messagerie'; end if;
  update public.message_threads set follow_up_due = p_due
  where id = p_thread and clinic_id = public.current_clinic_id() and status = 'ouvert'
    and (assigned_to = auth.uid() or public.has_role('admin'));
  if not found then raise exception 'Conversation indisponible ou affectée à un autre agent'; end if;
end;
$$;
revoke all on function public.set_patient_message_follow_up(uuid,date) from public, anon;
grant execute on function public.set_patient_message_follow_up(uuid,date) to authenticated;
