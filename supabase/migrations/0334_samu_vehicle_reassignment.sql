create table public.samu_vehicle_reassignments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  call_id uuid not null references public.emergency_calls(id),
  previous_vehicle uuid not null references public.ambulances(id),
  replacement_vehicle uuid not null references public.ambulances(id),
  reason text not null check (char_length(reason) between 3 and 500),
  phase text not null check (phase in ('engage','sur_place','transport')),
  changed_by uuid not null references public.profiles(id),
  changed_at timestamptz not null default now(),
  check (previous_vehicle <> replacement_vehicle)
);
create index samu_vehicle_reassignments_call on public.samu_vehicle_reassignments(call_id,changed_at);
alter table public.samu_vehicle_reassignments enable row level security;
revoke all on public.samu_vehicle_reassignments from public, anon, authenticated;
grant select on public.samu_vehicle_reassignments to authenticated;
create policy samu_vehicle_reassignments_read on public.samu_vehicle_reassignments for select to authenticated
  using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil','direction'));

create function public.reassign_samu_vehicle(p_call uuid, p_previous uuid, p_replacement uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  scope uuid := current_clinic_id();
  mission emergency_calls%rowtype;
begin
  if scope is null or not has_role('admin','medecin','infirmier') then raise exception 'Réaffectation réservée à la régulation clinique.'; end if;
  if coalesce(char_length(btrim(p_reason)),0) not between 3 and 500 then raise exception 'Renseignez le motif (3 à 500 caractères).'; end if;
  select * into mission from emergency_calls where id=p_call and clinic_id=scope for update;
  if not found or mission.status not in ('engage','sur_place','transport') or mission.ambulance_id is null
    or mission.ambulance_id is distinct from p_previous then raise exception 'L’affectation a changé ou la mission est terminée.'; end if;
  if p_replacement is null or p_replacement = p_previous then raise exception 'Choisissez une autre ambulance.'; end if;

  perform id from ambulances where clinic_id=scope and id in (p_previous,p_replacement) order by id for update;
  update ambulances set status='engagee' where id=p_replacement and clinic_id=scope and active and status='disponible';
  if not found then raise exception 'Le véhicule de remplacement n’est plus disponible.'; end if;
  update ambulances set status='indisponible' where id=p_previous and clinic_id=scope;
  if not found then raise exception 'Le véhicule initial est introuvable.'; end if;
  update emergency_calls set ambulance_id=p_replacement where id=p_call;
  insert into samu_vehicle_reassignments(clinic_id,call_id,previous_vehicle,replacement_vehicle,reason,phase,changed_by)
    values(scope,p_call,p_previous,p_replacement,btrim(p_reason),mission.status,auth.uid());
end $$;
revoke all on function public.reassign_samu_vehicle(uuid,uuid,uuid,text) from public, anon;
grant execute on function public.reassign_samu_vehicle(uuid,uuid,uuid,text) to authenticated;

create or replace function public.ambulance_position(p_ambulance uuid, p_lat numeric, p_lng numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform samu_guard();
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Position invalide';
  end if;
  update ambulances set lat=p_lat,lng=p_lng,position_at=now()
    where id=p_ambulance and clinic_id=current_clinic_id() and active;
  if not found then raise exception 'Ambulance introuvable'; end if;
end $$;
