-- Lot 142 : gouvernance des alertes (lutte contre la lassitude d'alerte).
-- 1. L'auteur d'un geste n'est pas alerté de son propre geste.
-- 2. Une alerte sur un patient va d'abord aux soignants dont le patient relève (unité, médecin, consultation, rendez-vous) ;
--    s'il n'y en a aucun, à tous les agents du rôle, comme avant (une alerte n'est jamais perdue).
-- 3. Même alerte, même patient, même agent, encore en attente depuis moins de 30 minutes : pas de doublon.
-- 4. Niveau réglable par type d'alerte (préfixe du titre), par établissement : information, attention, critique, ou coupée.

create table if not exists alert_rules (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid references clinics(id) on delete cascade,  -- null = réglage par défaut proposé à tous les établissements
  title_prefix text not null check (length(title_prefix) between 3 and 120),
  level text not null check (level in ('info', 'warn', 'critical', 'off')),
  note text,
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create unique index if not exists alert_rules_uniq on alert_rules(coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), title_prefix);
alter table alert_rules enable row level security;
drop policy if exists alert_rules_select on alert_rules;
create policy alert_rules_select on alert_rules for select using (clinic_id is null or clinic_id = current_clinic_id());
revoke insert, update, delete on alert_rules from anon, authenticated;
grant select on alert_rules to authenticated;

-- réglages par défaut : alertes utiles mais qui ne demandent pas d'agir dans la minute
insert into alert_rules(clinic_id, title_prefix, level, note) values
  (null, 'Examen spécialisé : situation urgente', 'warn', 'Saisie par le soignant qui examine le patient : il est déjà au courant.'),
  (null, 'Seuil d''alerte atteint', 'warn', 'Surveillance épidémiologique : à analyser dans la journée ; le seuil épidémique reste critique.'),
  (null, 'Effet indésirable grave déclaré', 'warn', 'Pharmacovigilance : la déclaration est faite, l''analyse suit.'),
  (null, 'Stérilisation : patient exposé à un cycle rappelé', 'warn', 'Suivi du patient exposé, sans urgence vitale immédiate.')
on conflict do nothing;

-- niveau effectif : règle de l'établissement, sinon règle par défaut, sinon niveau demandé ; le préfixe le plus long l'emporte
create or replace function alert_level(p_clinic uuid, p_title text, p_level text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select r.level from alert_rules r
                   where (r.clinic_id = p_clinic or r.clinic_id is null) and p_title like r.title_prefix || '%'
                   order by (r.clinic_id is not null) desc, length(r.title_prefix) desc limit 1), p_level)
$$;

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
    if exists (select 1 from notifications where user_id = u and title = p_title and patient_id is not distinct from p_patient
               and acknowledged_at is null and read_at is null and created_at > now() - interval '30 minutes') then continue; end if;
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id) values (p_clinic, u, v_level, p_title, p_body, p_link, p_patient);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function notify_staff(uuid, staff_role[], text, text, text, text, uuid, uuid) from public, anon, authenticated;

-- réglage par l'administration
create or replace function set_alert_rule(p_prefix text, p_level text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_clinic uuid := current_clinic_id();
begin
  if not has_role('admin') then raise exception 'Réservé à l''administration'; end if;
  if p_level = 'defaut' then delete from alert_rules where clinic_id = v_clinic and title_prefix = p_prefix; return; end if;
  if p_level not in ('info', 'warn', 'critical', 'off') then raise exception 'Niveau invalide'; end if;
  insert into alert_rules(clinic_id, title_prefix, level, note, updated_by) values (v_clinic, p_prefix, p_level, nullif(trim(p_note), ''), auth.uid())
  on conflict (coalesce(clinic_id, '00000000-0000-0000-0000-000000000000'::uuid), title_prefix)
  do update set level = excluded.level, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end $$;
grant execute on function set_alert_rule(text, text, text) to authenticated;

-- volume par type d'alerte (titre sans numéros), pour régler les niveaux en connaissance de cause
create or replace function alert_volume(p_days integer default 30) returns table(kind text, level text, total bigint, recipients bigint, per_patient numeric, acked_pct numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction', 'qualite') then raise exception 'Réservé à la direction, à la qualité et à l''administration'; end if;
  return query
  select trim(regexp_replace(n.title, '\s*(n°\s*)?[0-9][0-9A-Z./-]*.*$', '')) as kind, n.level, count(*), count(distinct n.user_id),
         round(count(*)::numeric / greatest(count(distinct n.patient_id), 1), 1),
         round(100.0 * count(*) filter (where n.acknowledged_at is not null or n.read_at is not null) / count(*), 0)
  from notifications n
  where n.clinic_id = current_clinic_id() and n.created_at >= now() - make_interval(days => greatest(1, least(p_days, 366)))
  group by 1, 2 order by count(*) desc limit 300;
end $$;
grant execute on function alert_volume(integer) to authenticated;
