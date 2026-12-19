alter table public.samu_tracking_receipts add column escalated_at timestamptz;

create function public.notify_samu_tracking_escalation(p_incident uuid,p_team text) returns integer
language plpgsql security definer set search_path=public as $$
declare event public.samu_tracking_incidents%rowtype; delivered integer;
begin
  select * into event from samu_tracking_incidents where id=p_incident;
  if not found then return 0; end if;
  with designated as (
    select distinct p.id from departments d join profiles p on p.id in(d.head_id,d.nurse_manager_id)
      and p.clinic_id=d.clinic_id and p.active and p.role in ('admin','medecin','infirmier','direction')
    where d.clinic_id=event.clinic_id and d.active and d.code=case when p_team='samu' then 'SAMU' else 'URG' end
  ), recipients as (
    select id from designated
    union
    select id from profiles where clinic_id=event.clinic_id and active and role in ('direction','admin')
      and not exists(select from designated)
  )
  insert into notifications(clinic_id,user_id,level,title,body,link)
  select event.clinic_id,id,'warn',
    'Escalade ' || (case when p_team='samu' then 'SAMU' else 'urgences' end) ||
    (case when event.kind='gps' then ' · signal GPS perdu' else ' · arrivée estimée dépassée' end),
    'L’équipe n’a pas accusé réception après la relance. Consultez le suivi de l’intervention.',
    case when p_team='samu' then '/samu/appel/'||event.call_id||'#suivi-samu'
         else '/urgences#suivi-'||event.call_id||'-'||event.kind end
  from recipients;
  get diagnostics delivered=row_count;
  return delivered;
end $$;
revoke all on function public.notify_samu_tracking_escalation(uuid,text) from public,anon,authenticated;

drop function public.read_samu_tracking_receipts(text,uuid);
create or replace function public.evaluate_samu_tracking(p_clinic uuid) returns void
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
  for x in
    select r.incident_id,r.team from samu_tracking_receipts r join samu_tracking_incidents z on z.id=r.incident_id
    where z.clinic_id=p_clinic and z.resolved_at is null and r.received_at is null and r.escalated_at is null
      and r.reminded_at <= now_at-interval '2 minutes' for update of r skip locked
  loop
    if notify_samu_tracking_escalation(x.incident_id,x.team)>0 then
      update samu_tracking_receipts set escalated_at=now_at where incident_id=x.incident_id and team=x.team;
    end if;
  end loop;
end $$;

create function public.read_samu_tracking_receipts(p_team text,p_call uuid default null)
returns table(incident_id uuid,call_id uuid,call_number integer, kind text, received_at timestamptz, reminded_at timestamptz, escalated_at timestamptz, may_ack boolean)
language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if scope is null or p_team is null or p_team not in ('samu','urgences') or not has_role('admin','medecin','infirmier','accueil','direction') then return; end if;
  perform evaluate_samu_tracking(scope);
  return query select i.id,i.call_id,c.number,i.kind,r.received_at,r.reminded_at,r.escalated_at,
    (auth.uid() in (select samu_tracking_users(scope,p_team)))
    from samu_tracking_incidents i join samu_tracking_receipts r on r.incident_id=i.id join emergency_calls c on c.id=i.call_id
    where i.clinic_id=scope and i.resolved_at is null and r.team=p_team and (p_call is null or i.call_id=p_call);
end $$;

revoke all on function public.read_samu_tracking_receipts(text,uuid) from public,anon;
grant execute on function public.read_samu_tracking_receipts(text,uuid) to authenticated;
