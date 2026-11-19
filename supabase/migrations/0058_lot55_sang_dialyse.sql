-- Lot 55 : banque de sang (stock de poches, demandes, compatibilité ABO-Rh, délivrance, transfusion,
-- hémovigilance) et hémodialyse (inscription des patients, planning hebdomadaire, séances).

-- ================================================================ banque de sang
create table if not exists blood_units (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  unit_number text not null check (length(unit_number) between 3 and 40),
  product text not null check (product in ('ST', 'CGR', 'PFC', 'CP')),   -- sang total, culot globulaire, plasma frais congelé, concentré plaquettaire
  abo text not null check (abo in ('A', 'B', 'AB', 'O')),
  rh text not null check (rh in ('+', '-')),
  volume_ml integer check (volume_ml is null or volume_ml between 20 and 700),
  collected_on date,
  expiry date not null,
  source text not null default 'CNTS' check (source in ('CNTS', 'collecte_locale', 'autre')),
  status text not null default 'disponible' check (status in ('disponible', 'reserve', 'delivre', 'transfuse', 'perime', 'detruit')),
  request_id uuid,
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  received_at timestamptz not null default now(),
  status_at timestamptz not null default now(),
  destruction_reason text,
  unique (clinic_id, unit_number)
);
create index if not exists blood_units_stock on blood_units(clinic_id, status, product, abo, rh, expiry);

create table if not exists transfusion_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  product text not null check (product in ('ST', 'CGR', 'PFC', 'CP')),
  quantity integer not null check (quantity between 1 and 10),
  urgency text not null default 'programmee' check (urgency in ('vitale', 'urgente', 'programmee')),
  indication text not null check (length(indication) between 3 and 500),
  hb numeric check (hb is null or hb between 1 and 25),
  patient_abo text check (patient_abo is null or patient_abo in ('A', 'B', 'AB', 'O')),
  patient_rh text check (patient_rh is null or patient_rh in ('+', '-')),
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  status text not null default 'demandee' check (status in ('demandee', 'prete', 'delivree', 'terminee', 'annulee')),
  notes text
);
alter table blood_units drop constraint if exists blood_units_request_fk;
alter table blood_units add constraint blood_units_request_fk foreign key (request_id) references transfusion_requests(id) on delete set null;

create table if not exists transfusions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  request_id uuid not null references transfusion_requests(id) on delete cascade,
  unit_id uuid not null references blood_units(id) on delete restrict unique,
  patient_id uuid not null references patients(id) on delete cascade,
  crossmatch_ok boolean not null,                 -- épreuve de compatibilité au laboratoire
  bedside_check boolean,                          -- contrôle ultime au lit (identité + carte de contrôle ABO)
  started_at timestamptz,
  ended_at timestamptz,
  pre_vitals text,
  post_vitals text,
  reaction boolean,
  reaction_details text,
  incident_id uuid references incidents(id) on delete set null,
  nurse_id uuid references profiles(id) on delete set null,
  delivered_by uuid references profiles(id) on delete set null,
  delivered_at timestamptz
);

-- ================================================================ hémodialyse
create table if not exists dialysis_patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  vascular_access text not null check (vascular_access in ('fav', 'prothese', 'catheter_jugulaire', 'catheter_femoral', 'autre')),
  access_date date,
  dry_weight numeric check (dry_weight is null or dry_weight between 20 and 250),
  days integer[] not null check (days <@ array[1,2,3,4,5,6,7] and cardinality(days) between 1 and 6),
  shift text not null check (shift in ('matin', 'apres_midi', 'soir')),
  isolation boolean not null default false,       -- poste isolé (règle d'hygiène), sans motif enregistré
  active boolean not null default true,
  started_on date not null default current_date,
  stopped_on date,
  stop_reason text,
  created_at timestamptz not null default now(),
  unique (clinic_id, patient_id)
);
create table if not exists dialysis_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  enrollment_id uuid not null references dialysis_patients(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  day date not null,
  shift text not null check (shift in ('matin', 'apres_midi', 'soir')),
  machine text,
  status text not null default 'prevue' check (status in ('prevue', 'en_cours', 'terminee', 'absent', 'annulee')),
  pre_weight numeric, post_weight numeric,
  pre_bp text, post_bp text,
  uf_goal_ml integer, uf_ml integer,
  duration_min integer check (duration_min is null or duration_min between 30 and 480),
  heparin_iu integer,
  ktv numeric check (ktv is null or ktv between 0.3 and 3),
  incidents text,
  nurse_id uuid references profiles(id) on delete set null,
  started_at timestamptz, ended_at timestamptz,
  unique (enrollment_id, day)
);
create index if not exists dialysis_sessions_day on dialysis_sessions(clinic_id, day, shift);

