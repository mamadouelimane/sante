-- Lot 136 : cloisonnement par service et espaces de travail.
--   - Politique d'établissement : aucun / avertir / bloquer. En « avertir », chaque consultation d'un dossier hors du
--     périmètre de l'agent est enregistrée et signalée, sans rien bloquer ; en « bloquer », médecins et infirmiers ne
--     voient que les patients de leurs unités et de leur service (bris de glace motivé pour le reste).
--   - Périmètre élargi au service (département) : patients hospitalisés dans les unités du service, vus en consultation
--     dans le service sur 7 jours, ou attendus en rendez-vous avec un médecin du service.
--   - Espaces de travail : chaque agent a un ou plusieurs espaces (accueil, urgences, consultation…) et un style
--     d'interface (Gravity, Expanse, Epic) ; l'établissement fixe le style par défaut.

alter table clinics add column if not exists scope_mode text not null default 'avertir' check (scope_mode in ('aucun', 'avertir', 'bloquer'));
alter table clinics add column if not exists scope_since timestamptz not null default now();
alter table clinics add column if not exists ui_style text not null default 'gravity' check (ui_style in ('gravity', 'expanse', 'epic'));
alter table profiles add column if not exists workspaces text[] not null default '{}';
alter table profiles add column if not exists ui_style text check (ui_style in ('gravity', 'expanse', 'epic'));
alter table access_log add column if not exists out_of_scope boolean not null default false;
create index if not exists access_log_out_of_scope on access_log(clinic_id, at desc) where out_of_scope;

-- Unités du périmètre d'un agent : ses unités + celles de son service.
create or replace function policy_scope_wards(p_user uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(p.ward_ids, '{}') || coalesce((select array_agg(w.id) from wards w where w.department_id = p.department_id and p.department_id is not null), '{}')
  from profiles p where p.id = p_user
$$;

-- Unités imposées à l'utilisateur connecté (null = tout l'établissement) : périmètre volontaire (lot 25) ou politique « bloquer ».
create or replace function staff_scope_wards() returns uuid[]
language sql stable security definer set search_path = public as $$
  select case when p.role in ('admin', 'direction') then null
              when p.unit_scope then policy_scope_wards(p.id)
              when c.scope_mode = 'bloquer' and p.role in ('medecin', 'infirmier') then policy_scope_wards(p.id)
         end
  from profiles p join clinics c on c.id = p.clinic_id where p.id = auth.uid();
$$;

-- Le patient relève-t-il du périmètre d'un agent ?
create or replace function patient_in_scope_of(p_user uuid, p_patient uuid) returns boolean
language sql stable security definer set search_path = public as $$
  with me as (select p.id, p.department_id, policy_scope_wards(p.id) as wards from profiles p where p.id = p_user)
  select exists (select 1 from admissions a, me where a.patient_id = p_patient and a.status = 'en_cours'
                   and (a.ward_id = any(me.wards) or a.doctor_id = me.id))
      or exists (select 1 from er_visits e where e.patient_id = p_patient and e.status <> 'sorti')
      or exists (select 1 from opd_visits v, me where v.patient_id = p_patient and v.visit_date >= current_date - 7
                   and (v.doctor_id = me.id or (me.department_id is not null and v.department_id = me.department_id)))
      or exists (select 1 from appointments r join profiles d on d.id = r.doctor_id, me where r.patient_id = p_patient
                   and r.start_at >= current_date - 1 and r.start_at < current_date + 8
                   and (r.doctor_id = me.id or (me.department_id is not null and d.department_id = me.department_id)))
      or exists (select 1 from surgeries s, me where s.patient_id = p_patient and s.status in ('programmee', 'en_cours')
                   and (s.surgeon_id = me.id))
$$;

create or replace function patient_in_scope(p_patient uuid) returns boolean
language sql stable security definer set search_path = public as $$ select patient_in_scope_of(auth.uid(), p_patient) $$;

-- Journal d'accès : signale la consultation d'un dossier hors périmètre (modes avertir et bloquer).
create or replace function log_access(p_patient uuid, p_resource text, p_resource_id text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id(); v_out boolean := false; v_mode text; v_role text;
begin
  if v_clinic is null or auth.uid() is null then return; end if;
  if exists (select 1 from access_log where user_id = auth.uid() and patient_id is not distinct from p_patient
             and resource = p_resource and resource_id is not distinct from p_resource_id and not emergency
             and at > now() - interval '10 minutes') then return; end if;
  select c.scope_mode, p.role into v_mode, v_role from clinics c join profiles p on p.clinic_id = c.id where c.id = v_clinic and p.id = auth.uid();
  if p_patient is not null and v_mode <> 'aucun' and v_role in ('medecin', 'infirmier')
     and not patient_in_scope_of(auth.uid(), p_patient)
     and not exists (select 1 from access_log where user_id = auth.uid() and patient_id = p_patient and emergency and at > now() - interval '4 hours') then
    v_out := true;
  end if;
  insert into access_log(clinic_id, user_id, patient_id, resource, resource_id, out_of_scope)
    values (v_clinic, auth.uid(), p_patient, p_resource, p_resource_id, v_out);
end $$;

-- Pilotage du cloisonnement : agents sans rattachement, accès hors périmètre par agent.
create or replace function scope_report(p_days integer default 14)
returns table(user_id uuid, full_name text, role text, department text, wards integer, out_of_scope bigint, patients bigint, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role::text, d.name, cardinality(policy_scope_wards(p.id)),
         count(l.id) filter (where l.out_of_scope), count(distinct l.patient_id) filter (where l.out_of_scope), max(l.at) filter (where l.out_of_scope)
  from profiles p left join departments d on d.id = p.department_id
  left join access_log l on l.user_id = p.id and l.at > now() - make_interval(days => p_days)
  where p.clinic_id = current_clinic_id() and p.active and p.role in ('medecin', 'infirmier') and has_role('admin', 'direction', 'qualite')
  group by p.id, p.full_name, p.role, d.name
  order by count(l.id) filter (where l.out_of_scope) desc, p.full_name
$$;

create or replace function set_scope_mode(p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_mode not in ('aucun', 'avertir', 'bloquer') then raise exception 'Mode invalide'; end if;
  update clinics set scope_mode = p_mode, scope_since = now() where id = current_clinic_id() and scope_mode <> p_mode;
end $$;

revoke all on function policy_scope_wards(uuid), patient_in_scope_of(uuid, uuid), scope_report(integer), set_scope_mode(text) from public, anon;
grant execute on function policy_scope_wards(uuid), patient_in_scope_of(uuid, uuid), scope_report(integer), set_scope_mode(text) to authenticated;
