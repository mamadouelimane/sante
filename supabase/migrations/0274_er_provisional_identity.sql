create table public.er_identity_checks (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  opened_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references public.profiles(id) on delete set null,
  proof_reference text
);
alter table public.er_identity_checks enable row level security;
revoke all on public.er_identity_checks from public,anon,authenticated;
grant select on public.er_identity_checks to authenticated;
create policy er_identity_read on public.er_identity_checks for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil')
  and exists (select 1 from patients p where p.id = patient_id)
);

create function public.mark_unknown_er_identity()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into er_identity_checks(patient_id, clinic_id)
  select p.id, p.clinic_id from patients p
  where p.id = new.patient_id and p.clinic_id = new.clinic_id
    and upper(trim(p.last_name)) = 'INCONNU' and p.nin is null
  on conflict (patient_id) do nothing;
  return new;
end $$;
revoke all on function public.mark_unknown_er_identity() from public,anon,authenticated;
create trigger mark_unknown_er_identity after insert on public.er_visits
for each row execute function public.mark_unknown_er_identity();

create function public.verify_er_identity(p_visit uuid, p_first text, p_last text, p_birth date, p_nin text, p_proof text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  target uuid;
  ident text := nullif(trim(p_nin), '');
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier','accueil'), false) then
    raise exception 'Accès identitovigilance requis';
  end if;
  if length(trim(coalesce(p_first, ''))) not between 1 and 100
    or length(trim(coalesce(p_last, ''))) not between 1 and 100
    or upper(trim(p_last)) = 'INCONNU'
    or (p_birth is not null and p_birth > current_date)
    or length(coalesce(ident, '')) > 80
    or length(trim(coalesce(p_proof, ''))) not between 3 and 200 then
    raise exception 'Vérifiez les informations et la référence de la preuve';
  end if;
  select e.patient_id into target from er_visits e
  join er_identity_checks i on i.patient_id = e.patient_id and i.clinic_id = e.clinic_id
  where e.id = p_visit and e.clinic_id = c and i.verified_at is null
  for update of i;
  if not found then raise exception 'Identité provisoire introuvable ou déjà vérifiée'; end if;
  if not exists (select 1 from patients where id = target and clinic_id = c)
      or (staff_scope_wards() is not null and not patient_in_scope(target)) then
    raise exception 'Patient hors de votre périmètre';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(c::text, 0));
  if exists (
    select 1 from patients p where p.clinic_id = c and p.id <> target and
      ((ident is not null and p.nin = ident)
       or (p_birth is not null and p.birth_date = p_birth
         and name_key(p.first_name) = name_key(p_first) and name_key(p.last_name) = name_key(p_last)))
  ) then
    raise exception 'Un dossier similaire existe. Utilisez le circuit de vérification des doublons.';
  end if;
  update patients set first_name = trim(p_first), last_name = trim(p_last),
    birth_date = coalesce(p_birth, birth_date), nin = coalesce(ident, nin)
  where id = target and clinic_id = c;
  update er_identity_checks set verified_at = now(), verified_by = auth.uid(), proof_reference = trim(p_proof)
  where patient_id = target;
end $$;

revoke all on function public.verify_er_identity(uuid,text,text,date,text,text) from public,anon;
grant execute on function public.verify_er_identity(uuid,text,text,date,text,text) to authenticated;
