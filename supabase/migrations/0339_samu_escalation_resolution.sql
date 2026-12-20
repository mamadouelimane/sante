alter table public.samu_tracking_receipts
  add column handled_at timestamptz,
  add column handled_by uuid references public.profiles(id),
  add column closed_at timestamptz,
  add column closed_by uuid references public.profiles(id),
  add column closure_reason text,
  add constraint samu_escalation_resolution_order check (
    num_nonnulls(handled_at,handled_by) in (0,2)
    and num_nonnulls(closed_at,closed_by,closure_reason) in (0,3)
    and (handled_at is null or escalated_at is not null and handled_at>=escalated_at)
    and (closed_at is null or handled_at is not null and closed_at>=handled_at and char_length(closure_reason) between 3 and 500));

create function public.samu_escalation_managers(p_clinic uuid,p_team text) returns setof uuid
language sql stable security definer set search_path=public as $$
  with designated as (
    select distinct p.id from departments d join profiles p on p.id in(d.head_id,d.nurse_manager_id)
      and p.clinic_id=d.clinic_id and p.active and p.role in ('admin','medecin','infirmier','direction')
    where d.clinic_id=p_clinic and d.active and d.code=case when p_team='samu' then 'SAMU' else 'URG' end
  ), recipients as (
    select id from designated
    union
    select id from profiles where clinic_id=p_clinic and active and role in ('direction','admin')
      and not exists(select from designated)
  )
  select id from recipients where p_team in ('samu','urgences');
$$;
revoke all on function public.samu_escalation_managers(uuid,text) from public,anon,authenticated;

create or replace function public.notify_samu_tracking_escalation(p_incident uuid,p_team text) returns integer
language plpgsql security definer set search_path=public as $$
declare event public.samu_tracking_incidents%rowtype; delivered integer;
begin
  select * into event from samu_tracking_incidents where id=p_incident;
  if not found then return 0; end if;
  insert into notifications(clinic_id,user_id,level,title,body,link)
  select event.clinic_id,id,'warn',
    'Escalade ' || (case when p_team='samu' then 'SAMU' else 'urgences' end) ||
    (case when event.kind='gps' then ' · signal GPS perdu' else ' · arrivée estimée dépassée' end),
    'L’équipe n’a pas accusé réception après la relance. Consultez le suivi de l’intervention.',
    '/samu/escalades/'||event.id||'?equipe='||p_team
  from samu_escalation_managers(event.clinic_id,p_team) as manager(id);
  get diagnostics delivered=row_count;
  return delivered;
end $$;

create function public.list_samu_escalations(p_team text,p_call uuid default null,p_incident uuid default null)
returns table(incident_id uuid,call_id uuid,call_number integer,kind text,escalated_at timestamptz,received_at timestamptz,
  resolved_at timestamptz,handled_at timestamptz,handled_by text,closed_at timestamptz,closed_by text,closure_reason text,may_manage boolean)
language sql stable security definer set search_path=public as $$
  select i.id,i.call_id,c.number,i.kind,r.escalated_at,r.received_at,i.resolved_at,
    r.handled_at,h.full_name,r.closed_at,x.full_name,r.closure_reason,
    auth.uid() in (select samu_escalation_managers(i.clinic_id,p_team))
  from samu_tracking_receipts r join samu_tracking_incidents i on i.id=r.incident_id
  join emergency_calls c on c.id=i.call_id
  left join profiles h on h.id=r.handled_by left join profiles x on x.id=r.closed_by
  where i.clinic_id=current_clinic_id() and r.team=p_team and r.escalated_at is not null
    and (auth.uid() in (select samu_escalation_managers(i.clinic_id,p_team))
       or auth.uid() in (select samu_tracking_users(i.clinic_id,p_team)))
    and (p_call is null or i.call_id=p_call) and (p_incident is null or i.id=p_incident)
  order by (r.closed_at is null) desc,r.escalated_at desc limit 50;
$$;

create function public.manage_samu_escalation(p_incident uuid,p_team text,p_step text,p_reason text default null)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id();
begin
  if scope is null or not exists(select 1 from samu_escalation_managers(scope,p_team) u where u=auth.uid()) then
    raise exception 'Action réservée au responsable de cette équipe.';
  end if;
  if p_step='prise_en_charge' then
    update samu_tracking_receipts r set handled_at=now(),handled_by=auth.uid()
      from samu_tracking_incidents i where i.id=r.incident_id and i.id=p_incident and i.clinic_id=scope
        and r.team=p_team and r.escalated_at is not null and r.handled_at is null;
  elsif p_step='cloture' then
    if coalesce(char_length(btrim(p_reason)),0) not between 3 and 500 then
      raise exception 'Indiquez le motif de clôture (3 à 500 caractères).';
    end if;
    update samu_tracking_receipts r set closed_at=now(),closed_by=auth.uid(),closure_reason=btrim(p_reason)
      from samu_tracking_incidents i where i.id=r.incident_id and i.id=p_incident and i.clinic_id=scope
        and r.team=p_team and r.handled_at is not null and r.closed_at is null and r.escalated_at is not null;
  else
    raise exception 'Étape inconnue.';
  end if;
  if not found then raise exception 'Étape indisponible ou déjà enregistrée.'; end if;
end $$;
revoke all on function public.list_samu_escalations(text,uuid,uuid),public.manage_samu_escalation(uuid,text,text,text) from public,anon;
grant execute on function public.list_samu_escalations(text,uuid,uuid),public.manage_samu_escalation(uuid,text,text,text) to authenticated;
