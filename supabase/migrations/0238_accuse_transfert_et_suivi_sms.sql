alter table public.patient_message_handoffs add column accepted_at timestamptz;

create function public.accept_patient_message_handoff(p_thread uuid, p_handoff bigint)
returns void language plpgsql security definer set search_path = public as $$
declare tenant uuid := public.current_clinic_id();
begin
  if not public.has_role('admin','medecin','infirmier','accueil') then raise exception 'Accès réservé à la messagerie'; end if;
  perform 1 from public.message_threads where id = p_thread and clinic_id = tenant
    and status = 'ouvert' and assigned_to = auth.uid() for update;
  if not found then raise exception 'Conversation indisponible pour ce compte'; end if;
  update public.patient_message_handoffs
  set accepted_at = coalesce(accepted_at, now())
  where id = p_handoff and thread_id = p_thread and clinic_id = tenant and recipient_id = auth.uid()
    and id = (select max(h.id) from public.patient_message_handoffs h where h.thread_id = p_thread and h.clinic_id = tenant);
  if not found then raise exception 'Le transfert a changé. Rechargez la conversation'; end if;
end;
$$;
revoke all on function public.accept_patient_message_handoff(uuid,bigint) from public, anon;
grant execute on function public.accept_patient_message_handoff(uuid,bigint) to authenticated;

alter table public.outbound_messages add column reply_message_id uuid references public.messages(id) on delete set null;
create unique index outbound_messages_reply_message_idx on public.outbound_messages(reply_message_id)
  where reply_message_id is not null;

create function public.patient_thread_sms_status(p_thread uuid)
returns table(message_id uuid, status text)
language sql stable security definer set search_path = public as $$
  select m.id, o.status from public.message_threads t
    join public.messages m on m.thread_id = t.id and m.clinic_id = t.clinic_id
    join public.outbound_messages o on o.reply_message_id = m.id and o.clinic_id = t.clinic_id
      and o.patient_id = t.patient_id and o.kind = 'messagerie'
  where t.id = p_thread and t.clinic_id = public.current_clinic_id()
    and public.has_role('admin','medecin','infirmier','accueil')
$$;
revoke all on function public.patient_thread_sms_status(uuid) from public, anon;
grant execute on function public.patient_thread_sms_status(uuid) to authenticated;

create or replace function staff_message_reply(p_thread uuid, p_body text, p_close boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t message_threads; p patients; v_phone text; reply_id uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Droits insuffisants'; end if;
  select * into t from message_threads where id = p_thread and clinic_id = current_clinic_id() for update;
  if t.id is null then raise exception 'Conversation introuvable'; end if;
  if t.status = 'clos' then raise exception 'Conversation close'; end if;
  if length(trim(coalesce(p_body, ''))) = 0 then raise exception 'Écrivez la réponse'; end if;
  insert into messages(clinic_id, thread_id, author_kind, author_id, body) values (t.clinic_id, t.id, 'equipe', auth.uid(), trim(p_body)) returning id into reply_id;
  update message_threads set patient_unread = true, staff_unread = false, last_message_at = now(), assigned_to = coalesce(assigned_to, auth.uid()),
         status = case when p_close then 'clos' else status end, closed_by = case when p_close then auth.uid() end, closed_at = case when p_close then now() end
   where id = t.id;
  -- SMS d'avis, sans aucun contenu médical
  select * into p from patients where id = t.patient_id;
  v_phone := normalize_phone_sn(p.phone);
  if v_phone is not null and v_phone ~ '^\+[0-9]{8,15}$' then
    insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, created_by, reply_message_id)
    values (t.clinic_id, p.id, 'messagerie', 'sms', v_phone,
            (select name from clinics where id = t.clinic_id) || ' : une réponse de l''équipe vous attend dans votre espace patient.', auth.uid(), reply_id);
  end if;
end $$;
