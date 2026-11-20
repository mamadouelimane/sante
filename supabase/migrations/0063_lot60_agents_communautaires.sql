-- Lot 60 : application hors ligne des agents de santé communautaires (ASC, relais, bajenu gox).
-- L'agent n'a pas de compte : son téléphone est appairé par un code d'activation (seule l'empreinte
-- est conservée). Il télécharge sa feuille de route (visites à domicile qui lui sont confiées, sans
-- diagnostic), enregistre ménages et visites sans réseau (prise en charge communautaire : fièvre/TDR,
-- diarrhée, toux, PB, signes de danger, grossesse, nouveau-né) et synchronise au retour du réseau.

create table if not exists community_agents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(name) between 2 and 120),
  phone text,
  zone text not null check (length(zone) between 2 and 120),     -- village, quartier, aire de responsabilité
  kind text not null default 'asc' check (kind in ('asc', 'relais', 'bajenu_gox', 'matrone', 'autre')),
  key_hash text unique,
  active boolean not null default true,
  last_sync_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists community_households (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  agent_id uuid not null references community_agents(id) on delete restrict,
  uid text not null unique,                       -- identifiant créé sur le téléphone (synchronisation idempotente)
  head_name text not null check (length(head_name) between 2 and 120),
  locality text not null check (length(locality) between 2 and 120),
  phone text,
  members integer not null check (members between 1 and 80),
  under5 integer not null default 0 check (under5 between 0 and 40),
  pregnant integer not null default 0 check (pregnant between 0 and 10),
  lat numeric check (lat is null or lat between -90 and 90),
  lng numeric check (lng is null or lng between -180 and 180),
  registered_at timestamptz not null,
  synced_at timestamptz not null default now()
);
create index if not exists community_households_agent on community_households(clinic_id, agent_id);

create table if not exists community_visits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  agent_id uuid not null references community_agents(id) on delete restrict,
  uid text not null unique,
  household_id uuid references community_households(id) on delete set null,
  tracing_id uuid references tracing_actions(id) on delete set null,
  kind text not null check (kind in ('enfant_malade', 'grossesse', 'nouveau_ne', 'relance', 'menage')),
  person_name text,
  age_months integer check (age_months is null or age_months between 0 and 1500),
  sex text check (sex is null or sex in ('M', 'F')),
  data jsonb not null default '{}',                -- constats (fièvre, TDR, PB, signes de danger…)
  classification text,                             -- conclusion calculée sur le téléphone
  treatment text,
  referred boolean not null default false,
  referral_reason text,
  referral_status text check (referral_status in ('attendue', 'arrivee', 'non_venue')),
  referral_closed_by uuid references profiles(id) on delete set null,
  referral_closed_at timestamptz,
  visit_at timestamptz not null,
  synced_at timestamptz not null default now(),
  check (not referred or (referral_reason is not null and referral_status is not null))
);
create index if not exists community_visits_clinic on community_visits(clinic_id, visit_at desc);
create index if not exists community_visits_ref on community_visits(clinic_id) where referred and referral_status = 'attendue';

alter table tracing_actions add column if not exists agent_id uuid references community_agents(id) on delete set null;