do $$ declare t text; begin
  foreach t in array array['blood_units','transfusion_requests','transfusions','dialysis_patients','dialysis_sessions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy blood_units_select on blood_units for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo', 'medecin', 'infirmier', 'direction'));
create policy transfusion_requests_select on transfusion_requests for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo', 'medecin', 'infirmier', 'direction', 'qualite'));
create policy transfusions_select on transfusions for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo', 'medecin', 'infirmier', 'direction', 'qualite'));
create policy dialysis_patients_select on dialysis_patients for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction'));
create policy dialysis_sessions_select on dialysis_sessions for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction'));

-- compatibilité : globules (ST, CGR) donneur → receveur ; plasma (PFC) inversé ; plaquettes : ABO conseillé, non bloquant
create or replace function abo_compatible(p_product text, d_abo text, d_rh text, r_abo text, r_rh text) returns boolean
language sql immutable as $$
  select case
    when p_product in ('ST', 'CGR') then
      (d_abo = 'O' or d_abo = r_abo or r_abo = 'AB') and (d_rh = '-' or r_rh = '+')
    when p_product = 'PFC' then (d_abo = 'AB' or d_abo = r_abo or r_abo = 'O')
    else true end
$$;

create or replace function receive_blood_unit(p_number text, p_product text, p_abo text, p_rh text, p_volume integer, p_collected date, p_expiry date, p_source text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  if p_expiry <= current_date then raise exception 'Poche périmée : réception refusée'; end if;
  insert into blood_units(clinic_id, unit_number, product, abo, rh, volume_ml, collected_on, expiry, source)
  values (current_clinic_id(), upper(trim(p_number)), p_product, p_abo, p_rh, p_volume, p_collected, p_expiry, coalesce(p_source, 'CNTS'))
  returning id into v;
  return v;
exception when unique_violation then raise exception 'Ce numéro de poche est déjà enregistré';
end $$;

create or replace function request_transfusion(p_patient uuid, p_admission uuid, p_product text, p_qty integer, p_urgency text, p_indication text, p_hb numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; p patients; u uuid; v_abo text; v_rh text;
begin
  if not has_role('admin', 'medecin') then raise exception 'Prescription réservée au médecin'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  -- groupe connu au dossier (« A+ », « O- »…)
  if p.blood_group ~ '^(A|B|AB|O)[+-]$' then v_abo := regexp_replace(p.blood_group, '[+-]$', ''); v_rh := right(p.blood_group, 1); end if;
  insert into transfusion_requests(clinic_id, number, patient_id, admission_id, product, quantity, urgency, indication, hb, patient_abo, patient_rh)
  values (current_clinic_id(), next_counter(current_clinic_id(), 'transfusion'), p_patient, p_admission, p_product, p_qty, coalesce(p_urgency, 'programmee'),
          trim(p_indication), p_hb, v_abo, v_rh)
  returning id into v;
  for u in select id from profiles where clinic_id = current_clinic_id() and active and role in ('labo', 'admin') loop
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
    values (current_clinic_id(), u, case when p_urgency = 'vitale' then 'critical' else 'info' end,
            case when p_urgency = 'vitale' then 'Demande de sang VITALE' else 'Demande de produits sanguins' end,
            p_qty || ' ' || p_product || ' — ' || p.first_name || ' ' || p.last_name, '/banque-de-sang/demande/' || v, p_patient);
  end loop;
  return v;
end $$;

-- le laboratoire confirme le groupe du receveur, réserve des poches compatibles (épreuve de compatibilité faite)
create or replace function allocate_units(p_request uuid, p_abo text, p_rh text, p_units uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare r transfusion_requests; u blood_units; v_id uuid; n integer := 0;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  select * into r from transfusion_requests where id = p_request and clinic_id = current_clinic_id() for update;
  if r.id is null then raise exception 'Demande introuvable'; end if;
  if r.status not in ('demandee', 'prete') then raise exception 'Demande déjà délivrée ou close'; end if;
  if p_abo is null or p_rh is null then raise exception 'Confirmez le groupe sanguin du receveur'; end if;
  if r.patient_abo is not null and (r.patient_abo <> p_abo or r.patient_rh <> p_rh) then
    raise exception 'Discordance avec le groupe enregistré au dossier (%) : refaire le groupage', r.patient_abo || r.patient_rh;
  end if;
  if coalesce(cardinality(p_units), 0) = 0 or cardinality(p_units) > r.quantity then raise exception 'Choisissez entre 1 et % poche(s)', r.quantity; end if;
  foreach v_id in array p_units loop
    select * into u from blood_units where id = v_id and clinic_id = current_clinic_id() for update;
    if u.id is null then raise exception 'Poche introuvable'; end if;
    if u.status <> 'disponible' then raise exception 'Poche % non disponible', u.unit_number; end if;
    if u.expiry < current_date then raise exception 'Poche % périmée', u.unit_number; end if;
    if u.product <> r.product then raise exception 'Poche % : produit différent de la demande', u.unit_number; end if;
    if not abo_compatible(u.product, u.abo, u.rh, p_abo, p_rh) then raise exception 'Poche % (%) INCOMPATIBLE avec le receveur %', u.unit_number, u.abo || u.rh, p_abo || p_rh; end if;
    update blood_units set status = 'reserve', request_id = r.id, status_at = now() where id = u.id;
    insert into transfusions(clinic_id, request_id, unit_id, patient_id, crossmatch_ok) values (r.clinic_id, r.id, u.id, r.patient_id, true);
    n := n + 1;
  end loop;
  update transfusion_requests set status = 'prete', patient_abo = p_abo, patient_rh = p_rh where id = r.id;
  update patients set blood_group = p_abo || p_rh where id = r.patient_id and blood_group is distinct from p_abo || p_rh and blood_group is null;
end $$;

create or replace function deliver_units(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r transfusion_requests;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  select * into r from transfusion_requests where id = p_request and clinic_id = current_clinic_id() for update;
  if r.status <> 'prete' then raise exception 'Aucune poche réservée pour cette demande'; end if;
  update blood_units set status = 'delivre', status_at = now() where request_id = r.id and status = 'reserve';
  update transfusions set delivered_by = auth.uid(), delivered_at = now() where request_id = r.id and delivered_at is null;
  update transfusion_requests set status = 'delivree' where id = r.id;
end $$;

-- pose au lit : contrôle ultime obligatoire ; fin : constantes, réaction éventuelle → hémovigilance
create or replace function transfusion_action(p_id uuid, p_action text, p_check boolean, p_vitals text, p_reaction boolean, p_details text)
returns void language plpgsql security definer set search_path = public as $$
declare t transfusions; u blood_units; v_inc uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into t from transfusions where id = p_id and clinic_id = current_clinic_id() for update;
  if t.id is null then raise exception 'Transfusion introuvable'; end if;
  select * into u from blood_units where id = t.unit_id;
  if p_action = 'debuter' then
    if t.delivered_at is null then raise exception 'Poche non délivrée par la banque de sang'; end if;
    if t.started_at is not null then raise exception 'Transfusion déjà commencée'; end if;
    if not coalesce(p_check, false) then raise exception 'Contrôle ultime au lit du malade obligatoire (identité et carte de contrôle ABO)'; end if;
    update transfusions set bedside_check = true, started_at = now(), pre_vitals = nullif(trim(p_vitals), ''), nurse_id = auth.uid() where id = t.id;
  elsif p_action = 'terminer' then
    if t.started_at is null or t.ended_at is not null then raise exception 'Transfusion non commencée ou déjà terminée'; end if;
    if coalesce(p_reaction, false) and length(trim(coalesce(p_details, ''))) < 15 then raise exception 'Décrivez la réaction (15 caractères au moins)'; end if;
    if coalesce(p_reaction, false) then
      insert into incidents(clinic_id, category, severity, occurred_at, patient_id, description, immediate_actions)
      values (t.clinic_id, 'transfusion', 3, now(), t.patient_id,
              'Réaction transfusionnelle — poche ' || u.unit_number || ' (' || u.product || ' ' || u.abo || u.rh || ') : ' || trim(p_details), 'Transfusion arrêtée, médecin prévenu')
      returning id into v_inc;
    end if;
    update transfusions set ended_at = now(), post_vitals = nullif(trim(p_vitals), ''), reaction = coalesce(p_reaction, false), reaction_details = nullif(trim(p_details), ''), incident_id = v_inc where id = t.id;
    update blood_units set status = 'transfuse', status_at = now() where id = t.unit_id;
    if not exists (select 1 from transfusions where request_id = t.request_id and ended_at is null) then
      update transfusion_requests set status = 'terminee' where id = t.request_id;
    end if;
  else raise exception 'Action inconnue'; end if;
end $$;

create or replace function discard_blood_unit(p_unit uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif obligatoire'; end if;
  update blood_units set status = case when expiry < current_date then 'perime' else 'detruit' end, destruction_reason = trim(p_reason), status_at = now()
   where id = p_unit and clinic_id = current_clinic_id() and status in ('disponible', 'perime');
  if not found then raise exception 'Poche introuvable ou non disponible'; end if;
end $$;

-- ================================================================ hémodialyse
create or replace function enroll_dialysis(p_patient uuid, p_access text, p_access_date date, p_dry numeric, p_days integer[], p_shift text, p_isolation boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé au néphrologue'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id() and deceased_at is null) then raise exception 'Patient introuvable'; end if;
  insert into dialysis_patients(clinic_id, patient_id, vascular_access, access_date, dry_weight, days, shift, isolation)
  values (current_clinic_id(), p_patient, p_access, p_access_date, p_dry, p_days, p_shift, coalesce(p_isolation, false))
  on conflict (clinic_id, patient_id) do update set vascular_access = excluded.vascular_access, access_date = excluded.access_date, dry_weight = excluded.dry_weight,
    days = excluded.days, shift = excluded.shift, isolation = excluded.isolation, active = true, stopped_on = null, stop_reason = null
  returning id into v;
  return v;
end $$;

-- séances prévues de la semaine (à partir du lundi donné), selon les jours de chaque patient
create or replace function plan_dialysis_week(p_monday date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  insert into dialysis_sessions(clinic_id, enrollment_id, patient_id, day, shift)
  select e.clinic_id, e.id, e.patient_id, d::date, e.shift
    from dialysis_patients e cross join generate_series(p_monday, p_monday + 6, interval '1 day') d
   where e.clinic_id = current_clinic_id() and e.active and extract(isodow from d)::int = any (e.days) and d::date >= e.started_on
  on conflict (enrollment_id, day) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function dialysis_session_action(p_id uuid, p_action text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s dialysis_sessions;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into s from dialysis_sessions where id = p_id and clinic_id = current_clinic_id() for update;
  if s.id is null then raise exception 'Séance introuvable'; end if;
  if p_action = 'debuter' then
    if s.status <> 'prevue' then raise exception 'Séance déjà commencée ou close'; end if;
    if (p->>'pre_weight') is null then raise exception 'Poids avant séance obligatoire'; end if;
    update dialysis_sessions set status = 'en_cours', started_at = now(), nurse_id = auth.uid(), machine = nullif(p->>'machine', ''),
      pre_weight = (p->>'pre_weight')::numeric, pre_bp = nullif(p->>'pre_bp', ''), uf_goal_ml = nullif(p->>'uf_goal_ml', '')::integer, heparin_iu = nullif(p->>'heparin_iu', '')::integer
     where id = s.id;
  elsif p_action = 'terminer' then
    if s.status <> 'en_cours' then raise exception 'Séance non commencée'; end if;
    if (p->>'post_weight') is null then raise exception 'Poids après séance obligatoire'; end if;
    update dialysis_sessions set status = 'terminee', ended_at = now(), post_weight = (p->>'post_weight')::numeric, post_bp = nullif(p->>'post_bp', ''),
      uf_ml = nullif(p->>'uf_ml', '')::integer, duration_min = coalesce(nullif(p->>'duration_min', '')::integer, round(extract(epoch from now() - s.started_at) / 60)::int),
      ktv = nullif(p->>'ktv', '')::numeric, incidents = nullif(p->>'incidents', '')
     where id = s.id;
  elsif p_action in ('absent', 'annulee') then
    if s.status <> 'prevue' then raise exception 'Séance déjà commencée ou close'; end if;
    update dialysis_sessions set status = p_action, incidents = nullif(p->>'incidents', '') where id = s.id;
  else raise exception 'Action inconnue'; end if;
end $$;

revoke all on function receive_blood_unit(text, text, text, text, integer, date, date, text), request_transfusion(uuid, uuid, text, integer, text, text, numeric),
  allocate_units(uuid, text, text, uuid[]), deliver_units(uuid), transfusion_action(uuid, text, boolean, text, boolean, text), discard_blood_unit(uuid, text),
  enroll_dialysis(uuid, text, date, numeric, integer[], text, boolean), plan_dialysis_week(date), dialysis_session_action(uuid, text, jsonb) from public, anon;
grant execute on function receive_blood_unit(text, text, text, text, integer, date, date, text), request_transfusion(uuid, uuid, text, integer, text, text, numeric),
  allocate_units(uuid, text, text, uuid[]), deliver_units(uuid), transfusion_action(uuid, text, boolean, text, boolean, text), discard_blood_unit(uuid, text),
  enroll_dialysis(uuid, text, date, numeric, integer[], text, boolean), plan_dialysis_week(date), dialysis_session_action(uuid, text, jsonb) to authenticated;
grant execute on function abo_compatible(text, text, text, text, text) to authenticated, service_role;
