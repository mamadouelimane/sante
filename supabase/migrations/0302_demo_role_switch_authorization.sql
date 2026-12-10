create function public.demo_role_switch_allowed() returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.clinics c on c.id = p.clinic_id
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.active and p.clinic_id = public.current_clinic_id()
      and c.is_demo and c.suspended_at is null and p.suspended_at is null
      and c.name = 'Hôpital de démonstration Gravity Santé'
      and (lower(u.email) = 'demo@gravity-sante.sn'
        or encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex') = '0f71a4d4ac57db133619f3800d0769dabbecf67dd946af74a01afab0e6bf748d')
  )
$$;

revoke all on function public.demo_role_switch_allowed() from public, anon;
grant execute on function public.demo_role_switch_allowed() to authenticated;

create or replace function public.demo_switch_role(p_role public.staff_role) returns void
language plpgsql security definer
set search_path = pg_catalog, public
as $$
begin
  if not public.demo_role_switch_allowed() then
    raise exception 'Changement de rôle réservé aux comptes de présentation' using errcode = '42501';
  end if;

  update public.profiles set role = p_role, updated_at = now()
  where id = auth.uid() and clinic_id = public.current_clinic_id() and active;
end
$$;
