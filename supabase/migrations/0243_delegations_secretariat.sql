alter table secretariat_scopes add column if not exists valid_until date;

create or replace function my_secretariat_departments() returns setof uuid
language sql stable security definer set search_path = public as $$
  select d.id from departments d where d.clinic_id = current_clinic_id() and (
    has_role('admin', 'direction')
    or (has_role('secretariat') and (exists (
        select 1 from secretariat_scopes s where s.profile_id = auth.uid()
        and s.clinic_id = d.clinic_id and s.department_id = d.id
        and (s.valid_until is null or s.valid_until >= current_date)
      ) or exists (select 1 from profiles p where p.id = auth.uid() and p.department_id = d.id)))
    or (has_role('medecin') and exists (select 1 from profiles p where p.id = auth.uid() and p.department_id = d.id)));
$$;

create or replace function replace_secretariat_scopes(p_user uuid, p_scopes jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  target profiles%rowtype;
  previous jsonb;
begin
  if c is null or not has_role('admin') then raise exception 'Accès administrateur requis'; end if;
  select * into target from profiles where id = p_user and clinic_id = c for update;
  if not found or not (target.role = 'secretariat' or 'secretariat' = any(target.extra_roles)) then
    raise exception 'Compte de secrétariat introuvable';
  end if;
  if jsonb_typeof(p_scopes) is distinct from 'array' then raise exception 'Périmètre invalide'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_scopes) as s(department_id uuid, valid_until date)
    where not exists (select 1 from departments d where d.id = s.department_id and d.clinic_id = c)
  ) then raise exception 'Service introuvable dans cet établissement'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('department_id', department_id, 'valid_until', valid_until)), '[]')
    into previous from secretariat_scopes where profile_id = p_user and clinic_id = c;
  delete from secretariat_scopes where profile_id = p_user and clinic_id = c;
  insert into secretariat_scopes (clinic_id, profile_id, department_id, valid_until)
    select c, p_user, department_id, valid_until
    from jsonb_to_recordset(p_scopes) as s(department_id uuid, valid_until date);
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), c, 'secretariat_services',
    'compte', p_user::text, target.full_name, jsonb_build_object('avant', previous, 'apres', p_scopes));
end $$;
revoke all on function replace_secretariat_scopes(uuid,jsonb) from public, anon;
grant execute on function replace_secretariat_scopes(uuid,jsonb) to authenticated;
