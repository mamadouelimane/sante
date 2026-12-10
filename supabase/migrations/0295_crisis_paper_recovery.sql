alter table public.crisis_log add column paper_reference text check (
  paper_reference is null or (event_id is not null and paper_reference ~ '^[A-F0-9]{12}-[0-9]{2}$')
);
create unique index crisis_log_paper_reference_idx on public.crisis_log(event_id,paper_reference)
where paper_reference is not null;

create function public.guard_crisis_paper_reference()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') and new.paper_reference is not null then
    raise exception 'Utilisez le circuit de reprise papier';
  end if;
  return new;
end $$;
create trigger guard_crisis_paper_reference before insert on public.crisis_log
for each row execute function public.guard_crisis_paper_reference();

create function public.recover_crisis_paper_entry(p_event uuid,p_reference text,p_at timestamptz,p_kind text,p_entry text)
returns text language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  ev mci_events;
  existing crisis_log;
  ref text := upper(trim(p_reference));
  body text := trim(p_entry);
begin
  if c is null or not coalesce(has_role('admin','direction','medecin','infirmier'),false) then
    raise exception 'Accès reprise du plan blanc requis';
  end if;
  select * into ev from mci_events where id=p_event and clinic_id=c for update;
  if not found then raise exception 'Plan blanc introuvable'; end if;
  if ref is null or ref !~ '^[A-F0-9]{12}-[0-9]{2}$' or length(coalesce(body,'')) not between 3 and 1000 then
    raise exception 'Vérifiez la référence et le contenu de la ligne';
  end if;
  if p_at is null or p_at < ev.declared_at - interval '24 hours' or p_at > least(now(),coalesce(ev.ended_at,now())) then
    raise exception 'Horodatage hors de la période admise pour cette crise';
  end if;
  select * into existing from crisis_log where event_id=ev.id and clinic_id=c and paper_reference=ref;
  if found then
    if (existing.at,existing.kind,existing.entry) is not distinct from (p_at,p_kind,body) then return 'doublon'; end if;
    raise exception 'Cette référence est déjà utilisée pour une saisie différente';
  end if;
  insert into crisis_log(clinic_id,event_id,at,kind,entry,author_id,paper_reference)
  values(c,ev.id,p_at,p_kind,body,auth.uid(),ref);
  return 'importe';
end $$;
revoke all on function public.recover_crisis_paper_entry(uuid,text,timestamptz,text,text) from public,anon;
grant execute on function public.recover_crisis_paper_entry(uuid,text,timestamptz,text,text) to authenticated;
