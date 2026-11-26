-- Lot 130 : relation patient.
--   1. Registre des réclamations : accusé de réception par SMS/WhatsApp, délai de réponse, escalade à la direction,
--      lien vers la gestion des événements indésirables (qualité).
--   2. Devis : reste à charge exact (taux de la convention par type de prestation, plafond annuel restant,
--      gratuité par l'âge, bon de prise en charge exigé).
--   3. Échéanciers de paiement sur facture, avec rappels avant et après chaque échéance.
--   4. Relevé de compte du patient envoyé par SMS/WhatsApp (lien vers l'espace patient).

alter table outbound_messages alter column patient_id drop not null;
alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check check (kind in
  ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance', 'messagerie', 'rappel_vaccin', 'rappel_cpn', 'rappel_suivi', 'resultat',
   'reclamation', 'echeance', 'releve'));

-- 1. Réclamations -------------------------------------------------------------------------------------------------
create table if not exists complaint_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  response_days integer not null default 15 check (response_days between 1 and 90),
  ack_message boolean not null default true,
  updated_at timestamptz not null default now()
);
select apply_tenant_policies('complaint_settings', array['admin', 'qualite']::staff_role[]);
grant select, insert, update on complaint_settings to authenticated;
grant all on complaint_settings to service_role;

create table if not exists complaints (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null default 0,
  patient_id uuid references patients(id) on delete set null,
  complainant text not null check (length(trim(complainant)) between 2 and 120),
  relation text not null default 'patient' check (relation in ('patient', 'famille', 'accompagnant', 'autre')),
  phone text,
  channel text not null default 'guichet' check (channel in ('guichet', 'telephone', 'whatsapp', 'courrier', 'email', 'portail', 'registre')),
  category text not null check (category in ('accueil', 'attente', 'soins', 'facturation', 'hygiene', 'comportement', 'confidentialite', 'restauration', 'autre')),
  severity text not null default 'mineure' check (severity in ('mineure', 'majeure', 'grave')),
  department_id uuid references departments(id) on delete set null,
  description text not null check (length(trim(description)) between 5 and 4000),
  received_at timestamptz not null default now(),
  due_at timestamptz not null default now(),
  status text not null default 'recue' check (status in ('recue', 'en_cours', 'repondue', 'close')),
  assigned_to uuid references profiles(id) on delete set null,
  response text,
  responded_at timestamptz,
  responded_by uuid references profiles(id) on delete set null,
  escalated_at timestamptz,
  incident_id uuid references incidents(id) on delete set null,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists complaints_clinic on complaints(clinic_id, status, due_at);
select apply_tenant_policies('complaints', array['admin', 'qualite', 'accueil', 'direction', 'communication', 'secretariat']::staff_role[]);
drop policy if exists complaints_select on complaints;
create policy complaints_select on complaints for select using (clinic_id = current_clinic_id() and has_role('admin', 'qualite', 'accueil', 'direction', 'communication', 'secretariat'));
grant select, insert, update on complaints to authenticated;
grant all on complaints to service_role;

create or replace function complaints_before() returns trigger
language plpgsql security definer set search_path = public as $$
declare d integer;
begin
  if tg_op = 'INSERT' then
    new.number := next_counter(new.clinic_id, 'reclamation');
    select response_days into d from complaint_settings where clinic_id = new.clinic_id;
    new.due_at := new.received_at + make_interval(days => coalesce(d, 15));
    new.phone := coalesce(normalize_phone_sn(new.phone), case when new.patient_id is not null then contact_phone(new.patient_id) end);
  else
    new.phone := normalize_phone_sn(new.phone);
    if new.status in ('repondue', 'close') and old.status not in ('repondue', 'close') and new.response is null then
      raise exception 'Saisissez la réponse apportée avant de clore la réclamation';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists complaints_before on complaints;
create trigger complaints_before before insert or update on complaints for each row execute function complaints_before();

-- Message au réclamant (accusé de réception ou réponse), si la messagerie est active et qu'un numéro est connu.
create or replace function complaint_message(p_id uuid, p_stage text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r complaints%rowtype; s messaging_settings%rowtype; c clinics%rowtype; body text;
begin
  select * into r from complaints where id = p_id;
  select * into s from messaging_settings where clinic_id = r.clinic_id;
  if r.phone is null or not found or s.mode = 'desactive' then return false; end if;
  if r.patient_id is not null and exists (select 1 from patients where id = r.patient_id and (reminders_opt_out or deceased_at is not null)) then return false; end if;
  select * into c from clinics where id = r.clinic_id;
  body := case p_stage
    when 'accuse' then 'Bonjour, ' || c.name || ' a bien reçu votre réclamation n° ' || r.number || ' du ' || to_char(r.received_at, 'DD/MM/YYYY')
      || '. Une réponse vous sera apportée au plus tard le ' || to_char(r.due_at, 'DD/MM/YYYY') || '.' || coalesce(' Contact : ' || c.phone, '')
    else 'Bonjour, une réponse a été apportée à votre réclamation n° ' || r.number || ' auprès de ' || c.name || '.'
      || coalesce(' Pour en parler : ' || c.phone || '.', '') || ' Merci de nous avoir aidés à progresser.' end;
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  values (r.clinic_id, r.patient_id, 'reclamation', s.channel, r.phone, left(body, 640), 'reclamation:' || r.id || ':' || p_stage)
  on conflict (dedupe_key) do nothing;
  return true;
end $$;

create or replace function complaints_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if coalesce((select ack_message from complaint_settings where clinic_id = new.clinic_id), true) then perform complaint_message(new.id, 'accuse'); end if;
    if new.severity = 'grave' then
      perform notify_staff(new.clinic_id, array['direction', 'qualite']::staff_role[], 'critical', 'Réclamation grave n° ' || new.number,
        left(new.description, 200), '/qualite/reclamations/' || new.id, new.patient_id);
    end if;
  elsif new.status = 'repondue' and old.status <> 'repondue' then
    perform complaint_message(new.id, 'reponse');
  end if;
  return null;
end $$;
drop trigger if exists complaints_after on complaints;
create trigger complaints_after after insert or update on complaints for each row execute function complaints_after();

-- Escalade : réclamation sans réponse à l'échéance → alerte à la direction et à la qualité (une fois).
create or replace function escalate_complaints(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé à la tâche planifiée'; end if;
  if p_clinic is not null and p_clinic <> current_clinic_id() then raise exception 'Droits insuffisants'; end if;
  for r in select * from complaints where (p_clinic is null or clinic_id = p_clinic) and status in ('recue', 'en_cours')
           and due_at < now() and escalated_at is null for update skip locked loop
    perform notify_staff(r.clinic_id, array['direction', 'qualite']::staff_role[], 'warn', 'Réclamation n° ' || r.number || ' hors délai',
      'Sans réponse depuis le ' || to_char(r.due_at, 'DD/MM/YYYY') || ' : ' || left(r.description, 160), '/qualite/reclamations/' || r.id, r.patient_id);
    update complaints set escalated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Déclaration en événement indésirable (soins, hygiène, confidentialité…) pour analyse des causes.
create or replace function complaint_to_incident(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare r complaints%rowtype; i uuid;
begin
  if not has_role('admin', 'qualite') then raise exception 'Réservé à la qualité'; end if;
  select * into r from complaints where id = p_id and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Réclamation introuvable'; end if;
  if r.incident_id is not null then return r.incident_id; end if;
  insert into incidents(clinic_id, category, severity, occurred_at, department_id, patient_id, description, reported_by)
  values (r.clinic_id, case r.category when 'soins' then 'soins' when 'hygiene' then 'infection' else 'autre' end,
          case r.severity when 'grave' then 4 when 'majeure' then 3 else 2 end, r.received_at, r.department_id, r.patient_id,
          'Réclamation n° ' || r.number || ' (' || r.category || ') : ' || r.description, auth.uid())
  returning id into i;
  update complaints set incident_id = i, status = case when status = 'recue' then 'en_cours' else status end where id = p_id;
  return i;
end $$;

-- 2. Devis : reste à charge exact -------------------------------------------------------------------------------
create or replace function quote_estimate(p_quote uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q quotes%rowtype; pa patients%rowtype; y payers%rowtype; v_sub integer; v_total integer; v_payer integer := 0; v_cov numeric;
        v_payer_id uuid; v_rate integer; v_scheme record; v_used integer; v_left integer; v_capped integer := 0; v_age integer;
        v_conv boolean := true; v_voucher record;
begin
  select null::uuid as id, null::uuid as payer_id, null::text as name, false as requires_referral, false as use_convention into v_scheme;
  select null::text as number, null::integer as max_amount into v_voucher;
  select * into q from quotes where id = p_quote and clinic_id = current_clinic_id();
  if not found then return null; end if;
  select * into pa from patients where id = q.patient_id;
  select coalesce(sum(quantity * unit_price), 0) into v_sub from quote_items where quote_id = p_quote;
  v_total := greatest(v_sub - q.discount, 0);
  v_payer_id := q.payer_id; v_rate := q.coverage_rate;
  if v_payer_id is null and pa.birth_date is not null then
    v_age := extract(year from age(current_date, pa.birth_date))::integer;
    select f.id, f.payer_id, f.name, f.requires_referral, f.use_convention into v_scheme from free_care_schemes f join payers py on py.id = f.payer_id and py.active
     where f.clinic_id = q.clinic_id and f.active and ((f.rule = 'age_min' and v_age >= f.age_limit) or (f.rule = 'age_max' and v_age <= f.age_limit))
     order by f.code limit 1;
    if found then v_payer_id := v_scheme.payer_id; v_rate := 100; v_conv := coalesce(v_scheme.use_convention, false); end if;
  end if;
  if v_payer_id is not null then
    select * into y from payers where id = v_payer_id;
    if v_conv and v_sub > 0 and exists (select 1 from payer_rules where payer_id = v_payer_id) then
      select sum(it.quantity * it.unit_price * case when r.kind is null then v_rate when r.covered then coalesce(r.rate, v_rate) else 0 end / 100.0) into v_cov
      from quote_items it left join payer_rules r on r.payer_id = v_payer_id and r.kind = it.kind where it.quote_id = p_quote;
      v_payer := round(coalesce(v_cov, 0) * v_total / v_sub)::integer;
    else
      v_payer := round(v_total * v_rate / 100.0)::integer;
    end if;
    if v_scheme.id is null and y.annual_ceiling is not null then
      select coalesce(sum(payer_amount), 0) into v_used from invoices
       where patient_id = q.patient_id and payer_id = v_payer_id and status <> 'annulee' and free_care_scheme_id is null
         and extract(year from issued_at) = extract(year from current_date);
      v_left := greatest(y.annual_ceiling - v_used, 0);
      if v_payer > v_left then v_capped := v_payer - v_left; v_payer := v_left; end if;
    end if;
    if v_scheme.id is null and y.voucher_required then
      select number, max_amount into v_voucher from care_vouchers where patient_id = q.patient_id and payer_id = v_payer_id and status = 'valide'
        and valid_until >= current_date order by valid_until limit 1;
      if v_voucher.max_amount is not null and v_payer > v_voucher.max_amount then v_capped := v_capped + v_payer - v_voucher.max_amount; v_payer := v_voucher.max_amount; end if;
    end if;
  end if;
  return jsonb_build_object('sub', v_sub, 'total', v_total, 'payer', v_payer, 'patient', v_total - v_payer, 'payer_name', y.name, 'rate', v_rate,
    'convention', v_payer_id is not null and v_conv and exists (select 1 from payer_rules where payer_id = v_payer_id),
    'scheme', v_scheme.name, 'referral_required', coalesce(v_scheme.requires_referral, false),
    'ceiling', y.annual_ceiling, 'ceiling_left', v_left, 'capped', v_capped,
    'voucher_required', v_scheme.id is null and coalesce(y.voucher_required, false), 'voucher', v_voucher.number,
    'lines', coalesce((select jsonb_agg(jsonb_build_object('label', it.label, 'kind', it.kind, 'amount', it.quantity * it.unit_price,
        'rate', case when v_payer_id is null then 0 when not v_conv or r.kind is null then v_rate when r.covered then coalesce(r.rate, v_rate) else 0 end) order by it.label)
      from quote_items it left join payer_rules r on r.payer_id = v_payer_id and r.kind = it.kind and v_conv where it.quote_id = p_quote), '[]'::jsonb));
end $$;

-- 3. Échéanciers ------------------------------------------------------------------------------------------------
create table if not exists payment_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete restrict,
  invoice_id uuid not null references invoices(id) on delete restrict,
  amount integer not null check (amount > 0),
  start_paid integer not null default 0,
  status text not null default 'actif' check (status in ('actif', 'solde', 'annule')),
  note text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists payment_plans_active on payment_plans(invoice_id) where status = 'actif';
create table if not exists payment_plan_installments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  plan_id uuid not null references payment_plans(id) on delete cascade,
  seq integer not null,
  due_date date not null,
  amount integer not null check (amount > 0),
  unique (plan_id, seq)
);
select apply_tenant_policies('payment_plans', array['admin', 'caisse', 'comptable']::staff_role[]);
select apply_tenant_policies('payment_plan_installments', array['admin', 'caisse', 'comptable']::staff_role[]);
grant select, insert, update on payment_plans, payment_plan_installments to authenticated;
grant all on payment_plans, payment_plan_installments to service_role;

create or replace function create_payment_plan(p_invoice uuid, p_count integer, p_first date, p_every_days integer, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype; v_rest integer; v_plan uuid; v_part integer; k integer;
begin
  if not has_role('admin', 'caisse', 'comptable') then raise exception 'Réservé à la caisse et à la comptabilité'; end if;
  if p_count not between 2 and 24 then raise exception 'De 2 à 24 échéances'; end if;
  if p_every_days not between 7 and 92 then raise exception 'Intervalle de 7 à 92 jours'; end if;
  if p_first < current_date then raise exception 'La première échéance ne peut pas être passée'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if i.status in ('annulee', 'payee') then raise exception 'Facture soldée ou annulée'; end if;
  v_rest := i.patient_amount - i.paid;
  if v_rest < p_count * 100 then raise exception 'Reste à payer trop faible pour % échéances', p_count; end if;
  if exists (select 1 from payment_plans where invoice_id = p_invoice and status = 'actif') then raise exception 'Un échéancier est déjà en cours sur cette facture'; end if;
  insert into payment_plans(clinic_id, patient_id, invoice_id, amount, start_paid, note) values (i.clinic_id, i.patient_id, p_invoice, v_rest, i.paid, nullif(trim(p_note), ''))
  returning id into v_plan;
  v_part := (v_rest / p_count / 100) * 100;   -- arrondi à la centaine, le solde sur la dernière échéance
  for k in 1..p_count loop
    insert into payment_plan_installments(clinic_id, plan_id, seq, due_date, amount)
    values (i.clinic_id, v_plan, k, p_first + (k - 1) * p_every_days, case when k = p_count then v_rest - v_part * (p_count - 1) else v_part end);
  end loop;
  return v_plan;
end $$;

-- Échéances avec leur couverture : les paiements reçus depuis la création couvrent les échéances dans l'ordre.
create or replace function payment_plan_schedule(p_plan uuid)
returns table(id uuid, seq integer, due_date date, amount integer, covered integer, state text)
language sql stable set search_path = public as $$
  with p as (select pl.*, greatest(i.paid - pl.start_paid, 0) as got from payment_plans pl join invoices i on i.id = pl.invoice_id where pl.id = p_plan),
  s as (select x.*, sum(x.amount) over (order by x.seq) as cum from payment_plan_installments x where x.plan_id = p_plan)
  select s.id, s.seq, s.due_date, s.amount,
         least(s.amount, greatest(p.got - (s.cum - s.amount), 0))::integer,
         case when p.got >= s.cum then 'payee' when p.status <> 'actif' then p.status when s.due_date < current_date then 'en_retard' else 'a_venir' end
  from s cross join p order by s.seq
$$;

create or replace function invoices_plan_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'payee' and old.status <> 'payee' then update payment_plans set status = 'solde' where invoice_id = new.id and status = 'actif'; end if;
  if new.status = 'annulee' and old.status <> 'annulee' then update payment_plans set status = 'annule' where invoice_id = new.id and status = 'actif'; end if;
  return null;
end $$;
drop trigger if exists invoices_plan_sync on invoices;
create trigger invoices_plan_sync after update of status on invoices for each row execute function invoices_plan_sync();

-- Rappels : 2 jours avant l'échéance, puis 3 jours après si elle n'est pas couverte.
create or replace function queue_plan_reminders(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé à la tâche planifiée'; end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin', 'caisse', 'comptable')) then raise exception 'Droits insuffisants'; end if;
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  select pl.clinic_id, pl.patient_id, 'echeance', s.channel, contact_phone(pa.id),
    left(case when e.due_date >= current_date
      then 'Bonjour ' || pa.first_name || ', échéance de ' || to_char(e.amount - e.covered, 'FM999G999G999') || ' FCFA le ' || to_char(e.due_date, 'DD/MM/YYYY')
           || ' (facture n° ' || i.number || ', ' || c.name || '). Règlement à la caisse ou par mobile money.'
      else 'Bonjour ' || pa.first_name || ', l''échéance du ' || to_char(e.due_date, 'DD/MM/YYYY') || ' (' || to_char(e.amount - e.covered, 'FM999G999G999')
           || ' FCFA, facture n° ' || i.number || ') n''est pas encore réglée. ' || c.name || coalesce(' : ' || c.phone, '') || '.' end, 640),
    'echeance:' || e.id || case when e.due_date >= current_date then ':avant' else ':retard' end
  from payment_plans pl
  cross join lateral payment_plan_schedule(pl.id) e
  join invoices i on i.id = pl.invoice_id
  join patients pa on pa.id = pl.patient_id
  join clinics c on c.id = pl.clinic_id
  join messaging_settings s on s.clinic_id = pl.clinic_id and s.mode <> 'desactive'
  where pl.status = 'actif' and (p_clinic is null or pl.clinic_id = p_clinic)
    and e.state <> 'payee' and (e.due_date between current_date and current_date + 2 or e.due_date between current_date - 10 and current_date - 3)
    and not pa.reminders_opt_out and pa.deceased_at is null and contact_phone(pa.id) is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 4. Relevé de compte par SMS/WhatsApp --------------------------------------------------------------------------
create or replace function queue_statement(p_patient uuid, p_link text) returns boolean
language plpgsql security definer set search_path = public as $$
declare pa patients%rowtype; s messaging_settings%rowtype; c clinics%rowtype; v_due integer; v_n integer; v_phone text;
begin
  if not has_role('admin', 'caisse', 'comptable', 'accueil') then raise exception 'Droits insuffisants'; end if;
  select * into pa from patients where id = p_patient and clinic_id = current_clinic_id();
  if not found then raise exception 'Patient introuvable'; end if;
  select * into s from messaging_settings where clinic_id = pa.clinic_id;
  if not found or s.mode = 'desactive' then raise exception 'La messagerie est désactivée (Paramètres › Messages)'; end if;
  v_phone := contact_phone(pa.id);
  if v_phone is null then raise exception 'Aucun numéro de téléphone valide pour ce patient'; end if;
  if pa.reminders_opt_out then raise exception 'Le patient a refusé les messages'; end if;
  select coalesce(sum(patient_amount - paid), 0), count(*) into v_due, v_n from invoices where patient_id = p_patient and status in ('impayee', 'partielle');
  select * into c from clinics where id = pa.clinic_id;
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  values (pa.clinic_id, pa.id, 'releve', s.channel, v_phone,
    left('Bonjour ' || pa.first_name || ', votre relevé chez ' || c.name || ' : ' ||
      case when v_due > 0 then to_char(v_due, 'FM999G999G999') || ' FCFA restent à régler sur ' || v_n || ' facture(s).' else 'aucun montant à régler. Merci.' end
      || case when p_link ~ '^https://' then ' Détail : ' || p_link else '' end, 640),
    'releve:' || pa.id || ':' || to_char(now(), 'YYYYMMDDHH24'))
  on conflict (dedupe_key) do nothing;
  return found;
end $$;

revoke all on function complaint_message(uuid, text), escalate_complaints(uuid), complaint_to_incident(uuid), quote_estimate(uuid),
  create_payment_plan(uuid, integer, date, integer, text), payment_plan_schedule(uuid), queue_plan_reminders(uuid), queue_statement(uuid, text) from public, anon;
grant execute on function escalate_complaints(uuid), complaint_to_incident(uuid), quote_estimate(uuid), create_payment_plan(uuid, integer, date, integer, text),
  payment_plan_schedule(uuid), queue_plan_reminders(uuid), queue_statement(uuid, text) to authenticated;
grant execute on function complaint_message(uuid, text), escalate_complaints(uuid), queue_plan_reminders(uuid), payment_plan_schedule(uuid) to service_role;
