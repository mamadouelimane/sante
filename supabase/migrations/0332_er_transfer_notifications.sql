alter table public.external_transfers add column accepted_by_id uuid references public.profiles(id) on delete set null;
alter table public.er_transfer_documents add column reading_reminded_at timestamptz;
create index er_transfer_reading_due on public.er_transfer_documents(reported_at)
  where reported_at is not null and acknowledged_at is null and reading_reminded_at is null;

create function public.record_er_transfer_acceptor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.accepted_by_id := case when tg_op = 'UPDATE' then old.accepted_by_id else null end;
  if tg_op = 'UPDATE' and old.status = 'recherche' and new.status = 'accepte'
    and old.receiving_clinic_id = current_clinic_id() then
    new.accepted_by_id := auth.uid();
  end if;
  return new;
end $$;
revoke all on function public.record_er_transfer_acceptor() from public, anon, authenticated;
create trigger record_er_transfer_acceptor before insert or update on public.external_transfers
  for each row execute function public.record_er_transfer_acceptor();

create function public.notify_er_transfer_document(p_transfer uuid, p_kind text) returns integer
language plpgsql security definer set search_path = public as $$
declare scope uuid; responsible uuid; creator uuid; author uuid; subject text; message text; sent integer;
begin
  if p_kind = 'sent' then
    select t.receiving_clinic_id, t.accepted_by_id into scope, responsible
      from external_transfers t where t.id = p_transfer;
    subject := 'Dossier de transfert disponible';
    message := 'Consultez le dossier dans Gravity Santé.';
  else
    select t.clinic_id, v.doctor_id, t.requested_by, d.sent_by into scope, responsible, creator, author
      from external_transfers t join er_visits v on v.id = t.er_visit_id
      join er_transfer_documents d on d.transfer_id = t.id where t.id = p_transfer;
    if p_kind = 'reminder' then
      subject := 'Relance de lecture du compte rendu de transfert';
      message := 'Le compte rendu attend toujours un accusé de lecture des urgences.';
    else
      subject := 'Compte rendu de transfert reçu';
      message := 'Consultez le compte rendu et confirmez sa lecture.';
    end if;
  end if;
  with eligible as (
    select id from profiles where clinic_id = scope and active and role in ('admin','medecin','infirmier')
  ), assigned as (
    select id from eligible where id in (responsible, creator, author)
  )
  insert into notifications(clinic_id,user_id,level,title,body,link)
    select scope, id, 'warn', subject, message, '/lits/transferts-externes/' || p_transfer || '/dossier'
    from eligible where id in (select id from assigned) or not exists (select from assigned);
  get diagnostics sent = row_count;
  return sent;
end $$;
revoke all on function public.notify_er_transfer_document(uuid,text) from public, anon, authenticated;

create function public.notify_er_transfer_document_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform notify_er_transfer_document(new.transfer_id, 'sent');
  elsif old.reported_at is null and new.reported_at is not null then
    perform notify_er_transfer_document(new.transfer_id, 'report');
  end if;
  return new;
end $$;
revoke all on function public.notify_er_transfer_document_change() from public, anon, authenticated;
create trigger notify_er_transfer_document_change after insert or update of reported_at on public.er_transfer_documents
  for each row execute function public.notify_er_transfer_document_change();

create function public.remind_er_transfer_report_reading(p_transfer uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare item record; delivered integer; total integer := 0;
begin
  for item in
    select transfer_id from er_transfer_documents
    where reported_at <= now() - interval '24 hours' and acknowledged_at is null and reading_reminded_at is null
      and (p_transfer is null or transfer_id = p_transfer)
    order by reported_at limit 500 for update skip locked
  loop
    delivered := notify_er_transfer_document(item.transfer_id, 'reminder');
    if delivered > 0 then
      update er_transfer_documents set reading_reminded_at = now() where transfer_id = item.transfer_id;
      total := total + delivered;
    end if;
  end loop;
  return total;
end $$;
revoke all on function public.remind_er_transfer_report_reading(uuid) from public, anon, authenticated;
grant execute on function public.remind_er_transfer_report_reading(uuid) to service_role;
