-- Lot 143 : dédoublonnage des alertes corrigé — une alerte n'est un doublon que si son contenu est identique
-- (avant : même titre et même patient suffisaient, si bien que deux accès d'urgence distincts, sans patient dans l'alerte,
-- se masquaient l'un l'autre). Le reste de notify_staff est inchangé (lot 142).

create or replace function notify_staff(p_clinic uuid, p_roles staff_role[], p_level text, p_title text, p_body text, p_link text, p_patient uuid, p_dept uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; u uuid; v_level text := alert_level(p_clinic, p_title, p_level); v_targeted boolean := false; v_actor uuid := auth.uid();
begin
  if v_level = 'off' then return 0; end if;
  -- alerte sur un patient : soignants dont il relève, s'il y en a
  if p_patient is not null then
    select exists (select 1 from profiles where clinic_id = p_clinic and active and id is distinct from v_actor
                   and (role = any(p_roles) or coalesce(extra_roles, '{}') && p_roles)
                   and (p_dept is null or department_id is null or department_id = p_dept)
                   and role in ('medecin', 'infirmier') and patient_in_scope_of(id, p_patient))
      into v_targeted;
  end if;
  for u in select id from profiles where clinic_id = p_clinic and active
             and (role = any(p_roles) or coalesce(extra_roles, '{}') && p_roles)
             and (p_dept is null or department_id is null or department_id = p_dept)
             and id is distinct from v_actor
             and (not v_targeted or role not in ('medecin', 'infirmier') or patient_in_scope_of(id, p_patient)) loop
    -- pas de doublon d'une alerte encore en attente
    -- même événement : même titre, même patient, même contenu (deux accès d'urgence différents ont le même titre, pas le même contenu)
    if exists (select 1 from notifications where user_id = u and title = p_title and patient_id is not distinct from p_patient
               and body is not distinct from p_body and acknowledged_at is null and read_at is null
               and created_at > now() - interval '30 minutes') then continue; end if;
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id) values (p_clinic, u, v_level, p_title, p_body, p_link, p_patient);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function notify_staff(uuid, staff_role[], text, text, text, text, uuid, uuid) from public, anon, authenticated;
