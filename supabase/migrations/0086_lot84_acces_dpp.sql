-- Lot 84 : le patient voit qui a consulté son dossier et peut signaler un accès ;
-- envoi du résumé de séjour (document IPS) au dossier patient partagé national.

create table if not exists patient_access_reports (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  access_id bigint not null references access_log(id) on delete cascade,
  note text check (note is null or length(note) <= 500),
  status text not null default 'ouvert' check (status in ('ouvert', 'justifie', 'abusif')),
  response text,
  handled_by uuid references profiles(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (access_id)
);
create index if not exists patient_access_reports_clinic on patient_access_reports(clinic_id, status);
alter table patient_access_reports enable row level security;
drop policy if exists patient_access_reports_select on patient_access_reports;
create policy patient_access_reports_select on patient_access_reports for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction'));
revoke all on patient_access_reports from anon;
grant select on patient_access_reports to authenticated;
grant all on patient_access_reports to service_role;
drop trigger if exists patient_access_reports_audit on patient_access_reports;
create trigger patient_access_reports_audit after insert or update on patient_access_reports for each row execute function trg_audit();

create or replace function answer_access_report(p_report uuid, p_status text, p_response text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à la direction'; end if;
  if p_status not in ('justifie', 'abusif') then raise exception 'Décision inconnue'; end if;
  if coalesce(trim(p_response), '') = '' then raise exception 'Une réponse au patient est obligatoire'; end if;
  update patient_access_reports set status = p_status, response = trim(p_response), handled_by = auth.uid(), handled_at = now()
   where id = p_report and clinic_id = current_clinic_id() and status = 'ouvert';
  if not found then raise exception 'Signalement introuvable ou déjà traité'; end if;
end $$;

create table if not exists dpp_submissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  mode text not null check (mode in ('simulation', 'api')),
  status text not null check (status in ('accepte', 'rejete', 'erreur')),
  reference text,
  error text,
  payload_sha text,
  sent_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists dpp_submissions_patient on dpp_submissions(patient_id, created_at desc);
create index if not exists dpp_submissions_admission on dpp_submissions(admission_id);
alter table dpp_submissions enable row level security;
drop policy if exists dpp_submissions_select on dpp_submissions;
create policy dpp_submissions_select on dpp_submissions for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'medecin', 'infirmier', 'accueil'));
revoke all on dpp_submissions from anon;
grant select on dpp_submissions to authenticated;
grant all on dpp_submissions to service_role;
drop trigger if exists dpp_submissions_audit on dpp_submissions;
create trigger dpp_submissions_audit after insert on dpp_submissions for each row execute function trg_audit();

revoke all on function answer_access_report(uuid, text, text) from public, anon;
grant execute on function answer_access_report(uuid, text, text) to authenticated, service_role;
