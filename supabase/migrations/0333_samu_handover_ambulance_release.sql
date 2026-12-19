create or replace function call_arrive(p_call uuid, p_triage integer, p_patient uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c emergency_calls; v_patient uuid := p_patient; v_er uuid; v_first text; v_last text;
begin
  perform samu_guard();
  select * into c from emergency_calls where id = p_call and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Appel introuvable'; end if;
  if c.status <> 'transport' then raise exception 'Le patient doit être en cours de transport'; end if;
  if p_triage is null or p_triage not between 1 and 5 then raise exception 'Niveau de tri invalide'; end if;
  if v_patient is not null and not exists (select 1 from patients where id = v_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if v_patient is null then
    v_last := coalesce(nullif(split_part(trim(coalesce(c.patient_name, '')), ' ', 2), ''), 'INCONNU');
    v_first := coalesce(nullif(split_part(trim(coalesce(c.patient_name, '')), ' ', 1), ''), 'X ' || to_char(now(), 'HH24:MI'));
    insert into patients(clinic_id, file_number, first_name, last_name, sex, created_by)
    values (c.clinic_id, '', v_first, v_last, c.sex, auth.uid()) returning id into v_patient;
  end if;
  if exists (select 1 from er_visits where patient_id = v_patient and status <> 'sorti') then raise exception 'Ce patient est déjà aux urgences'; end if;
  insert into er_visits(clinic_id, patient_id, triage, complaint, triaged_by, notes)
  values (c.clinic_id, v_patient, p_triage, c.complaint, auth.uid(), 'Arrivée en ambulance, appel n° ' || c.number || coalesce(E'\n' || c.notes, ''))
  returning id into v_er;
  update emergency_calls set status = 'arrive', arrived_at = now(), closed_at = now(), outcome = 'arrive_urgences', er_visit_id = v_er where id = c.id;
  return v_er;
end $$;

create or replace function confirm_ambulance_handover(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); e emergency_calls%rowtype;
begin
  if c is null or not has_role('admin','medecin','infirmier') then raise exception 'Transmission réservée au personnel habilité'; end if;
  select * into e from emergency_calls where id = p_call and clinic_id = c and arrived_at is not null for update;
  if not found or e.er_visit_id is null then raise exception 'Le passage aux urgences doit être enregistré'; end if;
  if not exists (select 1 from er_visits v where v.id = e.er_visit_id and v.clinic_id = c) then raise exception 'Passage aux urgences introuvable'; end if;
  insert into ambulance_handover_receipts(call_id,emergency_visit_id,clinic_id,received_by)
  values(p_call,e.er_visit_id,c,auth.uid()) on conflict (call_id) do nothing;
  -- Une confirmation répétée ne doit jamais libérer une ambulance réaffectée.
  if found and e.ambulance_id is not null then
    update ambulances a set status = 'disponible'
      where a.id = e.ambulance_id and a.clinic_id = c and a.status = 'engagee' and a.active
        and not exists (select 1 from emergency_calls other where other.ambulance_id = a.id and other.id <> e.id
          and (other.status in ('engage','sur_place','transport') or
            (other.status = 'arrive' and other.dispatched_at > e.dispatched_at
              and not exists (select 1 from ambulance_handover_receipts r where r.call_id = other.id))));
  end if;
end $$;

