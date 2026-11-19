-- Lot 58 : liaison PACS / DICOM, visionneuse web et lecture à distance (télé-radiologie).
-- Les appareils interrogent la liste de travail (« worklist ») de l'établissement : n° d'accès
-- (= n° de l'examen), identité du patient, modalité. Le PACS signale chaque étude reçue
-- (StudyInstanceUID) : elle est rattachée à l'examen et s'ouvre dans la visionneuse web du PACS.

alter table imaging_orders add column if not exists study_uid text check (study_uid is null or study_uid ~ '^[0-9.]{3,64}$');
alter table imaging_orders add column if not exists study_series integer;
alter table imaging_orders add column if not exists study_instances integer;
alter table imaging_orders add column if not exists study_received_at timestamptz;

create table if not exists pacs_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  mode text not null default 'desactive' check (mode in ('desactive', 'actif')),
  viewer_url text check (viewer_url is null or (viewer_url ~ '^https://' and viewer_url like '%{study}%')),
  key_hash text unique check (key_hash is null or key_hash ~ '^[0-9a-f]{64}$'),
  ae_title text check (ae_title is null or ae_title ~ '^[A-Z0-9_ ]{1,16}$'),
  updated_at timestamptz not null default now()
);
create table if not exists pacs_events (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('worklist', 'etude')),
  accession text,
  order_id uuid references imaging_orders(id) on delete set null,
  status text not null check (status in ('ok', 'inconnu', 'erreur')),
  detail text,
  at timestamptz not null default now()
);
create index if not exists pacs_events_recent on pacs_events(clinic_id, at desc);
alter table pacs_settings enable row level security;
alter table pacs_events enable row level security;
drop policy if exists pacs_settings_select on pacs_settings;
drop policy if exists pacs_events_select on pacs_events;
create policy pacs_settings_select on pacs_settings for select using (clinic_id = current_clinic_id());
create policy pacs_events_select on pacs_events for select using (clinic_id = current_clinic_id() and has_role('admin', 'imagerie'));
revoke all on pacs_settings, pacs_events from anon, authenticated;
grant select (clinic_id, mode, viewer_url, ae_title, updated_at) on pacs_settings to authenticated;
grant select on pacs_events to authenticated;
grant all on pacs_settings, pacs_events to service_role;

create or replace function set_pacs(p_mode text, p_viewer text, p_ae text, p_key_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'imagerie') then raise exception 'Réservé à l''imagerie ou à l''administrateur'; end if;
  insert into pacs_settings(clinic_id, mode, viewer_url, ae_title, key_hash) values (current_clinic_id(), p_mode, nullif(trim(p_viewer), ''), nullif(upper(trim(p_ae)), ''), p_key_hash)
  on conflict (clinic_id) do update set mode = excluded.mode, viewer_url = excluded.viewer_url, ae_title = excluded.ae_title,
    key_hash = coalesce(p_key_hash, pacs_settings.key_hash), updated_at = now();
end $$;
create or replace function pacs_has_key() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pacs_settings where clinic_id = current_clinic_id() and key_hash is not null)
$$;

-- modalité DICOM d'un examen
create or replace function dicom_modality(p text) returns text language sql immutable as $$
  select case p when 'radiographie' then 'CR' when 'echographie' then 'US' when 'scanner' then 'CT' when 'irm' then 'MR' when 'mammographie' then 'MG' else 'OT' end
$$;