do $$ declare t text; begin
  foreach t in array array['community_agents','community_households','community_visits'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy community_agents_select on community_agents for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil', 'direction'));
create policy community_households_select on community_households for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction'));
create policy community_visits_select on community_visits for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction'));
-- l'empreinte de la clé n'est jamais lisible côté navigateur
revoke select on community_agents from authenticated;
grant select (id, clinic_id, name, phone, zone, kind, active, last_sync_at, created_by, created_at) on community_agents to authenticated;

create or replace function save_agent(p_id uuid, p_name text, p_phone text, p_zone text, p_kind text, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants responsables du suivi communautaire'; end if;
  if p_id is null then
    insert into community_agents(clinic_id, name, phone, zone, kind) values (current_clinic_id(), trim(p_name), nullif(trim(p_phone), ''), trim(p_zone), coalesce(p_kind, 'asc'))
    returning id into v;
  else
    update community_agents set name = trim(p_name), phone = nullif(trim(p_phone), ''), zone = trim(p_zone), kind = coalesce(p_kind, kind),
           active = coalesce(p_active, active), key_hash = case when coalesce(p_active, active) then key_hash end
     where id = p_id and clinic_id = current_clinic_id() returning id into v;
    if v is null then raise exception 'Agent introuvable'; end if;
  end if;
  return v;
end $$;

create or replace function set_agent_key(p_agent uuid, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants responsables du suivi communautaire'; end if;
  update community_agents set key_hash = p_hash where id = p_agent and clinic_id = current_clinic_id() and active;
  if not found then raise exception 'Agent introuvable ou désactivé'; end if;
end $$;

create or replace function agents_paired() returns table(id uuid)
language sql stable security definer set search_path = public as $$
  select a.id from community_agents a where a.clinic_id = current_clinic_id() and a.key_hash is not null and has_role('admin', 'medecin', 'infirmier', 'accueil', 'direction')
$$;

-- une visite à domicile planifiée est confiée à un agent
create or replace function assign_visit(p_tracing uuid, p_agent uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Accès refusé'; end if;
  if p_agent is not null and not exists (select 1 from community_agents where id = p_agent and clinic_id = current_clinic_id() and active) then
    raise exception 'Agent introuvable ou désactivé';
  end if;
  update tracing_actions set agent_id = p_agent, agent_name = (select name from community_agents where id = p_agent)
   where id = p_tracing and clinic_id = current_clinic_id() and status = 'planifiee' and method = 'visite_domicile';
  if not found then raise exception 'Visite introuvable ou déjà faite'; end if;
end $$;

-- feuille de route de l'agent (serveur seulement) : identité, adresse et téléphone, jamais le motif médical
create or replace function agent_roadmap(p_agent uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a community_agents;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into a from community_agents where id = p_agent and active;
  if a.id is null then raise exception 'Agent inactif'; end if;
  return jsonb_build_object(
    'agent', jsonb_build_object('name', a.name, 'zone', a.zone, 'clinic', (select name from clinics where id = a.clinic_id)),
    'visits', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'planned_on', t.planned_on, 'name', p.first_name || ' ' || p.last_name,
                         'sex', p.sex, 'address', p.address, 'phone', p.phone) order by t.planned_on nulls last)
                       from tracing_actions t join patients p on p.id = t.patient_id
                      where t.agent_id = a.id and t.status = 'planifiee'), '[]'::jsonb),
    'at', now());
end $$;

-- synchronisation (serveur seulement) : ménages, visites, comptes rendus de visites confiées ; idempotent par uid
create or replace function agent_sync(p_agent uuid, p_households jsonb, p_visits jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a community_agents; h jsonb; v jsonb; acc text[] := '{}'; rej jsonb := '[]'; v_hh uuid; v_tr uuid; v_id uuid; u uuid; v_ref boolean; v_out text;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into a from community_agents where id = p_agent and active;
  if a.id is null then raise exception 'Agent inactif'; end if;
  for h in select * from jsonb_array_elements(coalesce(p_households, '[]')) loop
    begin
      insert into community_households(clinic_id, agent_id, uid, head_name, locality, phone, members, under5, pregnant, lat, lng, registered_at)
      values (a.clinic_id, a.id, h->>'uid', trim(h->>'head_name'), trim(h->>'locality'), nullif(trim(h->>'phone'), ''), (h->>'members')::int,
              coalesce((h->>'under5')::int, 0), coalesce((h->>'pregnant')::int, 0), (h->>'lat')::numeric, (h->>'lng')::numeric,
              least(coalesce((h->>'at')::timestamptz, now()), now()))
      on conflict (uid) do nothing;
      acc := acc || (h->>'uid');
    exception when others then rej := rej || jsonb_build_object('uid', h->>'uid', 'error', sqlerrm);
    end;
  end loop;
  for v in select * from jsonb_array_elements(coalesce(p_visits, '[]')) loop
    begin
      if exists (select 1 from community_visits where uid = v->>'uid') then acc := acc || (v->>'uid'); continue; end if;
      select id into v_hh from community_households where uid = v->>'household_uid' and agent_id = a.id;
      v_tr := null;
      if v->>'tracing_id' is not null then
        select id into v_tr from tracing_actions where id = (v->>'tracing_id')::uuid and agent_id = a.id and status = 'planifiee';
        if v_tr is null then raise exception 'Visite confiée introuvable ou déjà close'; end if;
      end if;
      v_ref := coalesce((v->>'referred')::boolean, false);
      insert into community_visits(clinic_id, agent_id, uid, household_id, tracing_id, kind, person_name, age_months, sex, data, classification, treatment,
                                   referred, referral_reason, referral_status, visit_at)
      values (a.clinic_id, a.id, v->>'uid', v_hh, v_tr, v->>'kind', nullif(trim(v->>'person_name'), ''), (v->>'age_months')::int, nullif(v->>'sex', ''),
              coalesce(v->'data', '{}'), nullif(v->>'classification', ''), nullif(v->>'treatment', ''), v_ref,
              case when v_ref then coalesce(nullif(trim(v->>'referral_reason'), ''), 'Signe de danger') end, case when v_ref then 'attendue' end,
              least(coalesce((v->>'at')::timestamptz, now()), now()))
      returning id into v_id;
      if v_tr is not null then
        v_out := v->>'outcome';
        if v_out not in ('joint_revient', 'rdv_pris', 'absent_domicile', 'adresse_introuvable', 'refus', 'decede', 'demenage', 'autre') then v_out := 'autre'; end if;
        update tracing_actions set status = 'faite', outcome = v_out, done_at = least(coalesce((v->>'at')::timestamptz, now()), now()),
               notes = concat_ws(' — ', notes, nullif(trim(v->>'notes'), ''), 'Compte rendu de ' || a.name)
         where id = v_tr;
      end if;
      if v_ref then
        for u in select id from profiles where clinic_id = a.clinic_id and active and role in ('infirmier', 'medecin', 'admin') loop
          insert into notifications(clinic_id, user_id, level, title, body, link)
          values (a.clinic_id, u, 'critical', 'Référence communautaire : patient attendu',
                  coalesce(v->>'person_name', 'Patient') || ' — ' || coalesce(v->>'referral_reason', 'signe de danger') || ' (' || a.name || ', ' || a.zone || ')',
                  '/suivi-communautaire/agents?vue=references');
        end loop;
      end if;
      acc := acc || (v->>'uid');
    exception when others then rej := rej || jsonb_build_object('uid', v->>'uid', 'error', sqlerrm);
    end;
  end loop;
  update community_agents set last_sync_at = now() where id = a.id;
  return jsonb_build_object('accepted', to_jsonb(acc), 'rejected', rej);
end $$;

-- accueil de la référence au centre de santé
create or replace function close_referral(p_visit uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if p_status not in ('arrivee', 'non_venue') then raise exception 'Statut inconnu'; end if;
  update community_visits set referral_status = p_status, referral_closed_by = auth.uid(), referral_closed_at = now()
   where id = p_visit and clinic_id = current_clinic_id() and referred and referral_status = 'attendue';
  if not found then raise exception 'Référence introuvable ou déjà close'; end if;
end $$;

-- activité communautaire (période) pour le pilotage
create or replace function community_activity(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when has_role('admin', 'medecin', 'infirmier', 'direction') then jsonb_build_object(
    'agents_actifs', (select count(*) from community_agents where clinic_id = current_clinic_id() and active),
    'menages', (select count(*) from community_households where clinic_id = current_clinic_id() and registered_at::date between p_from and p_to),
    'visites', (select count(*) from community_visits where clinic_id = current_clinic_id() and visit_at::date between p_from and p_to),
    'enfants_malades', (select count(*) from community_visits where clinic_id = current_clinic_id() and kind = 'enfant_malade' and visit_at::date between p_from and p_to),
    'tdr_positifs', (select count(*) from community_visits where clinic_id = current_clinic_id() and data->>'tdr' = 'positif' and visit_at::date between p_from and p_to),
    'references', (select count(*) from community_visits where clinic_id = current_clinic_id() and referred and visit_at::date between p_from and p_to),
    'references_arrivees', (select count(*) from community_visits where clinic_id = current_clinic_id() and referral_status = 'arrivee' and visit_at::date between p_from and p_to),
    'relances_faites', (select count(*) from community_visits where clinic_id = current_clinic_id() and tracing_id is not null and visit_at::date between p_from and p_to))
  else null end
$$;

revoke all on function save_agent(uuid, text, text, text, text, boolean), set_agent_key(uuid, text), agents_paired(), assign_visit(uuid, uuid),
  agent_roadmap(uuid), agent_sync(uuid, jsonb, jsonb), close_referral(uuid, text), community_activity(date, date) from public, anon;
grant execute on function save_agent(uuid, text, text, text, text, boolean), set_agent_key(uuid, text), agents_paired(), assign_visit(uuid, uuid),
  close_referral(uuid, text), community_activity(date, date) to authenticated, service_role;
revoke all on function agent_roadmap(uuid), agent_sync(uuid, jsonb, jsonb) from authenticated;
grant execute on function agent_roadmap(uuid), agent_sync(uuid, jsonb, jsonb) to service_role;
