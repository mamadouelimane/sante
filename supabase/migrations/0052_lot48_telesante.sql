-- Lot 48 : téléconsultation et télé-expertise.
-- Téléconsultation : rendez-vous vidéo avec un patient. Le patient reçoit par SMS un lien personnel
-- (/visio/<jeton>) qui n'ouvre la salle que de 15 min avant à 2 h après l'heure prévue. Le
-- consentement du patient est recueilli et tracé avant le début ; la séance crée une consultation
-- ordinaire (prescriptions, diagnostics, facturation comme d'habitude).
-- Télé-expertise : un soignant demande l'avis d'un spécialiste d'un établissement partenaire équipé
-- de la plateforme. Le cas est transmis anonymisé (âge, sexe, initiales) sauf consentement du patient
-- au partage de son identité ; la réponse revient à l'établissement demandeur.

alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check check (kind in ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation'));

-- ================================================================ téléconsultation
create table if not exists teleconsultations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  doctor_id uuid not null references profiles(id) on delete restrict,
  scheduled_at timestamptz not null,
  duration_min integer not null default 20 check (duration_min between 5 and 120),
  reason text not null check (length(reason) between 2 and 300),
  status text not null default 'planifiee' check (status in ('planifiee', 'en_cours', 'terminee', 'annulee', 'absent')),
  room text not null unique default ('GravitySante-' || replace(gen_random_uuid()::text, '-', '')),
  patient_token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  consent boolean,
  consent_at timestamptz,
  consent_by uuid references profiles(id) on delete set null,
  visit_id uuid references opd_visits(id) on delete set null,
  started_at timestamptz,
  ended_at timestamptz,
  notes text check (notes is null or length(notes) <= 2000),
  cancel_reason text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists teleconsultations_day on teleconsultations(clinic_id, scheduled_at);
create index if not exists teleconsultations_patient on teleconsultations(patient_id);
alter table teleconsultations enable row level security;
drop policy if exists teleconsultations_select on teleconsultations;
create policy teleconsultations_select on teleconsultations for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'accueil'));
grant select on teleconsultations to authenticated;
revoke all on teleconsultations from anon;
grant all on teleconsultations to service_role;
drop trigger if exists teleconsultations_audit on teleconsultations;
create trigger teleconsultations_audit after insert or update or delete on teleconsultations for each row execute function trg_audit();

create or replace function schedule_teleconsultation(p_patient uuid, p_doctor uuid, p_at timestamptz, p_duration integer, p_reason text, p_base text, p_sms boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; p patients; d profiles; c clinics; t teleconsultations; v_phone text;
begin
  if not has_role('admin', 'medecin', 'accueil') then raise exception 'Droits insuffisants'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  select * into d from profiles where id = p_doctor and clinic_id = current_clinic_id() and active and role = 'medecin';
  if d.id is null then raise exception 'Choisissez un médecin de l''établissement'; end if;
  if p_at < now() - interval '5 minutes' then raise exception 'L''heure de la téléconsultation est passée'; end if;
  if exists (select 1 from teleconsultations where doctor_id = p_doctor and status in ('planifiee', 'en_cours')
             and tstzrange(scheduled_at, scheduled_at + make_interval(mins => duration_min)) && tstzrange(p_at, p_at + make_interval(mins => coalesce(p_duration, 20)))) then
    raise exception 'Le médecin a déjà une téléconsultation sur ce créneau';
  end if;
  insert into teleconsultations(clinic_id, patient_id, doctor_id, scheduled_at, duration_min, reason)
  values (current_clinic_id(), p_patient, p_doctor, p_at, coalesce(p_duration, 20), trim(p_reason)) returning * into t;
  if coalesce(p_sms, false) then
    v_phone := regexp_replace(coalesce(p.phone, ''), '[^0-9+]', '', 'g');
    if v_phone ~ '^(7|3)[0-9]{8}$' then v_phone := '+221' || v_phone; elsif v_phone ~ '^221[0-9]{9}$' then v_phone := '+' || v_phone; end if;
    if v_phone !~ '^\+[0-9]{8,15}$' then raise exception 'Numéro de téléphone du patient absent ou invalide : décochez l''envoi du SMS'; end if;
    select * into c from clinics where id = current_clinic_id();
    insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, created_by)
    values (current_clinic_id(), p_patient, 'teleconsultation', 'sms', v_phone,
            left(c.name || ' : téléconsultation avec ' || d.full_name || ' le ' || to_char(p_at at time zone 'Africa/Dakar', 'DD/MM à HH24"h"MI')
                 || '. Rejoindre : ' || rtrim(p_base, '/') || '/visio/' || t.patient_token, 640), auth.uid());
  end if;
  return t.id;
