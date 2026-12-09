create function public.dialysis_reassign_unavailable_machine(p_session uuid, p_machine uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  planned dialysis_sessions;
  replacement dialysis_machines;
  needs_isolation boolean;
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'), false) then
    raise exception 'Accès dialyse requis';
  end if;
  if length(trim(coalesce(p_reason, ''))) not between 3 and 300 then raise exception 'Motif requis'; end if;
  perform pg_advisory_xact_lock(hashtextextended('dialysis-reassignment:' || c::text, 0));
  select * into planned from dialysis_sessions where id = p_session and clinic_id = c
    and status = 'prevue' and day >= current_date for update;
  if not found then raise exception 'Séance prévue introuvable'; end if;
  if staff_scope_wards() is not null and not coalesce(patient_in_scope(planned.patient_id), false) then
    raise exception 'Patient hors de votre périmètre';
  end if;
  if not exists (select 1 from dialysis_machines where clinic_id = c and code = planned.machine and not active) then
    raise exception 'Le poste d’origine est disponible ou a déjà changé';
  end if;
  select * into replacement from dialysis_machines where id = p_machine and clinic_id = c and active for update;
  if not found then raise exception 'Générateur de remplacement indisponible'; end if;
  select coalesce(hbsag = 'positif', false) into needs_isolation
  from dialysis_patients where id = planned.enrollment_id and clinic_id = c;
  if not found or replacement.isolation is distinct from needs_isolation then
    raise exception 'Générateur incompatible avec le plan de dialyse';
  end if;
  if exists (select 1 from dialysis_sessions where clinic_id = c and id <> planned.id
    and day = planned.day and shift = planned.shift and machine = replacement.code and status in ('prevue','en_cours'))
  or exists (select 1 from dialysis_machine_slots where clinic_id = c and machine_id = replacement.id
    and weekday = extract(isodow from planned.day) and shift = planned.shift and enrollment_id <> planned.enrollment_id) then
    raise exception 'Générateur déjà réservé pour cette série';
  end if;
  update dialysis_sessions set machine = replacement.code,
    incidents = concat_ws(E'\n', nullif(incidents, ''), format(
      'Réaffectation %s → %s (%s) : %s', machine, replacement.code, current_date, trim(p_reason)
    ))
  where id = planned.id and clinic_id = c;
end $$;
revoke all on function public.dialysis_reassign_unavailable_machine(uuid,uuid,text) from public,anon;
grant execute on function public.dialysis_reassign_unavailable_machine(uuid,uuid,text) to authenticated;
