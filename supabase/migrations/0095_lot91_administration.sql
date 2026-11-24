-- Lot 91 : administration complète — console de la plateforme, gestion des comptes, rôles complémentaires,
-- profils types, revue des accès, double authentification par rôle, journal d'administration.

-- ---------------------------------------------------------------- comptes : rôles complémentaires et suspension
alter table profiles add column if not exists extra_roles staff_role[] not null default '{}';
alter table profiles add column if not exists suspended_reason text;
alter table profiles add column if not exists suspended_at timestamptz;
alter table profiles add column if not exists access_reviewed_at timestamptz;
alter table profiles add column if not exists template_code text;

-- un rôle complémentaire donne les mêmes droits que le rôle principal correspondant, partout (pages et règles d'accès)
create or replace function has_role(variadic roles staff_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.role = any(roles) or p.extra_roles && roles from profiles p where p.id = auth.uid() and p.active), false)
$$;

-- ---------------------------------------------------------------- établissements : suspension et politique de double authentification
alter table clinics add column if not exists suspended_at timestamptz;
alter table clinics add column if not exists suspended_reason text;
alter table clinics add column if not exists mfa_roles staff_role[] not null default '{admin,direction}';

create or replace function session_security() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'has_profile', p.id is not null,
    'active', coalesce(p.active, false),
    -- établissement de démonstration : jamais de second facteur imposé (comptes partagés de présentation)
    'require_mfa', not coalesce(c.is_demo, false) and (coalesce(c.require_mfa, false) or coalesce(p.role = any(c.mfa_roles) or p.extra_roles && c.mfa_roles, false)),
    'clinic_suspended', c.suspended_at is not null,
    'idle_minutes', coalesce(c.idle_minutes, 15),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'))
  from (select auth.uid() uid) u
  left join profiles p on p.id = u.uid
  left join clinics c on c.id = p.clinic_id
$$;