end $$;

create or replace function teleconsultation_action(p_id uuid, p_action text, p_consent boolean, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare t teleconsultations; v_visit uuid;
begin
  select * into t from teleconsultations where id = p_id and clinic_id = current_clinic_id() for update;
  if t.id is null then raise exception 'Téléconsultation introuvable'; end if;
  if p_action = 'demarrer' then
    if not (t.doctor_id = auth.uid() or has_role('admin')) then raise exception 'Seul le médecin de la téléconsultation peut la démarrer'; end if;
    if t.status <> 'planifiee' then raise exception 'Téléconsultation déjà démarrée ou close'; end if;
    if not coalesce(p_consent, false) then raise exception 'Le consentement du patient à la téléconsultation est obligatoire'; end if;
    insert into opd_visits(clinic_id, patient_id, doctor_id, visit_date, status, reason, started_at)
    values (t.clinic_id, t.patient_id, t.doctor_id, (now() at time zone 'Africa/Dakar')::date, 'en_cours', 'Téléconsultation : ' || t.reason, now())
    returning id into v_visit;
    update teleconsultations set status = 'en_cours', consent = true, consent_at = now(), consent_by = auth.uid(), started_at = now(), visit_id = v_visit where id = p_id;
    return v_visit;
  elsif p_action = 'terminer' then
    if not (t.doctor_id = auth.uid() or has_role('admin')) then raise exception 'Seul le médecin de la téléconsultation peut la terminer'; end if;
    if t.status <> 'en_cours' then raise exception 'La téléconsultation n''est pas en cours'; end if;
    update teleconsultations set status = 'terminee', ended_at = now(), notes = nullif(trim(p_notes), '') where id = p_id;
    update opd_visits set status = 'terminee', ended_at = now() where id = t.visit_id and status = 'en_cours';
    return t.visit_id;
  elsif p_action in ('annuler', 'absent') then
    if not has_role('admin', 'medecin', 'accueil') then raise exception 'Droits insuffisants'; end if;
    if t.status <> 'planifiee' then raise exception 'Seule une téléconsultation planifiée peut être annulée ou déclarée absente'; end if;
    if p_action = 'absent' and now() < t.scheduled_at then raise exception 'L''heure prévue n''est pas encore passée'; end if;
    update teleconsultations set status = case when p_action = 'annuler' then 'annulee' else 'absent' end,
           cancel_reason = nullif(trim(p_notes), '') where id = p_id;
    update outbound_messages set status = 'annule' where kind = 'teleconsultation' and status = 'a_envoyer' and patient_id = t.patient_id
       and body like '%' || t.patient_token;
    return null;
  end if;
  raise exception 'Action inconnue';
end $$;

-- page publique du patient : salle ouverte de 15 min avant à 2 h après l'heure prévue
create or replace function teleconsultation_join(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare t teleconsultations; v_open boolean;
begin
  if p_token is null or length(p_token) <> 64 then return null; end if;
  select * into t from teleconsultations where patient_token = p_token;
  if t.id is null then return null; end if;
  v_open := t.status in ('planifiee', 'en_cours') and now() between t.scheduled_at - interval '15 minutes' and t.scheduled_at + interval '2 hours';
  return jsonb_build_object(
    'etablissement', (select name from clinics where id = t.clinic_id),
    'medecin', (select full_name from profiles where id = t.doctor_id),
    'prenom', (select first_name from patients where id = t.patient_id),
    'heure', t.scheduled_at, 'statut', t.status, 'ouverte', v_open,
    'salle', case when v_open then t.room end);
end $$;

-- ================================================================ télé-expertise
create table if not exists expertise_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  direction text not null check (direction in ('sortante', 'entrante')),
  number integer not null default 0,
  patient_id uuid references patients(id) on delete set null,      -- sortante uniquement
  patient_snapshot jsonb not null default '{}'::jsonb,               -- anonymisé sauf consentement
  identity_shared boolean not null default false,
  facility_id uuid references partner_facilities(id) on delete set null,
  facility_name text not null,
  source_id uuid references expertise_requests(id) on delete set null,
  target_id uuid references expertise_requests(id) on delete set null,
  specialty text not null check (length(specialty) between 2 and 80),
  urgency text not null default 'normale' check (urgency in ('urgente', 'normale')),
  question text not null check (length(question) between 5 and 1000),
  clinical_summary text check (clinical_summary is null or length(clinical_summary) <= 3000),
  requested_by_name text,
  requested_by uuid references profiles(id) on delete set null,
  requested_at timestamptz not null default now(),
  status text not null default 'envoyee' check (status in ('envoyee', 'en_cours', 'repondue', 'refusee', 'annulee')),
  taken_by_name text,
  answer text check (answer is null or length(answer) <= 3000),
  recommendation text check (recommendation is null or recommendation in ('avis', 'teleconsultation', 'referer', 'urgence')),
  answered_by_name text,
  answered_at timestamptz,
  refusal_reason text,
  created_at timestamptz not null default now()
);
create index if not exists expertise_clinic on expertise_requests(clinic_id, direction, requested_at desc);
alter table expertise_requests enable row level security;
drop policy if exists expertise_select on expertise_requests;
create policy expertise_select on expertise_requests for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier'));
grant select on expertise_requests to authenticated;
revoke all on expertise_requests from anon;
grant all on expertise_requests to service_role;
drop trigger if exists expertise_audit on expertise_requests;
create trigger expertise_audit after insert or update or delete on expertise_requests for each row execute function trg_audit();

create or replace function request_expertise(p_patient uuid, p_facility uuid, p_specialty text, p_urgency text, p_question text, p_summary text, p_share_identity boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare p patients; f partner_facilities; v_src uuid; v_dst uuid; v_snap jsonb; v_origin text; v_me text; u uuid; v_age integer;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  select * into f from partner_facilities where id = p_facility and clinic_id = current_clinic_id() and active;
  if f.id is null then raise exception 'Établissement partenaire introuvable'; end if;
  if f.linked_clinic_id is null then raise exception 'Cet établissement n''utilise pas la plateforme : la télé-expertise est impossible (utilisez une référence)'; end if;
  if p.share_consent = 'refuse' and coalesce(p_share_identity, false) then raise exception 'Le patient a refusé le partage de son dossier : l''identité ne peut pas être transmise'; end if;
  v_age := case when p.birth_date is not null then extract(year from age(p.birth_date))::int end;
  v_snap := jsonb_build_object('sexe', p.sex, 'age', v_age,
              'initiales', upper(left(coalesce(p.first_name, ''), 1) || left(coalesce(p.last_name, ''), 1)),
              'allergies', coalesce(to_jsonb(p.allergies), '[]'::jsonb));
  if coalesce(p_share_identity, false) then
    v_snap := v_snap || jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'birth_date', p.birth_date, 'phone', p.phone);
  end if;
  select full_name into v_me from profiles where id = auth.uid();
  select name into v_origin from clinics where id = current_clinic_id();
  insert into expertise_requests(clinic_id, direction, number, patient_id, patient_snapshot, identity_shared, facility_id, facility_name, specialty, urgency,
                                 question, clinical_summary, requested_by_name, requested_by)
  values (current_clinic_id(), 'sortante', next_counter(current_clinic_id(), 'expertise'), p_patient, v_snap, coalesce(p_share_identity, false), f.id, f.name,
          trim(p_specialty), coalesce(p_urgency, 'normale'), trim(p_question), nullif(trim(p_summary), ''), v_me, auth.uid())
  returning id into v_src;
  insert into expertise_requests(clinic_id, direction, number, patient_snapshot, identity_shared, facility_name, source_id, specialty, urgency,
                                 question, clinical_summary, requested_by_name, requested_at)
  select f.linked_clinic_id, 'entrante', next_counter(f.linked_clinic_id, 'expertise'), v_snap, coalesce(p_share_identity, false), v_origin, v_src,
         trim(p_specialty), coalesce(p_urgency, 'normale'), trim(p_question), nullif(trim(p_summary), ''), v_me, now()
  returning id into v_dst;
  update expertise_requests set target_id = v_dst where id = v_src;
  for u in select id from profiles where clinic_id = f.linked_clinic_id and active and role in ('admin', 'medecin') loop
    insert into notifications(clinic_id, user_id, level, title, body, link)
    values (f.linked_clinic_id, u, case when p_urgency = 'urgente' then 'critical' else 'info' end,
            case when p_urgency = 'urgente' then 'Demande d''avis urgente' else 'Demande d''avis (télé-expertise)' end,
            trim(p_specialty) || ' — ' || v_origin || ' : ' || left(trim(p_question), 120), '/telesante/expertise/' || v_dst);
  end loop;
  return v_src;
end $$;

-- réponse de l'expert (demande entrante) ; renvoyée à l'établissement demandeur
create or replace function answer_expertise(p_id uuid, p_action text, p_answer text, p_recommendation text)
returns void language plpgsql security definer set search_path = public as $$
declare e expertise_requests; o expertise_requests; v_me text; v_status text; v_dest text; u uuid;
begin
  if not has_role('admin', 'medecin') then raise exception 'Réservé aux médecins'; end if;
  select * into e from expertise_requests where id = p_id and clinic_id = current_clinic_id() and direction = 'entrante' for update;
  if e.id is null then raise exception 'Demande introuvable'; end if;
  select full_name into v_me from profiles where id = auth.uid();
  if p_action = 'prendre' then
    if e.status <> 'envoyee' then raise exception 'Demande déjà prise en charge ou close'; end if;
    v_status := 'en_cours';
    update expertise_requests set status = v_status, taken_by_name = v_me where id = e.id;
  elsif p_action = 'repondre' then
    if e.status not in ('envoyee', 'en_cours') then raise exception 'Demande déjà close'; end if;
    if length(trim(coalesce(p_answer, ''))) < 5 then raise exception 'Rédigez votre avis'; end if;
    if p_recommendation not in ('avis', 'teleconsultation', 'referer', 'urgence') then raise exception 'Choisissez une conduite à tenir'; end if;
    v_status := 'repondue';
    update expertise_requests set status = v_status, answer = trim(p_answer), recommendation = p_recommendation, answered_by_name = v_me, answered_at = now(),
           taken_by_name = coalesce(taken_by_name, v_me) where id = e.id;
  elsif p_action = 'refuser' then
    if e.status not in ('envoyee', 'en_cours') then raise exception 'Demande déjà close'; end if;
    if length(trim(coalesce(p_answer, ''))) < 3 then raise exception 'Indiquez le motif du refus'; end if;
    v_status := 'refusee';
    update expertise_requests set status = v_status, refusal_reason = trim(p_answer), answered_by_name = v_me, answered_at = now() where id = e.id;
  else raise exception 'Action inconnue'; end if;
  select * into e from expertise_requests where id = p_id;
  select * into o from expertise_requests where id = e.source_id;
  if o.id is null then return; end if;
  update expertise_requests set status = e.status, taken_by_name = e.taken_by_name, answer = e.answer, recommendation = e.recommendation,
         answered_by_name = e.answered_by_name, answered_at = e.answered_at, refusal_reason = e.refusal_reason where id = o.id;
  if v_status in ('repondue', 'refusee') then
    select name into v_dest from clinics where id = e.clinic_id;
    for u in select id from profiles where clinic_id = o.clinic_id and active and (id = o.requested_by or role = 'admin') loop
      insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (o.clinic_id, u, case when v_status = 'refusee' then 'warn' else 'info' end,
              case when v_status = 'refusee' then 'Demande d''avis refusée' else 'Avis reçu (télé-expertise)' end,
              o.specialty || ' — ' || v_dest, '/telesante/expertise/' || o.id, o.patient_id);
    end loop;
  end if;
end $$;

create or replace function cancel_expertise(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o expertise_requests;
begin
  select * into o from expertise_requests where id = p_id and clinic_id = current_clinic_id() and direction = 'sortante' for update;
  if o.id is null then raise exception 'Demande introuvable'; end if;
  if not (o.requested_by = auth.uid() or has_role('admin')) then raise exception 'Seul le demandeur peut annuler'; end if;
  if o.status not in ('envoyee', 'en_cours') then raise exception 'Demande déjà close'; end if;
  update expertise_requests set status = 'annulee' where id in (o.id, o.target_id);
end $$;

revoke all on function schedule_teleconsultation(uuid, uuid, timestamptz, integer, text, text, boolean), teleconsultation_action(uuid, text, boolean, text),
  request_expertise(uuid, uuid, text, text, text, text, boolean), answer_expertise(uuid, text, text, text), cancel_expertise(uuid) from public, anon;
grant execute on function schedule_teleconsultation(uuid, uuid, timestamptz, integer, text, text, boolean), teleconsultation_action(uuid, text, boolean, text),
  request_expertise(uuid, uuid, text, text, text, text, boolean), answer_expertise(uuid, text, text, text), cancel_expertise(uuid) to authenticated;
revoke all on function teleconsultation_join(text) from public;
grant execute on function teleconsultation_join(text) to anon, authenticated;
