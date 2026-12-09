create table public.mortuary_autopsies (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  stay_id uuid not null unique references public.mortuary_stays(id),
  kind text not null check (kind in ('clinique','medico_legale')),
  authorization_ref text not null check (length(trim(authorization_ref)) between 3 and 180),
  planned_on date not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  closed_by uuid references public.profiles(id),
  closed_at timestamptz,
  outcome text check (outcome in ('realisee','annulee')),
  report_ref text check (length(trim(report_ref)) between 3 and 180)
);
alter table public.mortuary_autopsies enable row level security;
revoke all on public.mortuary_autopsies from anon, authenticated;
grant select on public.mortuary_autopsies to authenticated;
create policy autopsy_read on public.mortuary_autopsies for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin')
);

create function public.manage_mortuary_autopsy(
  p_stay uuid, p_kind text, p_authorization text, p_date date, p_outcome text, p_reference text
) returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not has_role('admin','medecin') then raise exception 'Accès réservé'; end if;
  perform id from mortuary_stays where id = p_stay and clinic_id = c and released_at is null for update;
  if not found then raise exception 'Séjour en morgue actif introuvable'; end if;
  if p_outcome is null then
    insert into mortuary_autopsies(clinic_id, stay_id, kind, authorization_ref, planned_on, created_by)
    values(c, p_stay, p_kind, trim(p_authorization), p_date, auth.uid());
  else
    if p_reference is null or length(trim(p_reference)) < 3 then raise exception 'Référence ou motif obligatoire'; end if;
    update mortuary_autopsies set closed_by = auth.uid(), closed_at = now(),
      outcome = p_outcome, report_ref = trim(p_reference)
    where stay_id = p_stay and clinic_id = c and closed_at is null;
    if not found then raise exception 'Aucune autopsie ouverte'; end if;
  end if;
end $$;
revoke all on function public.manage_mortuary_autopsy(uuid,text,text,date,text,text) from public,anon;
grant execute on function public.manage_mortuary_autopsy(uuid,text,text,date,text,text) to authenticated;

create function public.guard_mortuary_autopsy_release() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.released_at is null and new.released_at is not null and exists (
    select 1 from mortuary_autopsies where stay_id = old.id and closed_at is null
  ) then raise exception 'Un dossier d’autopsie est encore ouvert pour ce séjour'; end if;
  return new;
end $$;
create trigger mortuary_autopsy_release before update of released_at on public.mortuary_stays
for each row execute function public.guard_mortuary_autopsy_release();
create trigger mortuary_autopsies_audit after insert or update on public.mortuary_autopsies
for each row execute function public.trg_audit();
