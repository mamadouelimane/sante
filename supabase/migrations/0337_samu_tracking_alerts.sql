create table public.samu_tracking_incidents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  call_id uuid not null references emergency_calls(id) on delete cascade,
  kind text not null check (kind in ('gps','retard')),
  started_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index samu_tracking_active_kind on public.samu_tracking_incidents(call_id,kind) where resolved_at is null;
create table public.samu_tracking_receipts (
  incident_id uuid not null references samu_tracking_incidents(id) on delete cascade,
  team text not null check (team in ('samu','urgences')),
  received_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  reminded_at timestamptz,
  primary key(incident_id,team)
);
alter table public.samu_tracking_incidents enable row level security;
alter table public.samu_tracking_receipts enable row level security;
revoke all on public.samu_tracking_incidents, public.samu_tracking_receipts from public,anon,authenticated;

create function public.samu_tracking_users(p_clinic uuid,p_team text) returns setof uuid
language sql stable security definer set search_path=public as $$
  with eligible as (
    select p.id, d.code from profiles p left join departments d on d.id=p.department_id
    where p.clinic_id=p_clinic and p.active and p.role in ('admin','medecin','infirmier')
  ), designated as (
    select id from eligible where code=case when p_team='samu' then 'SAMU' else 'URG' end
  )
  select id from eligible where id in (select id from designated) or not exists(select from designated);
$$;

create function public.notify_samu_tracking(p_incident uuid,p_team text,p_reminder boolean) returns integer
language plpgsql security definer set search_path=public as $$
declare n integer;
begin
  insert into notifications(clinic_id,user_id,level,title,body,link)
  select i.clinic_id,u,'warn',
    (case when p_reminder then 'Relance ' else 'Alerte ' end) ||
    (case when p_team='samu' then 'SAMU' else 'urgences' end) ||
    (case when i.kind='gps' then ' · signal GPS perdu' else ' · arrivée estimée dépassée' end),
    'Consultez le suivi et accusez réception pour votre équipe.',
    case when p_team='samu' then '/samu/appel/'||i.call_id||'#suivi-samu' else '/urgences#suivi-'||i.call_id||'-'||i.kind end
  from samu_tracking_incidents i cross join lateral samu_tracking_users(i.clinic_id,p_team) u
  where i.id=p_incident;
  get diagnostics n=row_count;
  return n;
end $$;

create function public.evaluate_samu_tracking(p_clinic uuid) returns void
language plpgsql security definer set search_path=public as $$
declare x record; i uuid; t text; now_at timestamptz := statement_timestamp();
begin
  if p_clinic is null or not pg_try_advisory_xact_lock(hashtextextended('samu-tracking:'||p_clinic,0)) then return; end if;
  for x in
    select c.id, c.status, coalesce(c.transport_eta,c.prealert_eta) eta,
      greatest(c.dispatched_at,a.position_at,h.changed_at) last_signal
    from emergency_calls c
    left join ambulances a on a.id=c.ambulance_id
    left join lateral (select max(changed_at) changed_at from samu_vehicle_reassignments where call_id=c.id) h on true
    where c.clinic_id=p_clinic and (c.status in ('engage','sur_place','transport')
      or exists(select from samu_tracking_incidents z where z.call_id=c.id and z.resolved_at is null))
  loop
    for t in select unnest(array['gps','retard']) loop
      if (t='gps' and x.status in ('engage','sur_place','transport') and x.last_signal <= now_at-interval '90 seconds')
        or (t='retard' and x.status='transport' and x.eta < now_at) then
        insert into samu_tracking_incidents(clinic_id,call_id,kind) values(p_clinic,x.id,t)
          on conflict (call_id,kind) where resolved_at is null do nothing returning id into i;
        if found then
          insert into samu_tracking_receipts(incident_id,team) values(i,'samu'),(i,'urgences');
          perform notify_samu_tracking(i,'samu',false);
          perform notify_samu_tracking(i,'urgences',false);
        end if;
      else
        update samu_tracking_incidents set resolved_at=now_at where call_id=x.id and kind=t and resolved_at is null;
      end if;
    end loop;
  end loop;
  for x in
    select r.incident_id,r.team from samu_tracking_receipts r join samu_tracking_incidents z on z.id=r.incident_id
    where z.clinic_id=p_clinic and z.resolved_at is null and z.started_at <= now_at-interval '2 minutes'
      and r.received_at is null and r.reminded_at is null for update of r skip locked
  loop
    if notify_samu_tracking(x.incident_id,x.team,true)>0 then
      update samu_tracking_receipts set reminded_at=now_at where incident_id=x.incident_id and team=x.team;
    end if;
  end loop;
end $$;

create function public.read_samu_tracking_receipts(p_team text,p_call uuid default null)
returns table(incident_id uuid,call_id uuid,call_number integer, kind text, received_at timestamptz, reminded_at timestamptz, may_ack boolean)
language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if scope is null or p_team is null or p_team not in ('samu','urgences') or not has_role('admin','medecin','infirmier','accueil','direction') then return; end if;
  perform evaluate_samu_tracking(scope);
  return query select i.id,i.call_id,c.number,i.kind,r.received_at,r.reminded_at,
    (auth.uid() in (select samu_tracking_users(scope,p_team)))
    from samu_tracking_incidents i join samu_tracking_receipts r on r.incident_id=i.id join emergency_calls c on c.id=i.call_id
    where i.clinic_id=scope and i.resolved_at is null and r.team=p_team and (p_call is null or i.call_id=p_call);
end $$;

create function public.ack_samu_tracking(p_incident uuid,p_team text) returns void
language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if p_team is null or p_team not in ('samu','urgences') or scope is null
    or auth.uid() not in (select samu_tracking_users(scope,p_team))
    or not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé à l’équipe concernée.'; end if;
  update samu_tracking_receipts r set received_at=now(),received_by=auth.uid()
  from samu_tracking_incidents i where i.id=r.incident_id and i.id=p_incident and i.clinic_id=scope
    and i.resolved_at is null and r.team=p_team and r.received_at is null;
  if not found then raise exception 'Alerte résolue ou déjà confirmée.'; end if;
end $$;

create function public.sweep_samu_tracking() returns void
language plpgsql security definer set search_path=public as $$
declare scope uuid;
begin
  for scope in
    select distinct clinic_id from emergency_calls where status in ('engage','sur_place','transport')
    union select distinct clinic_id from samu_tracking_incidents where resolved_at is null
  loop
    perform evaluate_samu_tracking(scope);
  end loop;
end $$;
revoke all on function public.samu_tracking_users(uuid,text), public.notify_samu_tracking(uuid,text,boolean),
  public.evaluate_samu_tracking(uuid), public.sweep_samu_tracking() from public,anon,authenticated;
revoke all on function public.read_samu_tracking_receipts(text,uuid), public.ack_samu_tracking(uuid,text) from public,anon;
grant execute on function public.read_samu_tracking_receipts(text,uuid), public.ack_samu_tracking(uuid,text) to authenticated;

-- Sur Supabase, le planificateur traite aussi les incidents lorsqu'aucun tableau n'est affiché.
do $$
begin
  if exists(select from pg_available_extensions where name='pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('gravity-samu-tracking','* * * * *','select public.sweep_samu_tracking()');
    exception when insufficient_privilege or object_not_in_prerequisite_state or undefined_file or feature_not_supported then
      raise notice 'Planificateur SAMU non disponible; évaluation par les tableaux actifs.';
    end;
  end if;
end $$;
