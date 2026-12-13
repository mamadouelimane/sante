create table public.discharge_portal_publications (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  admission_id uuid not null references public.admissions(id) on delete cascade,
  version integer not null,
  instructions text not null check (length(trim(instructions)) between 3 and 4000),
  followup text check (length(followup) <= 2000),
  contact text check (length(contact) <= 300),
  published_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz not null default now(),
  retired_at timestamptz,
  retired_by uuid references public.profiles(id) on delete set null,
  acknowledged_at timestamptz,
  unique (admission_id, version)
);
create unique index discharge_portal_active_idx on public.discharge_portal_publications(admission_id) where retired_at is null;
alter table public.discharge_portal_publications enable row level security;
revoke all on public.discharge_portal_publications from public, anon, authenticated, service_role;
grant select on public.discharge_portal_publications to authenticated;
create policy discharge_portal_staff_read on public.discharge_portal_publications for select to authenticated
using (
  clinic_id = current_clinic_id() and has_role('medecin','infirmier')
  and exists (select 1 from admissions a where a.id = admission_id and a.clinic_id = discharge_portal_publications.clinic_id
    and (staff_scope_wards() is null or a.ward_id = any(staff_scope_wards())))
);

create function public.publish_discharge_plan(p_admission uuid,p_expected uuid,p_instructions text,p_followup text,p_contact text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  active_id uuid;
  share_version integer;
begin
  if c is null or not coalesce(has_role('medecin'),false) then raise exception 'Validation médicale requise'; end if;
  perform 1 from admissions where id = p_admission and clinic_id = c
    and (staff_scope_wards() is null or ward_id = any(staff_scope_wards())) for update;
  if not found then raise exception 'Séjour hors périmètre'; end if;
  select id into active_id from discharge_portal_publications where admission_id = p_admission and retired_at is null;
  if active_id is distinct from p_expected then raise exception 'Le plan a été modifié, actualisez la page'; end if;
  update discharge_portal_publications set retired_at = now(), retired_by = auth.uid() where id = active_id;
  if p_instructions is null then return; end if;
  select coalesce(max(version),0)+1 into share_version from discharge_portal_publications where admission_id = p_admission;
  insert into discharge_portal_publications(clinic_id,admission_id,version,instructions,followup,contact,published_by)
    values(c,p_admission,share_version,trim(p_instructions),nullif(trim(p_followup),''),nullif(trim(p_contact),''),auth.uid());
end;
$$;

create function public.portal_discharge_plans(p_token text)
returns table(id uuid,version integer,instructions text,followup text,contact text,published_at timestamptz,acknowledged_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id,d.version,d.instructions,d.followup,d.contact,d.published_at,d.acknowledged_at
  from portal_active_session(p_token) s
  join admissions a on a.patient_id = s.patient_id and a.clinic_id = s.clinic_id
  join discharge_portal_publications d on d.admission_id = a.id and d.clinic_id = s.clinic_id
  where d.retired_at is null order by d.published_at desc limit 30;
$$;

create function public.portal_ack_discharge_plan(p_token text,p_publication uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s patient_portal_sessions := portal_active_session(p_token);
begin
  update discharge_portal_publications d set acknowledged_at = coalesce(d.acknowledged_at,now())
    from admissions a
    where d.id = p_publication and d.retired_at is null and a.id = d.admission_id
      and a.patient_id = s.patient_id and a.clinic_id = s.clinic_id and d.clinic_id = s.clinic_id;
  if not found then raise exception 'Plan inaccessible'; end if;
end;
$$;

revoke all on function public.publish_discharge_plan(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.publish_discharge_plan(uuid,uuid,text,text,text) to authenticated;
revoke all on function public.portal_discharge_plans(text),public.portal_ack_discharge_plan(text,uuid) from public,anon,authenticated;
grant execute on function public.portal_discharge_plans(text),public.portal_ack_discharge_plan(text,uuid) to service_role;
