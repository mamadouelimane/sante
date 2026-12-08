create table if not exists dsi_profile_catalog (
  code text primary key,
  label text not null,
  unit text not null,
  areas text[] not null,
  manages boolean not null default false,
  approves boolean not null default false
);

insert into dsi_profile_catalog(code,label,unit,areas,manages,approves) values
 ('director','Directeur des SI','Gouvernance',array['*'],false,true),
 ('operations','Responsable exploitation et continuité','Gouvernance',array['*'],true,true),
 ('project','Chef de projet SI hospitalier','Gouvernance',array['change','application'],true,false),
 ('helpdesk','Technicien helpdesk','Support',array['incident'],true,false),
 ('field','Technicien de proximité','Support',array['incident','asset'],true,false),
 ('support_lead','Responsable support','Support',array['incident','asset','on_call'],true,true),
 ('functional','Administrateur fonctionnel','Applications',array['application','change'],true,false),
 ('liaison','Référent applicatif métier','Applications',array['incident','application'],false,false),
 ('integration','Ingénieur interopérabilité','Applications',array['application','incident','change'],true,false),
 ('developer','Développeur','Applications',array['application','change'],true,false),
 ('release','Responsable des mises en production','Applications',array['change'],true,true),
 ('systems','Administrateur systèmes','Infrastructure',array['asset','incident','change'],true,false),
 ('network','Administrateur réseaux et télécommunications','Infrastructure',array['asset','incident','change'],true,false),
 ('database','Administrateur bases de données','Infrastructure',array['backup','change','incident'],true,false),
 ('backups','Opérateur sauvegarde et restauration','Infrastructure',array['backup'],true,false),
 ('facility','Technicien salle serveurs','Infrastructure',array['asset','incident'],true,false),
 ('connected','Technicien équipements connectés','Infrastructure',array['asset','incident'],true,false),
 ('identity','Administrateur identités','Sécurité et données',array['access'],true,false),
 ('security','Responsable sécurité des SI','Sécurité et données',array['access','incident','change','audit'],false,true),
 ('analyst','Analyste sécurité','Sécurité et données',array['audit','incident'],true,false),
 ('data','Administrateur données et décisionnel','Sécurité et données',array['application','change'],true,false),
 ('vendor','Mainteneur externe','Prestataires',array['asset','incident'],false,false)
on conflict (code) do nothing;

create table if not exists dsi_assignments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  profile_id uuid not null references profiles(id),
  role_code text not null references dsi_profile_catalog(code),
  department_id uuid references departments(id),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  revoked_at timestamptz,
  check (ends_at is null or ends_at > starts_at),
  check (role_code <> 'vendor' or (ends_at is not null and department_id is not null))
);
create index if not exists dsi_assignments_lookup on dsi_assignments(clinic_id, profile_id) where revoked_at is null;

create table if not exists dsi_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  department_id uuid references departments(id),
  area text not null check (area in ('incident','asset','application','change','backup','access','on_call','audit')),
  title text not null check (length(trim(title)) between 3 and 180),
  details text not null check (length(trim(details)) between 3 and 6000),
  status text not null default 'open' check (status in ('open','approved','closed')),
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  decided_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);
create index if not exists dsi_records_recent on dsi_records(clinic_id, updated_at desc, id);

create table if not exists dsi_record_events (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id),
  record_id uuid not null references dsi_records(id),
  actor uuid not null references profiles(id),
  event text not null,
  reason text not null,
  occurred_at timestamptz not null default now()
);
create index if not exists dsi_record_events_history on dsi_record_events(record_id, id desc);

alter table dsi_profile_catalog enable row level security;
alter table dsi_assignments enable row level security;
alter table dsi_records enable row level security;
alter table dsi_record_events enable row level security;

create or replace function dsi_allowed(p_area text, p_department uuid, p_action text)
returns boolean language sql stable security definer set search_path = public as $$
  select current_clinic_id() is not null and (
    has_role('admin') or exists (
      select 1 from dsi_assignments a join dsi_profile_catalog r on r.code = a.role_code
      where a.clinic_id = current_clinic_id() and a.profile_id = auth.uid()
        and a.revoked_at is null and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
        and (a.department_id is null or a.department_id = p_department)
        and (p_area = any(r.areas) or '*' = any(r.areas))
        and case p_action when 'read' then true when 'write' then r.manages when 'approve' then r.approves else false end
    )
  )
$$;

create policy dsi_catalog_read on dsi_profile_catalog for select to authenticated using (true);
create policy dsi_assignment_read on dsi_assignments for select to authenticated using (
  clinic_id = current_clinic_id() and (profile_id = auth.uid() or has_role('admin'))
);
create policy dsi_record_read on dsi_records for select to authenticated using (
  clinic_id = current_clinic_id() and (created_by = auth.uid() or dsi_allowed(area, department_id, 'read'))
);
create policy dsi_event_read on dsi_record_events for select to authenticated using (
  clinic_id = current_clinic_id() and exists (select 1 from dsi_records r where r.id = record_id)
);
grant select on dsi_profile_catalog, dsi_assignments, dsi_records, dsi_record_events to authenticated;