-- ---------------------------------------------------------------- journal des actions d'administration
create table if not exists admin_actions (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  scope text not null default 'etablissement' check (scope in ('etablissement', 'plateforme')),
  clinic_id uuid references clinics(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  target_label text,
  details jsonb not null default '{}'
);
create index if not exists admin_actions_clinic on admin_actions(clinic_id, at desc);
create index if not exists admin_actions_at on admin_actions(at desc);
alter table admin_actions enable row level security;
grant select on admin_actions to authenticated;
grant all on admin_actions to service_role;
drop policy if exists admin_actions_read on admin_actions;
create policy admin_actions_read on admin_actions for select using (
  (scope = 'etablissement' and clinic_id = current_clinic_id() and has_role('admin','direction','qualite')) or is_platform_operator());

-- inscription par le code serveur (après une action réalisée avec la clé de service) ou par les fonctions ci-dessous
create or replace function log_admin_action(p_action text, p_target_type text, p_target_id text, p_target_label text, p_details jsonb default '{}', p_scope text default 'etablissement', p_clinic uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  if p_scope = 'plateforme' then
    if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
    c := p_clinic;
  else
    if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
    c := current_clinic_id();
  end if;
  insert into admin_actions(actor_id, actor_email, scope, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_scope, c, p_action, p_target_type, p_target_id, p_target_label, coalesce(p_details, '{}'));
end $$;
revoke all on function log_admin_action(text, text, text, text, jsonb, text, uuid) from public, anon;
grant execute on function log_admin_action(text, text, text, text, jsonb, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------- profils types (modèles de comptes par métier)
create table if not exists staff_templates (
  code text primary key,
  label text not null,
  category text not null check (category in ('direction','medical','soins','medico_technique','administratif','financier','technique','qualite')),
  role staff_role not null,
  extra_roles staff_role[] not null default '{}',
  profession text,
  head_of_department boolean not null default false,
  nurse_manager boolean not null default false,
  unit_scope boolean not null default false,
  description text not null,
  sort int not null default 0
);
alter table staff_templates enable row level security;
grant select on staff_templates to authenticated;
grant all on staff_templates to service_role;
drop policy if exists staff_templates_read on staff_templates;
create policy staff_templates_read on staff_templates for select using (auth.uid() is not null);

insert into staff_templates(code, label, category, role, extra_roles, profession, head_of_department, nurse_manager, unit_scope, description, sort) values
  ('directeur_general', 'Directeur général', 'direction', 'direction', '{}', null, false, false, false, 'Pilotage de l''établissement : tableaux de bord, rapports, qualité, finances en lecture. Pas d''accès au dossier médical.', 10),
  ('directeur_soins', 'Directeur des soins infirmiers', 'direction', 'infirmier', '{direction}', 'infirmier', false, false, false, 'Soins dans tous les services, plus le pilotage de la direction.', 11),
  ('directeur_medical', 'Directeur médical (président de CME)', 'direction', 'medecin', '{direction,qualite}', 'medecin', false, false, false, 'Médecin, avec le pilotage et la qualité.', 12),
  ('medecin_chef_service', 'Médecin chef de service', 'medical', 'medecin', '{}', 'medecin', true, false, false, 'Médecin désigné chef de son service : tableau de bord du service, recettes du service, équipe.', 20),
  ('medecin_specialiste', 'Médecin spécialiste', 'medical', 'medecin', '{}', 'medecin', false, false, false, 'Consultations, hospitalisation, prescriptions et comptes rendus.', 21),
  ('medecin_generaliste', 'Médecin généraliste', 'medical', 'medecin', '{}', 'medecin', false, false, false, 'Consultations et suivi des patients.', 22),
  ('chirurgien', 'Chirurgien', 'medical', 'medecin', '{}', 'medecin', false, false, false, 'Bloc opératoire, consultations et hospitalisation chirurgicale.', 23),
  ('sage_femme', 'Sage-femme', 'soins', 'infirmier', '{}', 'sage_femme', false, false, true, 'Maternité, consultations prénatales et accouchements, limitée à ses unités.', 30),
  ('major', 'Infirmier major (cadre de santé)', 'soins', 'infirmier', '{}', 'infirmier', false, true, false, 'Encadre l''équipe soignante du service : planning, lits, tableau de bord du service sans les recettes.', 31),
  ('infirmier', 'Infirmier', 'soins', 'infirmier', '{}', 'infirmier', false, false, true, 'Soins et surveillance dans ses unités.', 32),
  ('biologiste', 'Biologiste / technicien de laboratoire', 'medico_technique', 'labo', '{}', 'technicien_labo', false, false, false, 'Laboratoire, validation des résultats, microbiologie.', 40),
  ('radiologue', 'Radiologue / manipulateur', 'medico_technique', 'imagerie', '{}', 'technicien_imagerie', false, false, false, 'Imagerie : demandes, examens et comptes rendus.', 41),
  ('pharmacien', 'Pharmacien hospitalier', 'medico_technique', 'pharmacie', '{achats}', 'pharmacien', false, false, false, 'Pharmacie, stocks, dispensation et commandes.', 42),
  ('daf', 'Directeur administratif et financier', 'financier', 'comptable', '{direction,achats}', null, false, false, false, 'Finances, trésorerie, recouvrement, achats et tableau de bord financier.', 50),
  ('comptable', 'Comptable / contrôleur de gestion', 'financier', 'comptable', '{}', null, false, false, false, 'Comptabilité, coûts et tableau de bord financier.', 51),
  ('caissier', 'Caissier', 'financier', 'caisse', '{}', null, false, false, false, 'Encaissements, factures et caisse.', 52),
  ('agent_facturation', 'Agent de facturation / tiers payant', 'financier', 'caisse', '{}', null, false, false, false, 'Facturation, bordereaux et accords préalables des organismes.', 53),
  ('accueil', 'Agent d''accueil et admissions', 'administratif', 'accueil', '{}', null, false, false, false, 'Accueil, rendez-vous, admissions.', 60),
  ('drh', 'Responsable des ressources humaines', 'administratif', 'rh', '{}', null, false, false, false, 'Personnel, paie, planning et formations.', 61),
  ('achats', 'Responsable des achats et de la logistique', 'administratif', 'achats', '{}', null, false, false, false, 'Commandes, marchés publics, inventaires.', 62),
  ('qualite', 'Responsable qualité et gestion des risques', 'qualite', 'qualite', '{}', null, false, false, false, 'Événements indésirables, audits, hygiène, satisfaction.', 70),
  ('ingenieur_biomedical', 'Ingénieur biomédical', 'technique', 'technique', '{}', null, false, false, false, 'Équipements, maintenance et interventions.', 80),
  ('responsable_si', 'Responsable informatique', 'technique', 'admin', '{}', null, false, false, false, 'Administration de l''établissement : comptes, sécurité, paramètres. Double authentification obligatoire.', 81)
on conflict (code) do update set label = excluded.label, category = excluded.category, role = excluded.role, extra_roles = excluded.extra_roles, profession = excluded.profession,
  head_of_department = excluded.head_of_department, nurse_manager = excluded.nurse_manager, unit_scope = excluded.unit_scope, description = excluded.description, sort = excluded.sort;

-- ---------------------------------------------------------------- administration de l'établissement
-- liste des comptes avec dernière connexion et second facteur (informations du schéma d'authentification)
create or replace function clinic_users() returns table(id uuid, full_name text, email text, phone text, role staff_role, extra_roles staff_role[], department text, department_id uuid,
  active boolean, suspended_reason text, created_at timestamptz, last_sign_in_at timestamptz, mfa boolean, specialty text, profession text, template_code text,
  head_of text, access_reviewed_at timestamptz, license_until date, unit_scope boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.email, p.phone, p.role, p.extra_roles, d.name, p.department_id, p.active, p.suspended_reason, p.created_at, u.last_sign_in_at,
    exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), p.specialty, p.profession, p.template_code,
    (select string_agg(x.name, ', ') from departments x where x.clinic_id = p.clinic_id and (x.head_id = p.id or x.nurse_manager_id = p.id)),
    p.access_reviewed_at, p.license_until, p.unit_scope
  from profiles p left join auth.users u on u.id = p.id left join departments d on d.id = p.department_id
  where p.clinic_id = current_clinic_id() and has_role('admin')
  order by p.active desc, p.full_name
$$;
revoke all on function clinic_users() from public, anon;
grant execute on function clinic_users() to authenticated, service_role;

-- rôle principal, rôles complémentaires, activation : avec garde-fous
create or replace function set_user_access(p_user uuid, p_role staff_role, p_extra staff_role[], p_active boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p profiles; c uuid := current_clinic_id(); admins int; extra staff_role[];
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select * into p from profiles where id = p_user and clinic_id = c for update;
  if p.id is null then raise exception 'Compte introuvable'; end if;
  extra := array(select distinct x from unnest(coalesce(p_extra, '{}')) x where x <> p_role);
  if p_user = auth.uid() and (p_role <> 'admin' or not p_active) then raise exception 'Vous ne pouvez pas retirer vos propres droits d''administrateur'; end if;
  if (p.role = 'admin' or 'admin' = any(p.extra_roles)) and p.active and not (p_active and (p_role = 'admin' or 'admin' = any(extra))) then
    select count(*) into admins from profiles where clinic_id = c and active and (role = 'admin' or 'admin' = any(extra_roles)) and id <> p_user;
    if admins = 0 then raise exception 'Il doit rester au moins un administrateur actif'; end if;
  end if;
  if not p_active and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif de la suspension'; end if;
  update profiles set role = p_role, extra_roles = extra, active = p_active,
    suspended_reason = case when p_active then null else p_reason end,
    suspended_at = case when p_active then null when p.active then now() else p.suspended_at end,
    updated_at = now()
  where id = p_user;
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), c,
    case when p.active and not p_active then 'compte_suspendu' when not p.active and p_active then 'compte_reactive' else 'droits_modifies' end,
    'compte', p_user::text, p.full_name,
    jsonb_build_object('avant', jsonb_build_object('role', p.role, 'complementaires', p.extra_roles, 'actif', p.active),
                       'apres', jsonb_build_object('role', p_role, 'complementaires', extra, 'actif', p_active), 'motif', p_reason));
end $$;
revoke all on function set_user_access(uuid, staff_role, staff_role[], boolean, text) from public, anon;
grant execute on function set_user_access(uuid, staff_role, staff_role[], boolean, text) to authenticated, service_role;

-- application d'un profil type à un compte (rôle, profession, responsabilité de service)
create or replace function apply_staff_template(p_user uuid, p_code text, p_department uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare t staff_templates; c uuid := current_clinic_id(); p profiles;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select * into t from staff_templates where code = p_code;
  if t.code is null then raise exception 'Profil type inconnu'; end if;
  select * into p from profiles where id = p_user and clinic_id = c;
  if p.id is null then raise exception 'Compte introuvable'; end if;
  if p_user = auth.uid() and t.role <> 'admin' and not ('admin' = any(t.extra_roles)) then raise exception 'Vous ne pouvez pas retirer vos propres droits d''administrateur'; end if;
  if (t.head_of_department or t.nurse_manager) and p_department is null and p.department_id is null then raise exception 'Choisissez le service dont la personne aura la responsabilité'; end if;
  if p_department is not null and not exists (select 1 from departments where id = p_department and clinic_id = c) then raise exception 'Service introuvable'; end if;
  update profiles set role = t.role, extra_roles = t.extra_roles, profession = coalesce(t.profession, profession), unit_scope = t.unit_scope,
    department_id = coalesce(p_department, department_id), template_code = t.code, updated_at = now() where id = p_user;
  if t.head_of_department then update departments set head_id = p_user where id = coalesce(p_department, p.department_id); end if;
  if t.nurse_manager then update departments set nurse_manager_id = p_user where id = coalesce(p_department, p.department_id); end if;
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), c, 'profil_type_applique', 'compte', p_user::text, p.full_name,
    jsonb_build_object('profil', t.label, 'service', (select name from departments where id = coalesce(p_department, p.department_id))));
end $$;
revoke all on function apply_staff_template(uuid, text, uuid) from public, anon;
grant execute on function apply_staff_template(uuid, text, uuid) to authenticated, service_role;

-- revue des accès : ce qu'un administrateur doit regarder régulièrement
create or replace function access_review() returns table(id uuid, full_name text, email text, role staff_role, extra_roles staff_role[], motif text, gravite int, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  with u as (
    select p.*, au.last_sign_in_at lsi, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified') mfa, c.mfa_roles, c.is_demo
    from profiles p join clinics c on c.id = p.clinic_id left join auth.users au on au.id = p.id
    where p.clinic_id = current_clinic_id() and p.active and has_role('admin'))
  select id, full_name, email, role, extra_roles, m.motif, m.g, lsi from u, lateral (values
    (case when not is_demo and not mfa and (role = any(mfa_roles) or extra_roles && mfa_roles) then 'Compte à privilèges sans double authentification' end, 3),
    (case when lsi is null and created_at < now() - interval '14 days' then 'Jamais connecté depuis la création (plus de 14 jours)' end, 2),
    (case when lsi < now() - interval '90 days' then 'Aucune connexion depuis plus de 90 jours' end, 2),
    (case when license_until < current_date then 'Autorisation d''exercer expirée' end, 3),
    (case when cardinality(extra_roles) >= 2 then 'Cumule plusieurs rôles complémentaires' end, 1),
    (case when (role = 'admin' or 'admin' = any(extra_roles)) then 'Administrateur de l''établissement' end, 1),
    (case when access_reviewed_at is null or access_reviewed_at < now() - interval '6 months' then 'Accès non revus depuis 6 mois' end, 1)
  ) m(motif, g) where m.motif is not null
  order by m.g desc, full_name
$$;
revoke all on function access_review() from public, anon;
grant execute on function access_review() to authenticated, service_role;

create or replace function mark_access_reviewed(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  update profiles set access_reviewed_at = now() where id = p_user and clinic_id = current_clinic_id() returning full_name into n;
  if n is null then raise exception 'Compte introuvable'; end if;
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), current_clinic_id(), 'acces_revus', 'compte', p_user::text, n);
end $$;
revoke all on function mark_access_reviewed(uuid) from public, anon;
grant execute on function mark_access_reviewed(uuid) to authenticated, service_role;

create or replace function set_security_policy(p_mfa_roles staff_role[], p_require_all boolean, p_idle int) returns void
language plpgsql security definer set search_path = public as $$
declare c clinics;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_idle not between 5 and 240 then raise exception 'Délai d''inactivité entre 5 et 240 minutes'; end if;
  select * into c from clinics where id = current_clinic_id();
  if not ('admin' = any(coalesce(p_mfa_roles, '{}'))) and not p_require_all then raise exception 'La double authentification reste obligatoire pour les administrateurs'; end if;
  update clinics set mfa_roles = coalesce(p_mfa_roles, '{}'), require_mfa = p_require_all, idle_minutes = p_idle, updated_at = now() where id = c.id;
  insert into admin_actions(actor_id, actor_email, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), c.id, 'politique_securite', 'etablissement', c.id::text, c.name,
    jsonb_build_object('avant', jsonb_build_object('roles', c.mfa_roles, 'tous', c.require_mfa, 'inactivite', c.idle_minutes), 'apres', jsonb_build_object('roles', p_mfa_roles, 'tous', p_require_all, 'inactivite', p_idle)));
end $$;
revoke all on function set_security_policy(staff_role[], boolean, int) from public, anon;
grant execute on function set_security_policy(staff_role[], boolean, int) to authenticated, service_role;

-- ---------------------------------------------------------------- console de la plateforme
create table if not exists platform_operator_invites (
  email text primary key check (email = lower(email) and email like '%@%'),
  invited_by uuid,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  accepted_at timestamptz
);
alter table platform_operator_invites enable row level security;
revoke all on platform_operator_invites from anon, authenticated;
grant all on platform_operator_invites to service_role;

-- l'invité qui a activé son compte devient opérateur (son adresse doit correspondre à l'invitation)
create or replace function claim_platform_invite() returns boolean
language plpgsql security definer set search_path = public as $$
declare e text := (select lower(email) from auth.users where id = auth.uid());
begin
  if e is null or not exists (select 1 from platform_operator_invites where email = e and accepted_at is null) then return is_platform_operator(); end if;
  insert into platform_operators(user_id) values (auth.uid()) on conflict do nothing;
  update platform_operator_invites set accepted_at = now() where email = e;
  insert into admin_actions(actor_id, actor_email, scope, action, target_type, target_id, target_label)
  values (auth.uid(), e, 'plateforme', 'operateur_active', 'operateur', auth.uid()::text, e);
  return true;
