-- Double authentification des administrateurs rendue facultative (réactivable depuis la console de la plateforme).
alter table platform_settings add column if not exists operator_mfa_required boolean not null default false;

create or replace function platform_mfa_required() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select operator_mfa_required from platform_settings limit 1), false)
$$;
revoke all on function platform_mfa_required() from public, anon;
grant execute on function platform_mfa_required() to authenticated, service_role;

create or replace function platform_set_operator_mfa(p_required boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  update platform_settings set operator_mfa_required = p_required, updated_at = now();
  insert into admin_actions(actor_id, actor_email, scope, action, target_type, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', 'politique_securite', 'plateforme',
    case when p_required then 'Double authentification des opérateurs : obligatoire' else 'Double authentification des opérateurs : facultative' end);
end $$;
revoke all on function platform_set_operator_mfa(boolean) from public, anon;
grant execute on function platform_set_operator_mfa(boolean) to authenticated, service_role;

-- établissements : plus de rôle soumis d'office ; chaque administrateur choisit dans sa politique de sécurité
alter table clinics alter column mfa_roles set default '{}';
update clinics set mfa_roles = '{}' where mfa_roles <> '{}';

create or replace function set_security_policy(p_mfa_roles staff_role[], p_require_all boolean, p_idle int) returns void
language plpgsql security definer set search_path = public as $$
declare c clinics;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_idle not between 5 and 240 then raise exception 'Délai d''inactivité entre 5 et 240 minutes'; end if;
  select * into c from clinics where id = current_clinic_id();
  update clinics set mfa_roles = coalesce(p_mfa_roles, '{}'), require_mfa = p_require_all, idle_minutes = p_idle, updated_at = now() where id = c.id;
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), c.id, 'politique_securite', 'etablissement', c.id::text, c.name,
    jsonb_build_object('avant', jsonb_build_object('roles', c.mfa_roles, 'tous', c.require_mfa, 'inactivite', c.idle_minutes), 'apres', jsonb_build_object('roles', p_mfa_roles, 'tous', p_require_all, 'inactivite', p_idle)));
end $$;
