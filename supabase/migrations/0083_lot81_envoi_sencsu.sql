-- Lot 81 : envoi électronique des bordereaux à SEN-CSU (Agence de la couverture maladie universelle).
-- Chaque facture du bordereau devient une ressource FHIR Claim ; le lot part en un Bundle. Trois modes : désactivé,
-- simulation (contrôles faits sur place, rien ne sort) et API (jeton dans l'environnement du serveur).
-- La réponse (accusé, rejets par facture) est tracée ; les factures rejetées repassent « à corriger ».

alter table national_connectors drop constraint if exists national_connectors_kind_check;
alter table national_connectors add constraint national_connectors_kind_check check (kind in ('csu', 'registre_patients', 'openhim', 'sencsu'));
alter table claim_batches add column if not exists remote_reference text;

create table if not exists claim_submissions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  batch_id uuid not null references claim_batches(id) on delete cascade,
  mode text not null check (mode in ('simulation', 'api')),
  status text not null check (status in ('accuse', 'rejet_partiel', 'rejete', 'erreur')),
  remote_reference text,
  claims int not null default 0,
  rejected int not null default 0,
  details jsonb not null default '[]'::jsonb,          -- [{"invoice": uuid, "number": n, "reason": "…"}]
  http_status int,
  error text,
  payload_sha256 text,
  sent_by uuid references profiles(id) on delete set null default auth.uid(),
  sent_at timestamptz not null default now()
);
create index if not exists claim_submissions_batch on claim_submissions(batch_id, sent_at desc);
alter table claim_submissions enable row level security;
drop policy if exists claim_submissions_select on claim_submissions;
create policy claim_submissions_select on claim_submissions for select using (clinic_id = current_clinic_id() and has_role('admin', 'caisse', 'comptable', 'direction'));
revoke all on claim_submissions from anon;
grant select on claim_submissions to authenticated;
grant all on claim_submissions to service_role;
drop trigger if exists claim_submissions_audit on claim_submissions;
create trigger claim_submissions_audit after insert or update or delete on claim_submissions for each row execute function trg_audit();

-- Enregistre la réponse : accusé → bordereau envoyé ; factures rejetées → retirées du bordereau, « rejetée » avec le motif.
create or replace function record_claim_submission(p_batch uuid, p_mode text, p_status text, p_reference text, p_claims int, p_details jsonb,
  p_http int, p_error text, p_sha text) returns uuid
language plpgsql security definer set search_path = public as $$
declare b claim_batches; v uuid; r record; n int := 0;
begin
  if not has_role('admin', 'caisse') then raise exception 'Réservé à la caisse'; end if;
  select * into b from claim_batches where id = p_batch and clinic_id = current_clinic_id();
  if b.id is null then raise exception 'Bordereau introuvable'; end if;
  if b.status not in ('preparee', 'envoyee') then raise exception 'Bordereau déjà réglé'; end if;
  if p_status <> 'erreur' then
    for r in select (x->>'invoice')::uuid as inv, x->>'reason' as reason from jsonb_array_elements(coalesce(p_details, '[]'::jsonb)) x loop
      update invoices set payer_status = 'rejetee', rejection_reason = left(coalesce(r.reason, 'Rejet de l''organisme'), 300), batch_id = null
       where id = r.inv and batch_id = b.id;
      if found then n := n + 1; end if;
    end loop;
    update claim_batches set status = 'envoyee', sent_at = coalesce(sent_at, now()), remote_reference = coalesce(p_reference, remote_reference),
           total = (select coalesce(sum(payer_amount), 0) from invoices where batch_id = b.id)
     where id = b.id;
  end if;
  insert into claim_submissions(clinic_id, batch_id, mode, status, remote_reference, claims, rejected, details, http_status, error, payload_sha256)
  values (b.clinic_id, b.id, p_mode, p_status, p_reference, coalesce(p_claims, 0), n, coalesce(p_details, '[]'::jsonb), p_http, left(p_error, 300), p_sha)
  returning id into v;
  return v;
end $$;

revoke all on function record_claim_submission(uuid, text, text, text, int, jsonb, int, text, text) from public, anon;
grant execute on function record_claim_submission(uuid, text, text, text, int, jsonb, int, text, text) to authenticated, service_role;
