-- Lot 175 : SAMU — historique des statuts des ambulances (disponible, engagée, indisponible) pour le temps passé dans chaque
-- statut et le taux de disponibilité ; motif d'indisponibilité. Rejouable.
create table if not exists ambulance_status_log (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  ambulance_id uuid not null references ambulances(id) on delete cascade,
  status text not null,
  reason text,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists ambulance_status_log_amb on ambulance_status_log (ambulance_id, started_at);
alter table ambulance_status_log enable row level security;
drop policy if exists ambulance_status_log_select on ambulance_status_log;
create policy ambulance_status_log_select on ambulance_status_log for select using (clinic_id = (select current_clinic_id()));
grant select on ambulance_status_log to authenticated;
grant all on ambulance_status_log to service_role;

create or replace function ambulances_status_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    update ambulance_status_log set ended_at = now() where ambulance_id = new.id and ended_at is null;
    insert into ambulance_status_log (clinic_id, ambulance_id, status, reason) values (new.clinic_id, new.id, new.status, nullif(current_setting('gravity.amb_reason', true), ''));
  end if;
  return null;
end $$;
drop trigger if exists ambulances_status_log on ambulances;
create trigger ambulances_status_log after insert or update of status on ambulances for each row execute function ambulances_status_log();
-- point de départ pour les ambulances existantes
insert into ambulance_status_log (clinic_id, ambulance_id, status, started_at)
select a.clinic_id, a.id, a.status, now() from ambulances a where not exists (select 1 from ambulance_status_log l where l.ambulance_id = a.id);

-- Mise hors service ou remise en service par le régulateur, avec motif
create or replace function ambulance_set_available(p_amb uuid, p_available boolean, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare a ambulances;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'direction') then raise exception 'Réservé à la régulation'; end if;
  select * into a from ambulances where id = p_amb and clinic_id = (select current_clinic_id()) for update;
  if a.id is null then raise exception 'Ambulance introuvable'; end if;
  if a.status = 'engagee' then raise exception 'Ambulance engagée sur une intervention'; end if;
  if not p_available and coalesce(trim(p_reason), '') = '' then raise exception 'Motif de l''indisponibilité obligatoire'; end if;
  perform set_config('gravity.amb_reason', coalesce(trim(p_reason), ''), true);
  update ambulances set status = case when p_available then 'disponible' else 'indisponible' end where id = a.id;
end $$;
revoke all on function ambulance_set_available(uuid, boolean, text) from public, anon;
grant execute on function ambulance_set_available(uuid, boolean, text) to authenticated;
