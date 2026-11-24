-- Lot 96 : connecteurs réels. Journal des essais de connexion, SMS par l'API Orange.

create table if not exists connector_calls (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  at timestamptz not null default now(),
  connector text not null,
  operation text not null,
  ok boolean not null,
  ms int,
  detail text,
  actor_id uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists connector_calls_clinic_at on connector_calls(clinic_id, at desc);
alter table connector_calls enable row level security;
grant select, insert on connector_calls to authenticated;
grant all on connector_calls to service_role;
drop policy if exists connector_calls_read on connector_calls;
create policy connector_calls_read on connector_calls for select using (clinic_id = current_clinic_id() and has_role('admin'));
drop policy if exists connector_calls_write on connector_calls;
create policy connector_calls_write on connector_calls for insert with check (clinic_id = current_clinic_id() and has_role('admin'));

-- SMS : passerelle générique (api) ou API SMS d'Orange (orange)
alter table messaging_settings drop constraint if exists messaging_settings_mode_check;
alter table messaging_settings add constraint messaging_settings_mode_check check (mode in ('desactive', 'simulation', 'api', 'orange'));
