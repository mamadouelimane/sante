create table public.er_transfer_documents (
  transfer_id uuid primary key references public.external_transfers(id) on delete cascade,
  letter text not null check (char_length(letter) between 3 and 8000),
  summary text not null check (char_length(summary) between 3 and 16000),
  sent_by uuid not null references public.profiles(id),
  sent_at timestamptz not null default now(),
  report text check (char_length(report) between 3 and 16000),
  reported_by uuid references public.profiles(id),
  reported_at timestamptz,
  check (num_nonnulls(report, reported_by, reported_at) in (0,3))
);
alter table public.er_transfer_documents enable row level security;
revoke all on public.er_transfer_documents from public, anon, authenticated;

create function public.read_er_transfer_documents(p_transfer uuid)
returns table(number text, status text, origin boolean, letter text, summary text, sent_at timestamptz,
  sender text, report text, reported_at timestamptz, reporter text)
language sql stable security definer set search_path = public as $$
  select t.number, t.status, t.clinic_id = current_clinic_id(), d.letter, d.summary, d.sent_at,
    s.full_name, d.report, d.reported_at, r.full_name
  from external_transfers t
  left join er_transfer_documents d on d.transfer_id = t.id
  left join profiles s on s.id = d.sent_by
  left join profiles r on r.id = d.reported_by
  where t.id = p_transfer and t.er_visit_id is not null and t.receiving_clinic_id is not null
    and has_role('admin','medecin','infirmier')
    and (t.clinic_id = current_clinic_id() or
      (t.receiving_clinic_id = current_clinic_id() and t.status in ('accepte','parti','recu')));
$$;

create function public.send_er_transfer_documents(p_transfer uuid, p_letter text, p_summary text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  perform 1 from external_transfers where id = p_transfer and clinic_id = current_clinic_id()
    and er_visit_id is not null and receiving_clinic_id is not null and status = 'accepte' for update;
  if not found then raise exception 'Transmission indisponible. Le receveur doit avoir accepté le transfert.'; end if;
  if coalesce(char_length(btrim(p_letter)),0) not between 3 and 8000 or
     coalesce(char_length(btrim(p_summary)),0) not between 3 and 16000 then
    raise exception 'Renseignez une lettre et un résumé dans les limites indiquées.';
  end if;
  insert into er_transfer_documents(transfer_id, letter, summary, sent_by)
  values(p_transfer, btrim(p_letter), btrim(p_summary), auth.uid()) on conflict do nothing;
  if not found then raise exception 'Le dossier a déjà été transmis.'; end if;
end $$;

create function public.return_er_transfer_report(p_transfer uuid, p_report text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  perform 1 from external_transfers where id = p_transfer and receiving_clinic_id = current_clinic_id()
    and er_visit_id is not null and status = 'recu' for update;
  if not found then raise exception 'Le receveur doit avoir confirmé l’arrivée.'; end if;
  if coalesce(char_length(btrim(p_report)),0) not between 3 and 16000 then raise exception 'Renseignez le compte rendu.'; end if;
  update er_transfer_documents set report = btrim(p_report), reported_at = now(), reported_by = auth.uid()
    where transfer_id = p_transfer and report is null;
  if not found then raise exception 'Le dossier transmis est absent ou le compte rendu a déjà été envoyé.'; end if;
end $$;

revoke all on function public.read_er_transfer_documents(uuid), public.send_er_transfer_documents(uuid,text,text),
  public.return_er_transfer_report(uuid,text) from public, anon;
grant execute on function public.read_er_transfer_documents(uuid), public.send_er_transfer_documents(uuid,text,text),
  public.return_er_transfer_report(uuid,text) to authenticated;
