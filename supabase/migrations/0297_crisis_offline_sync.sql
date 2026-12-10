alter table public.crisis_log add column offline_id uuid;
create unique index crisis_log_offline_id_idx on public.crisis_log(clinic_id,offline_id)
where offline_id is not null;

create function public.guard_crisis_offline_id()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and new.offline_id is not null then
    raise exception 'Utilisez le circuit de synchronisation du plan blanc';
  end if;
  return new;
end $$;
create trigger guard_crisis_offline_id before insert on public.crisis_log
for each row execute function public.guard_crisis_offline_id();

create function public.sync_crisis_offline_entry(p_event uuid,p_uid uuid,p_at timestamptz,p_kind text,p_entry text)
returns text language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  ev mci_events;
  previous crisis_log;
  body text := trim(p_entry);
begin
  if c is null or not coalesce(has_role('admin','direction','medecin','infirmier'),false) then
    raise exception 'Accès synchronisation du plan blanc requis';
  end if;
  if p_uid is null or length(coalesce(body,'')) not between 3 and 1000 then raise exception 'Saisie incomplète'; end if;
  select * into ev from mci_events where id=p_event and clinic_id=c for update;
  if not found then raise exception 'Plan blanc introuvable'; end if;
  if p_at is null or p_at < ev.declared_at or p_at > least(now(),coalesce(ev.ended_at,now())) then
    raise exception 'Heure de saisie hors de la période du plan blanc';
  end if;
  insert into crisis_log(clinic_id,event_id,at,kind,entry,author_id,offline_id)
  values(c,ev.id,p_at,p_kind,body,auth.uid(),p_uid)
  on conflict (clinic_id,offline_id) where offline_id is not null do nothing;
  if found then return 'importe'; end if;
  select * into previous from crisis_log where clinic_id=c and offline_id=p_uid;
  if (previous.event_id,previous.at,previous.kind,previous.entry,previous.author_id)
    is not distinct from (p_event,p_at,p_kind,body,auth.uid()) then return 'doublon'; end if;
  raise exception 'Identifiant déjà associé à une autre saisie';
end $$;
revoke all on function public.sync_crisis_offline_entry(uuid,uuid,timestamptz,text,text) from public,anon;
grant execute on function public.sync_crisis_offline_entry(uuid,uuid,timestamptz,text,text) to authenticated;
