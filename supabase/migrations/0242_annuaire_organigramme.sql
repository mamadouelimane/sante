alter table departments add column if not exists parent_id uuid references departments(id) on delete restrict;
create index if not exists departments_parent_idx on departments(clinic_id, parent_id);

create or replace function guard_department_parent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id
      and new.clinic_id = old.clinic_id then
    return new;
  end if;
  if new.parent_id is null then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.clinic_id::text || ':organigramme', 0));
  if not exists (select 1 from departments where id = new.parent_id and clinic_id = new.clinic_id) then
    raise exception 'Le service parent doit appartenir au même établissement';
  end if;
  if new.id = new.parent_id or exists (
    with recursive ancestors(id, parent_id) as (
      select id, parent_id from departments where id = new.parent_id
      union
      select d.id, d.parent_id from departments d join ancestors a on d.id = a.parent_id
    ) select 1 from ancestors where id = new.id
  ) then
    raise exception 'Ce rattachement créerait un cycle dans l’organigramme';
  end if;
  return new;
end $$;

drop trigger if exists departments_parent_guard on departments;
create trigger departments_parent_guard before insert or update of parent_id, clinic_id on departments
for each row execute function guard_department_parent();

create or replace function clinic_user_directory(p_search text, p_role text, p_status text, p_department uuid, p_page integer)
returns jsonb language sql stable security invoker set search_path = public as $$
  with users as materialized (select * from clinic_users()),
  matching as materialized (
    select * from users u
    where (coalesce(p_search, '') = '' or strpos(lower(concat_ws(' ', u.full_name, u.email, u.phone)), lower(left(trim(p_search), 100))) > 0)
      and (coalesce(p_role, '') = '' or p_role = u.role::text or p_role = any(u.extra_roles::text[]))
      and (p_department is null or u.department_id = p_department)
      and case p_status when 'actifs' then u.active when 'suspendus' then not u.active
        when 'sans2fa' then u.active and not u.mfa else true end
  ),
  page as (
    select * from matching order by full_name, id
    limit 50 offset (greatest(1, least(coalesce(p_page, 1), 1000000)) - 1) * 50
  )
  select jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(to_jsonb(p) order by p.full_name, p.id), '[]') from page p),
    'total', (select count(*) from matching),
    'active', count(*) filter (where active),
    'suspended', count(*) filter (where not active),
    'mfa', count(*) filter (where active and mfa),
    'extra', count(*) filter (where active and cardinality(extra_roles) > 0),
    'templates', coalesce((select jsonb_object_agg(template_code, total) from
      (select template_code, count(*) as total from users where active and template_code is not null group by template_code) t), '{}')
  ) from users
$$;
revoke all on function clinic_user_directory(text,text,text,uuid,integer) from public, anon;
grant execute on function clinic_user_directory(text,text,text,uuid,integer) to authenticated;