create or replace function setup_dsi()
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); root uuid; unit text;
begin
  if c is null or not has_role('admin') then raise exception 'Accès administrateur requis'; end if;
  perform pg_advisory_xact_lock(hashtextextended(c::text || ':installation-dsi', 0));
  select id into root from departments where clinic_id = c and code = 'DSI';
  if root is not null then return root; end if;
  insert into departments(clinic_id, code, name, kind, revenue_center)
  values(c, 'DSI', 'Direction des systèmes d’information', 'administration', false)
  returning id into root;
  foreach unit in array array['Gouvernance','Support','Applications','Infrastructure','Sécurité et données','Prestataires'] loop
    insert into departments(clinic_id, parent_id, name, kind, revenue_center)
    values(c, root, 'DSI · ' || unit, 'administration', false);
  end loop;
  insert into admin_actions(clinic_id,actor_id,action,target_type,target_id)
  values(c,auth.uid(),'dsi_installee','departement',root::text);
  return root;
end $$;

create or replace function grant_dsi_role(p_profile uuid,p_role text,p_department uuid,p_ends timestamptz)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); result uuid;
begin
  if c is null or not has_role('admin') then raise exception 'Accès administrateur requis'; end if;
  if not exists (select 1 from departments where clinic_id = c and code = 'DSI' and active) then raise exception 'Installez la DSI'; end if;
  if not exists (select 1 from profiles where id = p_profile and clinic_id = c and active) then raise exception 'Compte actif introuvable'; end if;
  if p_department is not null and not exists (
    select 1 from departments where id = p_department and clinic_id = c and active
  ) then raise exception 'Service introuvable'; end if;
  insert into dsi_assignments(clinic_id,profile_id,role_code,department_id,ends_at)
  values(c,p_profile,p_role,p_department,p_ends) returning id into result;
  insert into admin_actions(clinic_id,actor_id,action,target_type,target_id,details)
  values(c,auth.uid(),'dsi_role_attribue','compte',p_profile::text,
    jsonb_build_object('role',p_role,'service',p_department,'fin',p_ends,'affectation',result));
  return result;
end $$;

create or replace function revoke_dsi_role(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v_user uuid;
begin
  if c is null or not has_role('admin') then raise exception 'Accès administrateur requis'; end if;
  update dsi_assignments set revoked_at = now()
  where id = p_id and clinic_id = c and revoked_at is null returning profile_id into v_user;
  if found then
    insert into admin_actions(clinic_id,actor_id,action,target_type,target_id,details)
    values(c,auth.uid(),'dsi_role_retire','compte',v_user::text,jsonb_build_object('affectation',p_id));
  end if;
end $$;

create or replace function open_dsi_record(p_area text,p_department uuid,p_title text,p_details text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); result uuid;
begin
  if c is null or not exists (select 1 from departments where clinic_id = c and code = 'DSI' and active)
  then raise exception 'DSI indisponible'; end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and clinic_id = c and active)
  then raise exception 'Service introuvable'; end if;
  if not dsi_allowed(p_area,p_department,'write') and not (
    p_area = 'incident' and p_department is not distinct from (select department_id from profiles where id = auth.uid())
  ) then raise exception 'Habilitation requise'; end if;
  insert into dsi_records(clinic_id,department_id,area,title,details,created_by)
  values(c,p_department,p_area,trim(p_title),trim(p_details),auth.uid()) returning id into result;
  insert into dsi_record_events(clinic_id,record_id,actor,event,reason)
  values(c,result,auth.uid(),'open','Création');
  return result;
end $$;

create or replace function advance_dsi_record(p_id uuid,p_status text,p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r dsi_records%rowtype;
begin
  select * into r from dsi_records where id = p_id and clinic_id = c for update;
  if not found then raise exception 'Dossier introuvable'; end if;
  if coalesce(length(trim(p_reason)),0) not between 3 and 1000 then raise exception 'Indiquez un motif'; end if;
  if p_status = 'approved' and r.status = 'open' and r.area in ('change','backup','access')
    and r.created_by <> auth.uid() and dsi_allowed(r.area,r.department_id,'approve') then
    update dsi_records set status = p_status, decided_by = auth.uid(), updated_at = now() where id = p_id;
  elsif p_status = 'closed' and (
       (r.status = 'approved' and r.area in ('change','backup','access') and r.decided_by <> auth.uid())
       or (r.status = 'open' and r.area not in ('change','backup','access'))
    ) and dsi_allowed(r.area,r.department_id,'write') then
    update dsi_records set status = p_status, updated_at = now() where id = p_id;
  else raise exception 'Transition ou habilitation invalide';
  end if;
  insert into dsi_record_events(clinic_id,record_id,actor,event,reason)
  values(c,p_id,auth.uid(),p_status,trim(p_reason));
end $$;

revoke all on function dsi_allowed(text,uuid,text),setup_dsi(),grant_dsi_role(uuid,text,uuid,timestamptz),revoke_dsi_role(uuid),
  open_dsi_record(text,uuid,text,text),advance_dsi_record(uuid,text,text) from public,anon;
grant execute on function dsi_allowed(text,uuid,text),setup_dsi(),grant_dsi_role(uuid,text,uuid,timestamptz),revoke_dsi_role(uuid),
  open_dsi_record(text,uuid,text,text),advance_dsi_record(uuid,text,text) to authenticated;
