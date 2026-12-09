alter table public.emergency_calls
  add column prealert_eta timestamptz,
  add column prealert_needs text check (length(prealert_needs) <= 500),
  add column prealert_revision uuid not null default gen_random_uuid();

create or replace function public.reset_samu_prealert_receipt()
returns trigger language plpgsql set search_path = public as $$
begin
  if (old.prealert, old.onset_at, old.prealert_eta, old.prealert_needs)
      is distinct from (new.prealert, new.onset_at, new.prealert_eta, new.prealert_needs) then
    new.prealert_revision := gen_random_uuid();
    new.prealert_received_at := null;
    new.prealert_received_by := null;
    new.prealert_destination := null;
  end if;
  return new;
end $$;

drop trigger samu_prealert_reset_receipt on public.emergency_calls;
create trigger samu_prealert_reset_receipt
before update of prealert, onset_at, prealert_eta, prealert_needs on public.emergency_calls
for each row execute function public.reset_samu_prealert_receipt();

create function public.samu_send_prealert(p_call uuid, p_kind text, p_onset timestamptz, p_eta_minutes int, p_needs text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform samu_prealert(p_call, p_kind, p_onset);
  if p_eta_minutes is not null and p_eta_minutes not between 1 and 720 then
    raise exception 'Le délai estimé doit être compris entre 1 et 720 minutes';
  end if;
  update emergency_calls
  set prealert_eta = case when p_kind is not null and p_eta_minutes is not null
        then now() + make_interval(mins => p_eta_minutes) end,
      prealert_needs = case when p_kind is not null then nullif(trim(p_needs), '') end
  where id = p_call and clinic_id = current_clinic_id();
end $$;

create function public.list_er_prealert_transmissions()
returns table(id uuid, prealert text, onset_at timestamptz, received_at timestamptz,
  destination text, eta timestamptz, needs text, revision uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.prealert, p.onset_at, p.received_at, p.destination,
    c.prealert_eta, c.prealert_needs, c.prealert_revision
  from pending_er_prealerts() p
  join emergency_calls c on c.id = p.id
  order by p.received_at nulls first, c.prealert_eta nulls last, p.id
$$;

create function public.confirm_er_prealert_transmission(p_id uuid, p_revision uuid, p_destination text)
returns void language plpgsql security definer set search_path = public as $$
declare call_row emergency_calls;
begin
  if not coalesce(has_role('admin','medecin','infirmier'), false) then raise exception 'Accès refusé'; end if;
  select * into call_row from emergency_calls
  where id = p_id and clinic_id = current_clinic_id() and prealert_revision = p_revision
  for update;
  if not found then raise exception 'La transmission a changé. Actualisez le tableau.'; end if;
  perform receive_er_prealert(p_id, call_row.prealert, call_row.onset_at, p_destination);
end $$;

revoke all on function public.samu_send_prealert(uuid,text,timestamptz,int,text),
  public.list_er_prealert_transmissions(), public.confirm_er_prealert_transmission(uuid,uuid,text) from public,anon;
grant execute on function public.samu_send_prealert(uuid,text,timestamptz,int,text),
  public.list_er_prealert_transmissions(), public.confirm_er_prealert_transmission(uuid,uuid,text) to authenticated;
revoke execute on function public.receive_er_prealert(uuid,text,timestamptz,text) from authenticated;
