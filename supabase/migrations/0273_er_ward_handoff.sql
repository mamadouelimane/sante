alter table public.er_visits
  add column ward_handoff_started_at timestamptz,
  add column ward_handoff_received_at timestamptz,
  add column ward_handoff_received_by uuid references public.profiles(id) on delete set null;

create index er_pending_ward_handoff on public.er_visits (clinic_id, ward_handoff_started_at)
where ward_handoff_started_at is not null and ward_handoff_received_at is null;

create function public.track_er_ward_handoff()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.ward_handoff_started_at := null;
      new.ward_handoff_received_at := null;
      new.ward_handoff_received_by := null;
    elsif (old.ward_handoff_started_at, old.ward_handoff_received_at, old.ward_handoff_received_by)
        is distinct from (new.ward_handoff_started_at, new.ward_handoff_received_at, new.ward_handoff_received_by) then
      raise exception 'Utilisez le circuit de confirmation';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.admission_id is distinct from new.admission_id then
    new.ward_handoff_started_at := case when new.admission_id is not null then now() end;
    new.ward_handoff_received_at := null;
    new.ward_handoff_received_by := null;
  end if;
  return new;
end $$;
create trigger track_er_ward_handoff before insert or update on public.er_visits
for each row execute function public.track_er_ward_handoff();

create function public.confirm_er_ward_arrival(p_admission uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  target admissions;
  scope uuid[] := staff_scope_wards();
begin
  if not coalesce(has_role('admin','medecin','infirmier'), false) then raise exception 'Accès soins requis'; end if;
  select * into target from admissions
  where id = p_admission and clinic_id = current_clinic_id() and status = 'en_cours'
  for update;
  if not found or (scope is not null and not coalesce(target.ward_id = any(scope), false)) then
    raise exception 'Séjour actif introuvable dans votre périmètre';
  end if;
  update er_visits
  set ward_handoff_received_at = now(), ward_handoff_received_by = auth.uid()
  where admission_id = target.id and clinic_id = target.clinic_id
    and ward_handoff_started_at is not null and ward_handoff_received_at is null;
  if not found then raise exception 'Aucune arrivée à confirmer'; end if;
end $$;

revoke all on function public.confirm_er_ward_arrival(uuid) from public,anon;
grant execute on function public.confirm_er_ward_arrival(uuid) to authenticated;