-- liste de travail (appelée par le serveur pour l'API, clé du PACS vérifiée avant)
create or replace function dicom_worklist(p_clinic uuid, p_modality text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      '00080050', jsonb_build_object('vr', 'SH', 'Value', jsonb_build_array(o.number)),
      '00080060', jsonb_build_object('vr', 'CS', 'Value', jsonb_build_array(dicom_modality(o.modality))),
      '00100010', jsonb_build_object('vr', 'PN', 'Value', jsonb_build_array(jsonb_build_object('Alphabetic', upper(p.last_name) || '^' || p.first_name))),
      '00100020', jsonb_build_object('vr', 'LO', 'Value', jsonb_build_array(p.file_number)),
      '00100030', jsonb_build_object('vr', 'DA', 'Value', case when p.birth_date is null then '[]'::jsonb else jsonb_build_array(to_char(p.birth_date, 'YYYYMMDD')) end),
      '00100040', jsonb_build_object('vr', 'CS', 'Value', jsonb_build_array(coalesce(p.sex, 'O'))),
      '00321060', jsonb_build_object('vr', 'LO', 'Value', jsonb_build_array(left(o.exam_name, 64))),
      '00400002', jsonb_build_object('vr', 'DA', 'Value', jsonb_build_array(to_char(coalesce(o.scheduled_at, now()) at time zone 'UTC', 'YYYYMMDD'))),
      '00400003', jsonb_build_object('vr', 'TM', 'Value', jsonb_build_array(to_char(coalesce(o.scheduled_at, now()) at time zone 'UTC', 'HH24MISS'))),
      '0020000D', jsonb_build_object('vr', 'UI', 'Value', case when o.study_uid is null then '[]'::jsonb else jsonb_build_array(o.study_uid) end)
    ) order by o.urgency desc, coalesce(o.scheduled_at, o.created_at)), '[]'::jsonb) into r
    from imaging_orders o join patients p on p.id = o.patient_id
   where o.clinic_id = p_clinic and o.status in ('demandee', 'planifiee') and o.study_uid is null
     and (p_modality is null or dicom_modality(o.modality) = upper(p_modality))
     and coalesce(o.scheduled_at, o.created_at) > now() - interval '7 days';
  insert into pacs_events(clinic_id, kind, status, detail) values (p_clinic, 'worklist', 'ok', jsonb_array_length(r) || ' examen(s)' || coalesce(' — ' || p_modality, ''));
  return r;
end $$;

-- étude reçue par le PACS : rattachement à l'examen par le n° d'accès
create or replace function link_study(p_clinic uuid, p_accession text, p_study text, p_series integer, p_instances integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare o imaging_orders;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if p_study is null or p_study !~ '^[0-9.]{3,64}$' then
    insert into pacs_events(clinic_id, kind, accession, status, detail) values (p_clinic, 'etude', p_accession, 'erreur', 'StudyInstanceUID invalide');
    return jsonb_build_object('status', 'erreur', 'detail', 'StudyInstanceUID invalide');
  end if;
  select * into o from imaging_orders where clinic_id = p_clinic and number = upper(trim(coalesce(p_accession, ''))) and status <> 'annulee' for update;
  if o.id is null then
    insert into pacs_events(clinic_id, kind, accession, status, detail) values (p_clinic, 'etude', p_accession, 'inconnu', 'N° d''accès inconnu');
    return jsonb_build_object('status', 'inconnu', 'detail', 'N° d''accès inconnu');
  end if;
  update imaging_orders set study_uid = p_study, study_series = p_series, study_instances = p_instances, study_received_at = now(),
         -- examen non irradiant : réalisé à réception des images ; irradiant : le manipulateur saisit la dose
         status = case when status in ('demandee', 'planifiee') and not coalesce(ionizing, false) then 'realisee' else status end,
         performed_at = case when status in ('demandee', 'planifiee') and not coalesce(ionizing, false) then coalesce(performed_at, now()) else performed_at end,
         updated_at = now()
   where id = o.id;
  insert into pacs_events(clinic_id, kind, accession, order_id, status, detail) values (p_clinic, 'etude', p_accession, o.id, 'ok', coalesce(p_instances, 0) || ' image(s)');
  return jsonb_build_object('status', 'ok', 'order_id', o.id);
end $$;

revoke all on function set_pacs(text, text, text, text), pacs_has_key() from public, anon;
grant execute on function set_pacs(text, text, text, text), pacs_has_key() to authenticated;
revoke all on function dicom_worklist(uuid, text), link_study(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function dicom_worklist(uuid, text), link_study(uuid, text, text, integer, integer) to service_role;
grant execute on function dicom_modality(text) to authenticated, service_role;
