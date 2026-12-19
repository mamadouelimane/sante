alter table public.emergency_calls add column transport_eta timestamptz,
  add column transport_eta_updated_at timestamptz;
alter table public.emergency_calls add constraint samu_transport_eta_pair
  check (num_nonnulls(transport_eta, transport_eta_updated_at) in (0,2));

create function public.set_samu_transport_eta(p_call uuid, p_minutes integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé à la régulation clinique.'; end if;
  if p_minutes is null or p_minutes not between 1 and 360 then raise exception 'Renseignez un délai de 1 à 360 minutes.'; end if;
  update emergency_calls set transport_eta = now() + make_interval(mins => p_minutes), transport_eta_updated_at = now()
  where id = p_call and clinic_id = current_clinic_id() and status = 'transport';
  if not found then raise exception 'Le transport doit être en cours.'; end if;
end $$;

create function public.samu_live_missions(p_call uuid default null, p_transport_only boolean default false)
returns table(id uuid, number integer, status text, vehicle text, latitude numeric, longitude numeric,
  position_at timestamptz, tracking_from timestamptz, eta timestamptz, eta_source text)
language sql stable security definer set search_path = public as $$
  select c.id, c.number, c.status, a.call_sign, a.lat, a.lng, a.position_at,
    greatest(c.dispatched_at, change.changed_at),
    case when c.status = 'transport' then coalesce(c.transport_eta,c.prealert_eta) end,
    case when c.status = 'transport' and c.transport_eta is not null then 'transport'
         when c.status = 'transport' and c.prealert_eta is not null then 'prealerte' end
  from emergency_calls c join ambulances a on a.id = c.ambulance_id and a.clinic_id = c.clinic_id
  left join lateral (select max(h.changed_at) changed_at from samu_vehicle_reassignments h where h.call_id=c.id) change on true
  where c.clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','direction')
    and c.status in ('engage','sur_place','transport') and (not p_transport_only or c.status='transport')
    and (p_call is null or c.id=p_call)
  order by c.transport_at nulls last, c.dispatched_at limit 100;
$$;
revoke all on function public.set_samu_transport_eta(uuid,integer), public.samu_live_missions(uuid,boolean) from public,anon;
grant execute on function public.set_samu_transport_eta(uuid,integer), public.samu_live_missions(uuid,boolean) to authenticated;

create function public.publish_samu_live_position(p_call uuid, p_vehicle uuid, p_lat numeric, p_lng numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform samu_guard();
  perform 1 from emergency_calls where id=p_call and clinic_id=current_clinic_id()
    and ambulance_id=p_vehicle and status in ('engage','sur_place','transport') for update;
  if not found then raise exception 'Cette ambulance n’est plus affectée à la mission.'; end if;
  perform ambulance_position(p_vehicle,p_lat,p_lng);
end $$;
revoke all on function public.publish_samu_live_position(uuid,uuid,numeric,numeric) from public,anon;
grant execute on function public.publish_samu_live_position(uuid,uuid,numeric,numeric) to authenticated;
