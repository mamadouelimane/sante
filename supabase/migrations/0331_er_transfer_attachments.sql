alter table public.er_transfer_documents
  add column acknowledged_at timestamptz,
  add column acknowledged_by uuid references public.profiles(id),
  add constraint er_transfer_ack_coherent check (
    num_nonnulls(acknowledged_at, acknowledged_by) in (0,2)
    and (acknowledged_at is null or acknowledged_at >= reported_at and reported_at is not null));

create table public.er_transfer_attachments (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.er_transfer_documents(transfer_id) on delete cascade,
  filename text not null check (char_length(filename) between 5 and 150),
  content bytea not null check (octet_length(content) between 5 and 2097152),
  added_at timestamptz not null default now(),
  added_by uuid not null references public.profiles(id)
);
create index er_transfer_attachments_transfer on public.er_transfer_attachments(transfer_id, added_at);
alter table public.er_transfer_attachments enable row level security;
revoke all on public.er_transfer_attachments from public, anon, authenticated;

create function public.er_transfer_attachment_index(p_transfer uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'files', coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'filename', a.filename, 'size', octet_length(a.content)
    ) order by a.added_at, a.id) from er_transfer_attachments a where a.transfer_id = p_transfer), '[]'::jsonb),
    'acknowledged_at', d.acknowledged_at, 'acknowledged_by', p.full_name
  )
  from er_transfer_documents d left join profiles p on p.id=d.acknowledged_by
  where d.transfer_id=p_transfer and exists (select 1 from read_er_transfer_documents(p_transfer));
$$;

create function public.read_er_transfer_attachment(p_transfer uuid, p_attachment uuid)
returns table(filename text, encoded text) language sql stable security definer set search_path = public as $$
  select a.filename, encode(a.content, 'base64') from er_transfer_attachments a
  where a.id=p_attachment and a.transfer_id=p_transfer
    and exists (select 1 from read_er_transfer_documents(p_transfer));
$$;

create function public.add_er_transfer_attachment(p_transfer uuid, p_filename text, p_content text)
returns void language plpgsql security definer set search_path = public as $$
declare bytes bytea;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  perform 1 from external_transfers t join er_transfer_documents d on d.transfer_id=t.id
    where t.id=p_transfer and t.clinic_id=current_clinic_id() and t.receiving_clinic_id is not null
      and t.er_visit_id is not null and t.status='accepte' for update of t;
  if not found then raise exception 'Ajout indisponible. Transmettez le dossier avant le départ.'; end if;
  if coalesce(char_length(p_content),0) not between 8 and 2796204
    or coalesce(char_length(p_filename),0) not between 5 and 150
    or lower(right(p_filename,4)) <> '.pdf' or p_filename ~ '[[:cntrl:]/\\]' then
    raise exception 'Seuls les fichiers PDF de 2 Mio maximum sont acceptés.';
  end if;
  bytes := decode(p_content,'base64');
  if octet_length(bytes) > 2097152 or substring(bytes from 1 for 5) <> convert_to('%PDF-', 'UTF8') then
    raise exception 'Le fichier doit être un PDF de 2 Mio maximum.';
  end if;
  if (select count(*) from er_transfer_attachments where transfer_id=p_transfer) >= 8 then
    raise exception 'Le dossier contient déjà huit pièces jointes.';
  end if;
  insert into er_transfer_attachments(transfer_id, filename, content, added_by)
    values(p_transfer, p_filename, bytes, auth.uid());
end $$;

create function public.acknowledge_er_transfer_report(p_transfer uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  update er_transfer_documents d set acknowledged_at=now(), acknowledged_by=auth.uid()
    from external_transfers t where t.id=d.transfer_id and t.id=p_transfer
    and t.clinic_id=current_clinic_id() and t.status='recu' and d.reported_at is not null and d.acknowledged_at is null;
  if not found then raise exception 'Compte rendu absent ou lecture déjà confirmée.'; end if;
end $$;

revoke all on function public.er_transfer_attachment_index(uuid), public.read_er_transfer_attachment(uuid,uuid),
  public.add_er_transfer_attachment(uuid,text,text), public.acknowledge_er_transfer_report(uuid) from public, anon;
grant execute on function public.er_transfer_attachment_index(uuid), public.read_er_transfer_attachment(uuid,uuid),
  public.add_er_transfer_attachment(uuid,text,text), public.acknowledge_er_transfer_report(uuid) to authenticated;
