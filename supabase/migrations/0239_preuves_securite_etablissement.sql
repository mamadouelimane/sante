-- Les exercices de restauration relèvent de la direction et ne contiennent aucune donnée patient.
create table public.security_recovery_exercises (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id) on delete cascade default public.current_clinic_id(),
  exercised_on date not null,
  restored_in_minutes integer not null check (restored_in_minutes between 0 and 525600),
  data_loss_minutes integer not null check (data_loss_minutes between 0 and 525600),
  outcome text not null check (outcome in ('reussi','partiel','echec')),
  evidence_reference text not null check (length(trim(evidence_reference)) between 5 and 180),
  recorded_by uuid references public.profiles(id) on delete set null default auth.uid(),
  recorded_at timestamptz not null default now()
);
create index security_recovery_exercises_clinic_idx on public.security_recovery_exercises(clinic_id, exercised_on desc, id desc);
alter table public.security_recovery_exercises enable row level security;
revoke all on public.security_recovery_exercises from public, anon, authenticated;
grant select on public.security_recovery_exercises to authenticated;
create policy security_recovery_exercises_read on public.security_recovery_exercises for select to authenticated using (
  clinic_id = public.current_clinic_id() and public.has_role('admin','direction')
);

create function public.record_security_recovery_exercise(
  p_on date, p_restore integer, p_loss integer, p_outcome text, p_reference text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_clinic_id() is null or not public.has_role('admin','direction') then raise exception 'Accès réservé à la direction'; end if;
  if p_on is null or p_on > (now() at time zone 'Africa/Dakar')::date then raise exception 'Indiquez la date de l’exercice réalisé'; end if;
  insert into public.security_recovery_exercises(exercised_on,restored_in_minutes,data_loss_minutes,outcome,evidence_reference)
  values (p_on,p_restore,p_loss,p_outcome,trim(p_reference));
end;
$$;

create function public.establishment_security_evidence()
returns table(last_archive timestamptz, last_off_db_archive timestamptz, last_archive_check timestamptz, pending_emergency bigint)
language sql stable security definer set search_path = public as $$
  select
    (select max(a.created_at) from public.backup_archives a where a.clinic_id = c.id),
    (select max(a.created_at) from public.backup_archives a where a.clinic_id = c.id and a.storage = 'stockage'),
    (select max(r.created_at) from public.backup_runs r where r.clinic_id = c.id and r.kind = 'test_restauration' and r.ok),
    (select count(*) from public.access_log l where l.clinic_id = c.id and l.emergency and l.reviewed_at is null)
  from public.clinics c where c.id = public.current_clinic_id() and public.has_role('admin','direction');
$$;

revoke all on function public.establishment_security_evidence(),
  public.record_security_recovery_exercise(date,integer,integer,text,text) from public, anon;
grant execute on function public.establishment_security_evidence(),
  public.record_security_recovery_exercise(date,integer,integer,text,text) to authenticated;
