-- Lot 62 : ambulances et régulation des appels d'urgence (SAMU / centre de régulation de l'établissement).
-- Un appel est pris (qui, où, quoi), régulé par priorité (P0 détresse vitale à P3 conseil), une ambulance
-- disponible est engagée, l'équipage signale ses étapes et sa position ; à l'arrivée, la venue aux urgences
-- est créée avec le niveau de tri, sans ressaisie.

create table if not exists ambulances (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  call_sign text not null check (length(call_sign) between 2 and 20),
  plate text,
  kind text not null default 'secours' check (kind in ('medicalisee', 'secours', 'transport')),
  crew text,
  status text not null default 'disponible' check (status in ('disponible', 'engagee', 'indisponible')),
  lat numeric check (lat is null or lat between -90 and 90),
  lng numeric check (lng is null or lng between -180 and 180),
  position_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, call_sign)
);

create table if not exists emergency_calls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number integer not null,
  received_at timestamptz not null default now(),
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  caller_name text,
  caller_phone text,
  address text not null check (length(address) between 3 and 300),
  lat numeric check (lat is null or lat between -90 and 90),
  lng numeric check (lng is null or lng between -180 and 180),
  complaint text not null check (length(complaint) between 3 and 500),
  victims integer not null default 1 check (victims between 1 and 200),
  patient_name text,
  age_years integer check (age_years is null or age_years between 0 and 120),
  sex text check (sex is null or sex in ('M', 'F')),
  priority text check (priority in ('P0', 'P1', 'P2', 'P3')),
  decision text check (decision in ('ambulance', 'conseil', 'orientation', 'transfert')),
  advice text,
  regulated_by uuid references profiles(id) on delete set null,
  regulated_at timestamptz,
  ambulance_id uuid references ambulances(id) on delete set null,
  dispatched_at timestamptz,
  on_scene_at timestamptz,
  transport_at timestamptz,
  arrived_at timestamptz,
  closed_at timestamptz,
  status text not null default 'recu' check (status in ('recu', 'regule', 'engage', 'sur_place', 'transport', 'arrive', 'clos', 'annule')),
  outcome text check (outcome in ('conseil_donne', 'soigne_sur_place', 'refus_transport', 'decede', 'fausse_alerte', 'transfere_ailleurs', 'arrive_urgences')),
  er_visit_id uuid references er_visits(id) on delete set null,
  notes text,
  unique (clinic_id, number)
);
create index if not exists emergency_calls_open on emergency_calls(clinic_id, received_at desc) where status not in ('arrive', 'clos', 'annule');

