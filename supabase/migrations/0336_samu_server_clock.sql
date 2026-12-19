drop function public.samu_live_missions(uuid,boolean);
create function public.samu_live_missions(p_call uuid default null, p_transport_only boolean default false)
returns table(id uuid, number integer, status text, vehicle text, latitude numeric, longitude numeric,
  position_at timestamptz, tracking_from timestamptz, eta timestamptz, eta_source text, server_now timestamptz)
language sql stable security definer set search_path = public as $$
  select c.id, c.number, c.status, a.call_sign, a.lat, a.lng, a.position_at,
    greatest(c.dispatched_at, change.changed_at),
    case when c.status = 'transport' then coalesce(c.transport_eta,c.prealert_eta) end,
    case when c.status = 'transport' and c.transport_eta is not null then 'transport'
         when c.status = 'transport' and c.prealert_eta is not null then 'prealerte' end, statement_timestamp()
  from emergency_calls c join ambulances a on a.id = c.ambulance_id and a.clinic_id = c.clinic_id
  left join lateral (select max(h.changed_at) changed_at from samu_vehicle_reassignments h where h.call_id=c.id) change on true
  where c.clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','direction')
    and c.status in ('engage','sur_place','transport') and (not p_transport_only or c.status='transport')
    and (p_call is null or c.id=p_call)
  order by c.transport_at nulls last, c.dispatched_at limit 100;
$$;
revoke all on function public.samu_live_missions(uuid,boolean) from public,anon;
grant execute on function public.samu_live_missions(uuid,boolean) to authenticated;