end $$;
revoke all on function claim_platform_invite() from public, anon;
grant execute on function claim_platform_invite() to authenticated, service_role;

-- invitation d'un opérateur : par un opérateur, ou par le serveur pour le premier compte
create or replace function platform_invite_operator(p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if not (coalesce(auth.role(), 'service_role') = 'service_role' or is_platform_operator()) then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail invalide'; end if;
  insert into platform_operator_invites(email, invited_by) values (e, auth.uid()) on conflict (email) do update set accepted_at = null, created_at = now(), invited_by = excluded.invited_by;
  insert into admin_actions(actor_id, actor_email, scope, action, target_type, target_id, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', 'operateur_invite', 'operateur', e, e);
end $$;
revoke all on function platform_invite_operator(text) from public, anon;
grant execute on function platform_invite_operator(text) to authenticated, service_role;

-- une invitation en attente pour cette adresse ? (page d'activation publique : ne révèle rien d'autre)
create or replace function platform_invite_pending(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_operator_invites where email = lower(trim(p_email)) and accepted_at is null and created_at > now() - interval '14 days')
$$;
revoke all on function platform_invite_pending(text) from public, anon, authenticated;
grant execute on function platform_invite_pending(text) to service_role;

create or replace function platform_mark_invite_sent(p_email text) returns void
language sql security definer set search_path = public as $$
  update platform_operator_invites set sent_at = now() where email = lower(trim(p_email))
$$;
revoke all on function platform_mark_invite_sent(text) from public, anon, authenticated;
grant execute on function platform_mark_invite_sent(text) to service_role;

create or replace function platform_operators_list() returns table(user_id uuid, email text, since timestamptz, last_sign_in_at timestamptz, mfa boolean, pending boolean)
language sql stable security definer set search_path = public as $$
  select o.user_id, u.email, o.created_at, u.last_sign_in_at, exists (select 1 from auth.mfa_factors f where f.user_id = o.user_id and f.status = 'verified'), false
  from platform_operators o join auth.users u on u.id = o.user_id where is_platform_operator()
  union all
  select null, i.email, i.created_at, null, false, true from platform_operator_invites i where i.accepted_at is null and is_platform_operator()
  order by 6, 2
$$;
revoke all on function platform_operators_list() from public, anon;
grant execute on function platform_operators_list() to authenticated, service_role;

create or replace function platform_remove_operator(p_user uuid, p_email text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if p_user is null then
    delete from platform_operator_invites where email = lower(p_email) and accepted_at is null;
  else
    if p_user = auth.uid() then raise exception 'Vous ne pouvez pas retirer votre propre accès'; end if;
    if (select count(*) from platform_operators) <= 1 then raise exception 'Il doit rester au moins un opérateur'; end if;
    delete from platform_operators where user_id = p_user;
  end if;
  insert into admin_actions(actor_id, actor_email, scope, action, target_type, target_id, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', 'operateur_retire', 'operateur', coalesce(p_user::text, p_email), coalesce((select email from auth.users where id = p_user), p_email));
end $$;
revoke all on function platform_remove_operator(uuid, text) from public, anon;
grant execute on function platform_remove_operator(uuid, text) to authenticated, service_role;

create or replace function platform_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  return jsonb_build_object(
    'etablissements', (select count(*) from clinics),
    'etablissements_suspendus', (select count(*) from clinics where suspended_at is not null),
    'demonstration', (select count(*) from clinics where is_demo),
    'comptes', (select count(*) from profiles),
    'comptes_actifs', (select count(*) from profiles where active),
    'connectes_30j', (select count(*) from profiles p join auth.users u on u.id = p.id where p.active and u.last_sign_in_at > now() - interval '30 days'),
    'avec_mfa', (select count(*) from profiles p where p.active and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')),
    'admins_sans_mfa', (select count(*) from profiles p join clinics c on c.id = p.clinic_id where p.active and not c.is_demo and (p.role = 'admin' or 'admin' = any(p.extra_roles))
                          and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')),
    'patients', (select count(*) from patients),
    'inscriptions_ouvertes', (select registration_open from platform_settings limit 1),
    'operateurs', (select count(*) from platform_operators),
    'incidents_ouverts', (select count(*) from platform_incidents where resolved_at is null),
    'actions_7j', (select count(*) from admin_actions where at > now() - interval '7 days'),
    'par_role', (select coalesce(jsonb_object_agg(role, n), '{}') from (select role, count(*) n from profiles where active group by role) x));
end $$;
revoke all on function platform_overview() from public, anon;
grant execute on function platform_overview() to authenticated, service_role;

create or replace function platform_clinics() returns table(id uuid, name text, region text, facility_level text, is_demo boolean, created_at timestamptz, suspended_at timestamptz, suspended_reason text,
  comptes bigint, admins bigint, patients bigint, derniere_activite timestamptz, require_mfa boolean, mfa_roles staff_role[])
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.region, c.facility_level, c.is_demo, c.created_at, c.suspended_at, c.suspended_reason,
    (select count(*) from profiles p where p.clinic_id = c.id and p.active),
    (select count(*) from profiles p where p.clinic_id = c.id and p.active and (p.role = 'admin' or 'admin' = any(p.extra_roles))),
    (select count(*) from patients x where x.clinic_id = c.id),
    (select max(u.last_sign_in_at) from profiles p join auth.users u on u.id = p.id where p.clinic_id = c.id),
    c.require_mfa, c.mfa_roles
  from clinics c where is_platform_operator() order by c.is_demo, c.name
$$;
revoke all on function platform_clinics() from public, anon;
grant execute on function platform_clinics() to authenticated, service_role;

create or replace function platform_users(p_search text default null, p_clinic uuid default null) returns table(id uuid, full_name text, email text, role staff_role, extra_roles staff_role[],
  clinic_id uuid, clinic text, active boolean, suspended_reason text, created_at timestamptz, last_sign_in_at timestamptz, mfa boolean, banned_until timestamptz, operator boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.email, p.role, p.extra_roles, p.clinic_id, c.name, p.active, p.suspended_reason, p.created_at, u.last_sign_in_at,
    exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified'), u.banned_until, exists (select 1 from platform_operators o where o.user_id = p.id)
  from profiles p join clinics c on c.id = p.clinic_id left join auth.users u on u.id = p.id
  where is_platform_operator() and (p_clinic is null or p.clinic_id = p_clinic)
    and (coalesce(p_search, '') = '' or p.full_name ilike '%' || p_search || '%' or p.email ilike '%' || p_search || '%')
  order by c.name, p.full_name limit 500
$$;
revoke all on function platform_users(text, uuid) from public, anon;
grant execute on function platform_users(text, uuid) to authenticated, service_role;

create or replace function platform_set_clinic_suspension(p_clinic uuid, p_suspend boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c clinics;
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if p_suspend and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif de la suspension'; end if;
  update clinics set suspended_at = case when p_suspend then now() end, suspended_reason = case when p_suspend then p_reason end, updated_at = now() where id = p_clinic returning * into c;
  if c.id is null then raise exception 'Établissement introuvable'; end if;
  insert into admin_actions(actor_id, actor_email, scope, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', c.id, case when p_suspend then 'etablissement_suspendu' else 'etablissement_reactive' end,
    'etablissement', c.id::text, c.name, jsonb_build_object('motif', p_reason));
end $$;
revoke all on function platform_set_clinic_suspension(uuid, boolean, text) from public, anon;
grant execute on function platform_set_clinic_suspension(uuid, boolean, text) to authenticated, service_role;

create or replace function platform_set_registration(p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  update platform_settings set registration_open = p_open, updated_at = now();
  insert into admin_actions(actor_id, actor_email, scope, action, target_type, target_label)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', case when p_open then 'inscriptions_ouvertes' else 'inscriptions_fermees' end, 'plateforme', 'Inscriptions');
end $$;
revoke all on function platform_set_registration(boolean) from public, anon;
grant execute on function platform_set_registration(boolean) to authenticated, service_role;

-- un opérateur suspend ou réactive n'importe quel compte (les sessions sont coupées côté serveur avec la clé de service)
create or replace function platform_set_user_active(p_user uuid, p_active boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if not is_platform_operator() then raise exception 'Réservé aux opérateurs de la plateforme'; end if;
  if p_user = auth.uid() then raise exception 'Vous ne pouvez pas suspendre votre propre compte'; end if;
  if not p_active and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif de la suspension'; end if;
  update profiles set active = p_active, suspended_reason = case when p_active then null else p_reason end, suspended_at = case when p_active then null else now() end, updated_at = now()
    where id = p_user returning * into p;
  if p.id is null then raise exception 'Compte introuvable'; end if;
  insert into admin_actions(actor_id, actor_email, scope, clinic_id, action, target_type, target_id, target_label, details)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), 'plateforme', p.clinic_id, case when p_active then 'compte_reactive' else 'compte_suspendu' end,
    'compte', p.id::text, p.full_name, jsonb_build_object('motif', p_reason));
end $$;
revoke all on function platform_set_user_active(uuid, boolean, text) from public, anon;
grant execute on function platform_set_user_active(uuid, boolean, text) to authenticated, service_role;

-- ---------------------------------------------------------------- liens d'activation (invitation et réinitialisation d'accès)
-- Le lien contient un code aléatoire à usage unique ; seule son empreinte est conservée. Il ne passe pas par la
-- messagerie de Supabase : l'administrateur le transmet (WhatsApp, SMS, e-mail) et la personne choisit son mot de passe.
create table if not exists account_activations (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  email text not null,
  user_id uuid,
  kind text not null check (kind in ('operateur', 'personnel')),
  clinic_id uuid references clinics(id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists account_activations_email on account_activations(lower(email));
alter table account_activations enable row level security;
revoke all on account_activations from anon, authenticated;
grant all on account_activations to service_role;

-- premier opérateur : à exécuter une fois par l'éditeur SQL, avec l'empreinte SHA-256 du code transmis à la personne
create or replace function bootstrap_platform_operator(p_email text, p_code_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(p_email));
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(p_code_hash) <> 64 then raise exception 'Paramètres invalides'; end if;
  insert into platform_operator_invites(email) values (e) on conflict (email) do update set accepted_at = null, created_at = now();
  update account_activations set used_at = now() where lower(email) = e and kind = 'operateur' and used_at is null;
  insert into account_activations(code_hash, email, kind, expires_at) values (p_code_hash, e, 'operateur', now() + interval '72 hours');
  insert into admin_actions(scope, action, target_type, target_id, target_label, actor_email) values ('plateforme', 'operateur_invite', 'operateur', e, e, 'éditeur SQL');
  return 'invitation enregistrée pour ' || e;
end $$;
revoke all on function bootstrap_platform_operator(text, text) from public, anon, authenticated;
grant execute on function bootstrap_platform_operator(text, text) to service_role;