do $$ declare t text; begin
  foreach t in array array['ambulances','emergency_calls'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy ambulances_select on ambulances for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil', 'direction', 'technique'));
create policy emergency_calls_select on emergency_calls for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil', 'direction'));

create or replace function samu_guard() returns void language plpgsql stable as $$
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Réservé à la régulation (médecins, infirmiers, permanenciers)'; end if;
end $$;

-- ---------------------------------------------------------------- flotte
create or replace function save_ambulance(p_id uuid, p_call_sign text, p_plate text, p_kind text, p_crew text, p_status text, p_active boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; a ambulances;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil', 'technique') then raise exception 'Droits insuffisants'; end if;
  if p_id is null then
    insert into ambulances(clinic_id, call_sign, plate, kind, crew) values (current_clinic_id(), upper(trim(p_call_sign)), nullif(trim(p_plate), ''), coalesce(p_kind, 'secours'), nullif(trim(p_crew), ''))
    returning id into v;
    return v;
  end if;
  select * into a from ambulances where id = p_id and clinic_id = current_clinic_id() for update;
  if a.id is null then raise exception 'Ambulance introuvable'; end if;
  if a.status = 'engagee' and (p_status is distinct from 'engagee' or p_active is false) then raise exception 'Ambulance engagée sur une intervention : terminez-la d''abord'; end if;
  if p_status = 'engagee' and a.status <> 'engagee' then raise exception 'Une ambulance est engagée depuis un appel, pas manuellement'; end if;
  update ambulances set call_sign = upper(trim(coalesce(p_call_sign, call_sign))), plate = nullif(trim(coalesce(p_plate, plate)), ''), kind = coalesce(p_kind, kind),
         crew = nullif(trim(coalesce(p_crew, crew)), ''), status = coalesce(p_status, status), active = coalesce(p_active, active)
   where id = p_id;
  return p_id;
exception when unique_violation then raise exception 'Indicatif déjà utilisé : %', upper(trim(p_call_sign));
end $$;

create or replace function ambulance_position(p_ambulance uuid, p_lat numeric, p_lng numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform samu_guard();
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Position invalide'; end if;
  update ambulances set lat = p_lat, lng = p_lng, position_at = now() where id = p_ambulance and clinic_id = current_clinic_id() and active;
  if not found then raise exception 'Ambulance introuvable'; end if;
end $$;

-- ---------------------------------------------------------------- appels
create or replace function take_call(p_caller_name text, p_caller_phone text, p_address text, p_lat numeric, p_lng numeric, p_complaint text,
  p_victims integer, p_patient_name text, p_age integer, p_sex text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform samu_guard();
  insert into emergency_calls(clinic_id, number, caller_name, caller_phone, address, lat, lng, complaint, victims, patient_name, age_years, sex)
  values (current_clinic_id(), next_counter(current_clinic_id(), 'samu'), nullif(trim(p_caller_name), ''), nullif(trim(p_caller_phone), ''), trim(p_address), p_lat, p_lng,
          trim(p_complaint), coalesce(p_victims, 1), nullif(trim(p_patient_name), ''), p_age, nullif(p_sex, ''))
  returning id into v;
  return v;
end $$;

create or replace function regulate_call(p_call uuid, p_priority text, p_decision text, p_advice text) returns void
language plpgsql security definer set search_path = public as $$
declare c emergency_calls;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'La régulation est faite par un médecin ou un infirmier'; end if;
  select * into c from emergency_calls where id = p_call and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Appel introuvable'; end if;
  if c.status not in ('recu', 'regule') then raise exception 'Appel déjà engagé ou terminé'; end if;
  if p_priority not in ('P0', 'P1', 'P2', 'P3') then raise exception 'Priorité inconnue'; end if;
  if p_decision not in ('ambulance', 'conseil', 'orientation', 'transfert') then raise exception 'Décision inconnue'; end if;
  if p_priority in ('P0', 'P1') and p_decision <> 'ambulance' then raise exception 'Priorité P0 ou P1 : une ambulance doit être engagée'; end if;
  if p_decision in ('conseil', 'orientation') and coalesce(trim(p_advice), '') = '' then raise exception 'Notez le conseil ou l''orientation donnés à l''appelant'; end if;
  update emergency_calls set priority = p_priority, decision = p_decision, advice = nullif(trim(p_advice), ''), regulated_by = auth.uid(), regulated_at = now(),
         status = case when p_decision in ('conseil', 'orientation') then 'clos' else 'regule' end,
         outcome = case when p_decision in ('conseil', 'orientation') then 'conseil_donne' end,
         closed_at = case when p_decision in ('conseil', 'orientation') then now() end
   where id = p_call;
end $$;

create or replace function dispatch_ambulance(p_call uuid, p_ambulance uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c emergency_calls; a ambulances;
begin
  perform samu_guard();
  select * into c from emergency_calls where id = p_call and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Appel introuvable'; end if;
  if c.status = 'recu' and coalesce(c.priority, '') <> 'P0' then raise exception 'Régulez l''appel avant d''engager une ambulance'; end if;
  if c.status not in ('recu', 'regule') then raise exception 'Appel déjà engagé ou terminé'; end if;
  if c.decision is not null and c.decision not in ('ambulance', 'transfert') then raise exception 'La décision de régulation n''est pas l''envoi d''une ambulance'; end if;
  select * into a from ambulances where id = p_ambulance and clinic_id = current_clinic_id() for update;
  if a.id is null or not a.active then raise exception 'Ambulance introuvable'; end if;
  if a.status <> 'disponible' then raise exception 'Ambulance % non disponible', a.call_sign; end if;
  update ambulances set status = 'engagee' where id = a.id;
  update emergency_calls set ambulance_id = a.id, dispatched_at = now(), status = 'engage', decision = coalesce(decision, 'ambulance') where id = c.id;
end $$;

-- départ réflexe : détresse vitale évidente, l'ambulance part avant la fin de la régulation
create or replace function reflex_dispatch(p_call uuid, p_ambulance uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform samu_guard();
  update emergency_calls set priority = 'P0' where id = p_call and clinic_id = current_clinic_id() and status = 'recu';
  if not found then raise exception 'Départ réflexe possible seulement sur un appel non régulé'; end if;
  perform dispatch_ambulance(p_call, p_ambulance);
end $$;

create or replace function call_step(p_call uuid, p_step text, p_outcome text, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare c emergency_calls;
begin
  perform samu_guard();
  select * into c from emergency_calls where id = p_call and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Appel introuvable'; end if;
  if p_step = 'sur_place' then
    if c.status <> 'engage' then raise exception 'L''ambulance doit être engagée'; end if;
    update emergency_calls set status = 'sur_place', on_scene_at = now(), notes = concat_ws(E'\n', notes, nullif(trim(p_notes), '')) where id = c.id;
  elsif p_step = 'transport' then
    if c.status <> 'sur_place' then raise exception 'L''équipe doit d''abord être sur place'; end if;
    update emergency_calls set status = 'transport', transport_at = now(), notes = concat_ws(E'\n', notes, nullif(trim(p_notes), '')) where id = c.id;
  elsif p_step = 'clos' then
    if c.status not in ('regule', 'engage', 'sur_place', 'transport') then raise exception 'Appel déjà terminé'; end if;
    if p_outcome not in ('soigne_sur_place', 'refus_transport', 'decede', 'fausse_alerte', 'transfere_ailleurs') then raise exception 'Indiquez l''issue de l''intervention'; end if;
    update emergency_calls set status = 'clos', outcome = p_outcome, closed_at = now(), notes = concat_ws(E'\n', notes, nullif(trim(p_notes), '')) where id = c.id;
    if c.ambulance_id is not null then update ambulances set status = 'disponible' where id = c.ambulance_id; end if;
  elsif p_step = 'annule' then
    if c.status not in ('recu', 'regule', 'engage') then raise exception 'Appel déjà en cours d''intervention'; end if;
    if coalesce(trim(p_notes), '') = '' then raise exception 'Indiquez le motif d''annulation'; end if;
    update emergency_calls set status = 'annule', closed_at = now(), notes = concat_ws(E'\n', notes, 'Annulé : ' || trim(p_notes)) where id = c.id;
    if c.ambulance_id is not null then update ambulances set status = 'disponible' where id = c.ambulance_id; end if;
  else raise exception 'Étape inconnue';
  end if;
end $$;

-- arrivée à l'hôpital : la venue aux urgences est créée avec le tri, l'ambulance redevient disponible
create or replace function call_arrive(p_call uuid, p_triage integer, p_patient uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c emergency_calls; v_patient uuid := p_patient; v_er uuid; v_first text; v_last text;
begin
  perform samu_guard();
  select * into c from emergency_calls where id = p_call and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Appel introuvable'; end if;
  if c.status <> 'transport' then raise exception 'Le patient doit être en cours de transport'; end if;
  if p_triage not between 1 and 5 then raise exception 'Niveau de tri invalide'; end if;
  if v_patient is not null and not exists (select 1 from patients where id = v_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if v_patient is null then
    v_last := coalesce(nullif(split_part(trim(coalesce(c.patient_name, '')), ' ', 2), ''), 'INCONNU');
    v_first := coalesce(nullif(split_part(trim(coalesce(c.patient_name, '')), ' ', 1), ''), 'X ' || to_char(now(), 'HH24:MI'));
    insert into patients(clinic_id, file_number, first_name, last_name, sex, created_by)
    values (c.clinic_id, '', v_first, v_last, c.sex, auth.uid()) returning id into v_patient;
  end if;
  if exists (select 1 from er_visits where patient_id = v_patient and status <> 'sorti') then raise exception 'Ce patient est déjà aux urgences'; end if;
  insert into er_visits(clinic_id, patient_id, triage, complaint, triaged_by, notes)
  values (c.clinic_id, v_patient, p_triage, c.complaint, auth.uid(), 'Arrivée en ambulance, appel n° ' || c.number || coalesce(E'\n' || c.notes, ''))
  returning id into v_er;
  update emergency_calls set status = 'arrive', arrived_at = now(), closed_at = now(), outcome = 'arrive_urgences', er_visit_id = v_er where id = c.id;
  if c.ambulance_id is not null then update ambulances set status = 'disponible' where id = c.ambulance_id; end if;
  return v_er;
end $$;

-- délais de la régulation (période)
create or replace function samu_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when has_role('admin', 'medecin', 'infirmier', 'accueil', 'direction') then (
    select jsonb_build_object(
      'appels', count(*),
      'p0p1', count(*) filter (where priority in ('P0', 'P1')),
      'conseils', count(*) filter (where outcome = 'conseil_donne'),
      'arrivees', count(*) filter (where status = 'arrive'),
      'annules', count(*) filter (where status = 'annule'),
      'regulation_min', round(avg(extract(epoch from regulated_at - received_at) / 60)::numeric, 1),
      'depart_min', round(avg(extract(epoch from dispatched_at - received_at) / 60)::numeric, 1),
      'sur_place_min', round(avg(extract(epoch from on_scene_at - dispatched_at) / 60)::numeric, 1),
      'total_min', round(avg(extract(epoch from arrived_at - received_at) / 60)::numeric, 1))
    from emergency_calls where clinic_id = current_clinic_id() and received_at::date between p_from and p_to)
  else null end
$$;

revoke all on function samu_guard(), save_ambulance(uuid, text, text, text, text, text, boolean), ambulance_position(uuid, numeric, numeric),
  take_call(text, text, text, numeric, numeric, text, integer, text, integer, text), regulate_call(uuid, text, text, text), dispatch_ambulance(uuid, uuid),
  reflex_dispatch(uuid, uuid), call_step(uuid, text, text, text), call_arrive(uuid, integer, uuid), samu_stats(date, date) from public, anon;
grant execute on function samu_guard(), save_ambulance(uuid, text, text, text, text, text, boolean), ambulance_position(uuid, numeric, numeric),
  take_call(text, text, text, numeric, numeric, text, integer, text, integer, text), regulate_call(uuid, text, text, text), dispatch_ambulance(uuid, uuid),
  reflex_dispatch(uuid, uuid), call_step(uuid, text, text, text), call_arrive(uuid, integer, uuid), samu_stats(date, date) to authenticated, service_role;
