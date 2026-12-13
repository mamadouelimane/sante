create or replace function complaint_message(p_id uuid, p_stage text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r complaints%rowtype; s messaging_settings%rowtype; c clinics%rowtype; body text;
begin
  select * into r from complaints where id = p_id;
  if r.channel = 'portail' then return false; end if;
  select * into s from messaging_settings where clinic_id = r.clinic_id;
  if r.phone is null or not found or s.mode = 'desactive' then return false; end if;
  if r.patient_id is not null and exists (select 1 from patients where id = r.patient_id and (reminders_opt_out or deceased_at is not null)) then return false; end if;
  select * into c from clinics where id = r.clinic_id;
  body := case p_stage
    when 'accuse' then 'Bonjour, ' || c.name || ' a bien reçu votre réclamation n° ' || r.number || ' du ' || to_char(r.received_at, 'DD/MM/YYYY')
      || '. Une réponse vous sera apportée au plus tard le ' || to_char(r.due_at, 'DD/MM/YYYY') || '.' || coalesce(' Contact : ' || c.phone, '')
    else 'Bonjour, une réponse a été apportée à votre réclamation n° ' || r.number || ' auprès de ' || c.name || '.'
      || coalesce(' Pour en parler : ' || c.phone || '.', '') || ' Merci de nous avoir aidés à progresser.' end;
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  values (r.clinic_id, r.patient_id, 'reclamation', s.channel, r.phone, left(body, 640), 'reclamation:' || r.id || ':' || p_stage)
  on conflict (dedupe_key) do nothing;
  return true;
end $$;


create table public.portal_appointment_delegations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  patient_id uuid not null references public.patients(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  label text not null check (length(label) between 1 and 80),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  use_count integer not null default 0
);
alter table public.portal_appointment_delegations enable row level security;
revoke all on public.portal_appointment_delegations from public, anon, authenticated, service_role;
grant select (id,clinic_id,patient_id,appointment_id,label,created_at,expires_at,revoked_at,last_used_at,use_count)
  on public.portal_appointment_delegations to service_role;
create index portal_delegations_patient_idx on public.portal_appointment_delegations(patient_id,created_at desc);

create function public.portal_active_session(p_token text)
returns public.patient_portal_sessions language sql stable security definer set search_path = public as $$
  select s.* from patient_portal_sessions s
  join patient_portal_accounts a on a.patient_id = s.patient_id and a.clinic_id = s.clinic_id and a.active
  join clinics c on c.id = s.clinic_id and c.suspended_at is null
  join patients p on p.id = s.patient_id and p.clinic_id = s.clinic_id and p.deceased_at is null
  where s.token_hash = p_token and s.ended_at is null and s.expires_at > now();
$$;
revoke all on function public.portal_active_session(text) from public, anon, authenticated, service_role;

create function public.portal_create_appointment_delegation(p_token text,p_appointment uuid,p_label text,p_code_hash text)
returns void language plpgsql security definer set search_path = public as $$
declare
  s patient_portal_sessions := portal_active_session(p_token);
  appointment appointments;
begin
  select * into appointment from appointments
    where id = p_appointment and patient_id = s.patient_id and clinic_id = s.clinic_id
      and status = 'prevu' and start_at > now() for update;
  if not found then raise exception 'Rendez-vous inaccessible'; end if;
  if (select count(*) from portal_appointment_delegations
      where appointment_id = appointment.id and revoked_at is null and expires_at > now()) >= 5 then
    raise exception 'Limite de délégations atteinte';
  end if;
  insert into portal_appointment_delegations(clinic_id,patient_id,appointment_id,label,code_hash,expires_at)
  values (s.clinic_id,s.patient_id,appointment.id,trim(p_label),p_code_hash,least(appointment.start_at,now()+interval '7 days'));
end;
$$;

create function public.portal_revoke_appointment_delegation(p_token text,p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s patient_portal_sessions := portal_active_session(p_token);
begin
  update portal_appointment_delegations set revoked_at = coalesce(revoked_at,now())
  where id = p_id and patient_id = s.patient_id and clinic_id = s.clinic_id;
  if not found then raise exception 'Délégation inaccessible'; end if;
end;
$$;

create function public.portal_read_delegated_appointment(p_code_hash text)
returns table(start_at timestamptz, end_at timestamptz, department text, establishment text)
language sql volatile security definer set search_path = public as $$
  update portal_appointment_delegations d set last_used_at = now(), use_count = d.use_count + 1
  from appointments a
  join clinics c on c.id = a.clinic_id and c.suspended_at is null
  join patient_portal_accounts account on account.patient_id = a.patient_id and account.clinic_id = a.clinic_id and account.active
  join patients p on p.id = a.patient_id and p.deceased_at is null
  join profiles doctor on doctor.id = a.doctor_id
  left join departments dept on dept.id = doctor.department_id and dept.clinic_id = a.clinic_id
  where d.code_hash = p_code_hash and d.revoked_at is null and d.expires_at > now()
    and d.clinic_id = a.clinic_id and d.patient_id = a.patient_id and d.appointment_id = a.id
    and a.status = 'prevu' and a.start_at > now()
  returning a.start_at,a.end_at,dept.name,c.name;
$$;

create function public.portal_submit_complaint(p_token text,p_department uuid,p_category text,p_description text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  s patient_portal_sessions := portal_active_session(p_token);
  ref integer;
begin
  if s.patient_id is null then raise exception 'Session invalide'; end if;
  if p_department is not null and not exists (
    select 1 from departments where id = p_department and clinic_id = s.clinic_id and active
  ) then raise exception 'Service inaccessible'; end if;
  perform pg_advisory_xact_lock(hashtextextended(s.patient_id::text, 139));
  if (select count(*) from complaints where patient_id = s.patient_id and clinic_id = s.clinic_id
      and channel = 'portail' and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Limite de dépôts atteinte';
  end if;
  insert into complaints(clinic_id,patient_id,complainant,channel,category,department_id,description)
  select s.clinic_id,p.id,left(trim(concat_ws(' ',p.first_name,p.last_name)),120),'portail',p_category,p_department,trim(p_description)
    from patients p where p.id = s.patient_id returning number into ref;
  return ref;
end;
$$;

revoke all on function public.portal_create_appointment_delegation(text,uuid,text,text),
  public.portal_revoke_appointment_delegation(text,uuid),public.portal_read_delegated_appointment(text),
  public.portal_submit_complaint(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.portal_create_appointment_delegation(text,uuid,text,text),
  public.portal_revoke_appointment_delegation(text,uuid),public.portal_read_delegated_appointment(text),
  public.portal_submit_complaint(text,uuid,text,text) to service_role;

