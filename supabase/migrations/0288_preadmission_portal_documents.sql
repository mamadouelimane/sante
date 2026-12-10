create table public.preadmission_portal_documents (
  pre_admission_id uuid not null references public.pre_admissions(id) on delete cascade,
  kind text not null check (kind in ('identity','coverage')),
  attachment_id uuid not null unique references public.patient_attachments(id) on delete cascade,
  primary key (pre_admission_id, kind)
);
alter table public.preadmission_portal_documents enable row level security;
revoke all on public.preadmission_portal_documents from public,anon,authenticated;
grant select on public.preadmission_portal_documents to authenticated,service_role;
create policy preadmission_document_read on public.preadmission_portal_documents for select to authenticated using (
  has_role('admin','medecin','infirmier','accueil')
  and exists (select 1 from pre_admissions p where p.id = pre_admission_id and p.clinic_id = current_clinic_id())
  and exists (select 1 from patient_attachments a where a.id = attachment_id and a.deleted_at is null)
);

create function public.deposit_preadmission_document(p_id uuid,p_patient uuid,p_clinic uuid,
  p_kind text,p_file_name text,p_mime text,p_sha256 text,p_content bytea)
returns void language plpgsql security definer set search_path = public as $$
declare attachment uuid;
begin
  perform 1 from pre_admissions where id = p_id and patient_id = p_patient and clinic_id = p_clinic
    and status in ('prevue','prete') for update;
  if not found then raise exception 'Venue indisponible'; end if;
  if p_kind is null or p_kind not in ('identity','coverage') then raise exception 'Type de pièce invalide'; end if;
  if exists(select 1 from preadmission_portal_responses where pre_admission_id = p_id and reviewed_at is not null) then
    raise exception 'Déclaration déjà examinée';
  end if;
  if exists(select 1 from preadmission_portal_documents where pre_admission_id = p_id and kind = p_kind) then
    raise exception 'Une pièce de ce type a déjà été déposée';
  end if;
  insert into patient_attachments(clinic_id,patient_id,category,title,file_name,mime,size,sha256,content)
  values(p_clinic,p_patient,case when p_kind = 'identity' then 'piece_identite' else 'autre' end,
    case when p_kind = 'identity' then 'Pièce d’identité déposée sur le portail' else 'Justificatif de prise en charge déposé sur le portail' end,
    p_file_name,p_mime,octet_length(p_content),p_sha256,p_content)
  returning id into attachment;
  insert into preadmission_portal_documents(pre_admission_id,kind,attachment_id) values(p_id,p_kind,attachment);
end $$;
revoke all on function public.deposit_preadmission_document(uuid,uuid,uuid,text,text,text,text,bytea) from public,anon,authenticated;
grant execute on function public.deposit_preadmission_document(uuid,uuid,uuid,text,text,text,text,bytea) to service_role;
