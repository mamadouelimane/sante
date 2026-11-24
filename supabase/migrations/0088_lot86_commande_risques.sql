-- Lot 86 : centre de commande (flux de patients en temps réel) et liste de travail des patients à risque.
-- Les signaux de risque sont calculés à la lecture ; l'équipe accuse réception d'un signal (pris en charge), ce qui le
-- retire de la liste pendant 12 heures, sauf aggravation.

create table if not exists risk_acks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  signal text not null check (signal in ('news2', 'constantes', 'biologie', 'sejour', 'reamission', 'denutrition', 'sans_diagnostic')),
  level int not null default 0,          -- niveau du signal au moment de l'accusé (une aggravation le fait réapparaître)
  note text check (note is null or length(note) <= 300),
  acked_by uuid references profiles(id) on delete set null default auth.uid(),
  acked_at timestamptz not null default now()
);
create index if not exists risk_acks_adm on risk_acks(admission_id, signal, acked_at desc);
alter table risk_acks enable row level security;
drop policy if exists risk_acks_select on risk_acks;
create policy risk_acks_select on risk_acks for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'direction'));
revoke all on risk_acks from anon;
grant select on risk_acks to authenticated;
grant all on risk_acks to service_role;
drop trigger if exists risk_acks_audit on risk_acks;
create trigger risk_acks_audit after insert on risk_acks for each row execute function trg_audit();

create or replace function ack_risk(p_admission uuid, p_signal text, p_level int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from admissions where id = p_admission and clinic_id = current_clinic_id() and status = 'en_cours') then raise exception 'Séjour introuvable ou clos'; end if;
  insert into risk_acks(clinic_id, admission_id, signal, level, note) values (current_clinic_id(), p_admission, p_signal, coalesce(p_level, 0), nullif(trim(p_note), ''));
end $$;

-- Seuils d'alerte du centre de commande, réglables par la direction.
create table if not exists command_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  occupancy_alert int not null default 90 check (occupancy_alert between 50 and 100),
  er_wait_alert_min int not null default 60 check (er_wait_alert_min between 10 and 600),
  bed_request_alert_min int not null default 120 check (bed_request_alert_min between 10 and 1440),
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table command_settings enable row level security;
drop policy if exists command_settings_select on command_settings;
create policy command_settings_select on command_settings for select using (clinic_id = current_clinic_id());
revoke all on command_settings from anon;
grant select on command_settings to authenticated;
grant all on command_settings to service_role;

create or replace function set_command_settings(p_occ int, p_er int, p_bed int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à la direction'; end if;
  insert into command_settings(clinic_id, occupancy_alert, er_wait_alert_min, bed_request_alert_min, updated_by, updated_at)
  values (current_clinic_id(), p_occ, p_er, p_bed, auth.uid(), now())
  on conflict (clinic_id) do update set occupancy_alert = excluded.occupancy_alert, er_wait_alert_min = excluded.er_wait_alert_min,
    bed_request_alert_min = excluded.bed_request_alert_min, updated_by = auth.uid(), updated_at = now();
end $$;

revoke all on function ack_risk(uuid, text, int, text), set_command_settings(int, int, int) from public, anon;
grant execute on function ack_risk(uuid, text, int, text), set_command_settings(int, int, int) to authenticated, service_role;
