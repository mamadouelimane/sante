alter table public.emergency_calls
  add column prealert_received_at timestamptz,
  add column prealert_received_by uuid references public.profiles(id) on delete set null,
  add column prealert_destination text;

create function public.reset_samu_prealert_receipt()
returns trigger language plpgsql set search_path = public as $$
begin
  if (old.prealert, old.onset_at) is distinct from (new.prealert, new.onset_at) then
    new.prealert_received_at := null;
    new.prealert_received_by := null;
    new.prealert_destination := null;
  end if;
  return new;
end $$;
create trigger samu_prealert_reset_receipt
before update of prealert, onset_at on public.emergency_calls
for each row execute function public.reset_samu_prealert_receipt();

create function public.pending_er_prealerts()
returns table(id uuid, prealert text, onset_at timestamptz, received_at timestamptz, destination text)
language sql stable security definer set search_path = public as $$
  select c.id, c.prealert, c.onset_at, c.prealert_received_at, c.prealert_destination
  from emergency_calls c
  where c.clinic_id = current_clinic_id()
    and has_role('admin','medecin','infirmier')
    and c.prealert is not null and c.status not in ('arrive','clos','annule')
  order by c.prealert_received_at nulls first, c.id
$$;

create function public.receive_er_prealert(p_id uuid, p_kind text, p_onset timestamptz, p_destination text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(has_role('admin','medecin','infirmier'), false) then raise exception 'Accès refusé'; end if;
  if length(trim(coalesce(p_destination, ''))) not between 2 and 100 then
    raise exception 'Précisez la zone d’accueil';
  end if;
  update emergency_calls
  set prealert_received_at = now(), prealert_received_by = auth.uid(), prealert_destination = trim(p_destination)
  where id = p_id and clinic_id = current_clinic_id() and prealert is not null
    and prealert = p_kind and onset_at is not distinct from p_onset
    and status not in ('arrive','clos','annule') and prealert_received_at is null;
  if not found then raise exception 'Préalerte modifiée, déjà confirmée ou terminée'; end if;
end $$;

revoke all on function public.pending_er_prealerts(), public.receive_er_prealert(uuid,text,timestamptz,text) from public,anon;
grant execute on function public.pending_er_prealerts(), public.receive_er_prealert(uuid,text,timestamptz,text) to authenticated;
