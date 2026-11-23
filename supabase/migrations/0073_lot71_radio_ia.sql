-- Lot 71 : pré-lecture des radiographies thoraciques par l'IA (Gemini), relue et signée par le radiologue.
-- L'image n'est pas conservée ; la pré-lecture l'est (elle fait partie de la traçabilité du compte rendu),
-- avec la décision du radiologue : reprise dans le compte rendu, ou écartée avec un motif.

create table if not exists imaging_ai_reads (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  order_id uuid not null references imaging_orders(id) on delete cascade,
  provider text not null,
  model text not null,
  quality text check (quality in ('bonne', 'moyenne', 'insuffisante')),
  tb_suspicion text check (tb_suspicion in ('faible', 'moderee', 'forte', 'non_evaluable')),
  urgent boolean not null default false,
  findings text not null check (length(findings) <= 4000),
  conclusion text not null check (length(conclusion) <= 1000),
  anomalies jsonb not null default '[]'::jsonb,
  limits text,
  decision text check (decision in ('reprise', 'ecartee')),
  decision_note text,
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists imaging_ai_reads_order on imaging_ai_reads(order_id, created_at desc);
alter table imaging_ai_reads enable row level security;
drop policy if exists imaging_ai_reads_select on imaging_ai_reads;
create policy imaging_ai_reads_select on imaging_ai_reads for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'imagerie', 'direction', 'qualite'));
revoke all on imaging_ai_reads from anon;
grant select on imaging_ai_reads to authenticated;
grant all on imaging_ai_reads to service_role;
drop trigger if exists imaging_ai_reads_audit on imaging_ai_reads;
create trigger imaging_ai_reads_audit after insert or update or delete on imaging_ai_reads for each row execute function trg_audit();

create or replace function save_ai_read(p_order uuid, p_provider text, p_model text, p_quality text, p_tb text, p_urgent boolean,
  p_findings text, p_conclusion text, p_anomalies jsonb, p_limits text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; o imaging_orders;
begin
  if not has_role('admin', 'medecin', 'imagerie') then raise exception 'Réservé au service d''imagerie'; end if;
  select * into o from imaging_orders where id = p_order and clinic_id = current_clinic_id();
  if o.id is null then raise exception 'Examen introuvable'; end if;
  if o.status <> 'realisee' then raise exception 'La pré-lecture n''est possible que sur un examen réalisé et non encore validé'; end if;
  insert into imaging_ai_reads(clinic_id, order_id, provider, model, quality, tb_suspicion, urgent, findings, conclusion, anomalies, limits)
  values (o.clinic_id, o.id, p_provider, p_model, p_quality, p_tb, coalesce(p_urgent, false), left(p_findings, 4000), left(p_conclusion, 1000),
          coalesce(p_anomalies, '[]'::jsonb), left(p_limits, 500))
  returning id into v;
  return v;
end $$;

create or replace function decide_ai_read(p_read uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r imaging_ai_reads;
begin
  if not has_role('admin', 'medecin', 'imagerie') then raise exception 'Réservé au service d''imagerie'; end if;
  select * into r from imaging_ai_reads where id = p_read and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Pré-lecture introuvable'; end if;
  if r.decision is not null then raise exception 'Décision déjà enregistrée'; end if;
  if p_decision not in ('reprise', 'ecartee') then raise exception 'Décision inconnue'; end if;
  if p_decision = 'ecartee' and coalesce(trim(p_note), '') = '' then raise exception 'Indiquez pourquoi la pré-lecture est écartée'; end if;
  update imaging_ai_reads set decision = p_decision, decision_note = nullif(trim(p_note), ''), decided_by = auth.uid(), decided_at = now() where id = r.id;
  insert into ai_suggestions(clinic_id, kind, engine, patient_id, suggestion, evidence, decision, comment)
  select r.clinic_id, 'radio', r.provider || ':' || r.model, o.patient_id, left(r.conclusion, 300), 'suspicion TB : ' || coalesce(r.tb_suspicion, '—'),
         case when p_decision = 'reprise' then 'acceptee' else 'refusee' end, nullif(trim(p_note), '')
    from imaging_orders o where o.id = r.order_id;
end $$;

revoke all on function save_ai_read(uuid, text, text, text, text, boolean, text, text, jsonb, text), decide_ai_read(uuid, text, text) from public, anon;
grant execute on function save_ai_read(uuid, text, text, text, text, boolean, text, text, jsonb, text), decide_ai_read(uuid, text, text) to authenticated, service_role;
