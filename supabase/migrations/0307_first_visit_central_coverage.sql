-- L’accueil prend le relais lorsqu’un service n’a aucun secrétariat habilité.
create function public.first_visit_has_secretariat(p_clinic uuid, p_department uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from departments d
    join clinics c on c.id = d.clinic_id and c.suspended_at is null
    join profiles p on p.clinic_id = d.clinic_id
    join auth.users u on u.id = p.id
    where d.id = p_department and d.clinic_id = p_clinic and d.active
      and p.active and p.suspended_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and (not c.is_demo or (
        lower(u.email) !~ '^demo[.@]'
        and encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') <> '0f71a4d4ac57db133619f3800d0769dabbecf67dd946af74a01afab0e6bf748d'
      ))
      and (p.role = 'secretariat' or 'secretariat' = any(p.extra_roles))
      and (p.department_id = d.id or exists (
        select 1 from secretariat_scopes s where s.clinic_id = d.clinic_id
          and s.department_id = d.id and s.profile_id = p.id
          and (s.valid_until is null or s.valid_until >= current_date)
      ))
  );
$$;
revoke all on function public.first_visit_has_secretariat(uuid,uuid) from public, anon, authenticated, service_role;

create or replace function public.first_visit_staff_access(p_department uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join auth.users u on u.id = p.id
    join clinics c on c.id = p.clinic_id
    where p.id = auth.uid() and p.active and p.suspended_at is null and c.suspended_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and (not c.is_demo or (lower(u.email) !~ '^demo[.@]' and (not demo_role_switch_allowed() or auth.jwt()->>'aal' = 'aal2')))
      and (
        p.role = 'admin' or 'admin' = any(p.extra_roles)
        or (
          (p.role = 'secretariat' or 'secretariat' = any(p.extra_roles))
          and (p.department_id = p_department or exists (
            select 1 from secretariat_scopes s where s.clinic_id = p.clinic_id
              and s.profile_id = p.id and s.department_id = p_department
              and (s.valid_until is null or s.valid_until >= current_date)
          ))
        )
        or (
          (p.role = 'accueil' or 'accueil' = any(p.extra_roles))
          and not first_visit_has_secretariat(p.clinic_id, p_department)
        )
      )
  );
$$;
