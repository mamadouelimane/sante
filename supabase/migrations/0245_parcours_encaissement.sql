create or replace function admit_with_emergency_link(
  p_patient uuid, p_ward uuid, p_bed uuid, p_doctor uuid, p_source text,
  p_reason text, p_diagnosis text, p_rights boolean, p_companion boolean, p_emergency uuid
) returns uuid language plpgsql security invoker set search_path = public as $$
declare
  c uuid := current_clinic_id();
  w uuid := p_ward;
  emergency er_visits%rowtype;
  result uuid;
begin
  if c is null or not has_role('admin','medecin','infirmier','accueil') then raise exception 'Accès admission requis'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = c) then raise exception 'Patient introuvable'; end if;
  if p_emergency is not null then
    select * into emergency from er_visits where id = p_emergency and clinic_id = c and patient_id = p_patient for update;
    if not found then raise exception 'Passage aux urgences introuvable pour ce patient'; end if;
    if emergency.admission_id is not null then return emergency.admission_id; end if;
    if emergency.status = 'sorti' then raise exception 'Ce passage aux urgences est déjà terminé'; end if;
  end if;
  if p_bed is not null then
    select ward_id into w from beds where id = p_bed and clinic_id = c;
    if not found then raise exception 'Lit introuvable'; end if;
  end if;
  if not exists (select 1 from wards where id = w and clinic_id = c) then raise exception 'Unité introuvable'; end if;
  if p_doctor is not null and not exists (select 1 from profiles where id = p_doctor and clinic_id = c)
  then raise exception 'Médecin introuvable'; end if;
  insert into admissions(clinic_id, patient_id, ward_id, bed_id, doctor_id, source, reason, diagnosis, rights_checked, companion, created_by)
  values(c, p_patient, w, p_bed, p_doctor,
    case when p_emergency is null then p_source else 'urgences' end,
    p_reason, p_diagnosis, coalesce(p_rights,false), coalesce(p_companion,false), auth.uid())
  returning id into result;
  if p_emergency is not null then
    update er_visits set status = 'sorti', orientation = 'hospitalisation', admission_id = result
      where id = p_emergency and clinic_id = c;
    if not found then raise exception 'Impossible de relier le passage aux urgences'; end if;
  end if;
  return result;
end $$;

create table if not exists cashier_collections (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  patient_id uuid not null references patients(id),
  session_id uuid not null references cash_sessions(id),
  cashier_id uuid not null references profiles(id),
  request_id uuid not null,
  method text not null check (method in ('especes','carte','autre')),
  reference text,
  allocation jsonb not null,
  created_at timestamptz not null default now(),
  unique (clinic_id, cashier_id, request_id)
);
alter table payments add column if not exists collection_id uuid references cashier_collections(id);
create index if not exists payments_collection_idx on payments(collection_id) where collection_id is not null;
alter table cashier_collections enable row level security;
create policy cashier_collection_read on cashier_collections for select to authenticated using (
  clinic_id = current_clinic_id() and (cashier_id = auth.uid() or has_role('admin','direction','comptable'))
);
grant select on cashier_collections to authenticated;

-- All payment entry points, including mobile confirmations, serialize on the invoice.
create or replace function trg_payment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_inv invoices%rowtype; v_paid bigint; v_sess uuid;
begin
  select * into v_inv from invoices where id = new.invoice_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if v_inv.status = 'annulee' then raise exception 'Facture annulée : paiement impossible'; end if;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = new.invoice_id and id <> new.id;
  if v_paid + new.amount > v_inv.total - v_inv.payer_amount then
    raise exception 'Le paiement dépasse le reste à charge du patient (% FCFA)', v_inv.total - v_inv.payer_amount - v_paid;
  end if;
  if tg_op = 'INSERT' and new.session_id is not null then
    perform 1 from cash_sessions where id = new.session_id and clinic_id = new.clinic_id
      and cashier_id = new.received_by and closed_at is null for update;
    if not found then raise exception 'Session de caisse indisponible'; end if;
  elsif tg_op = 'INSERT' and new.received_by is not null then
    select id into v_sess from cash_sessions where cashier_id = new.received_by and clinic_id = new.clinic_id
      and closed_at is null for update;
    if v_sess is null then
      insert into cash_sessions(clinic_id, cashier_id, auto_opened) values (new.clinic_id, new.received_by, true) returning id into v_sess;
    end if;
    new.session_id := v_sess;
  end if;
  return new;
end $$;

create or replace function collect_patient_invoices(
  p_patient uuid, p_request uuid, p_method text, p_reference text, p_lines jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); s uuid; existing cashier_collections%rowtype; result uuid; n int;
begin
  if c is null or not has_role('admin','accueil','caisse') then raise exception 'Accès caisse requis'; end if;
  if p_method is null or p_method not in ('especes','carte','autre') then raise exception 'Moyen de paiement invalide'; end if;
  if p_request is null or jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Versement incomplet'; end if;
  n := jsonb_array_length(p_lines);
  if n not between 1 and 50 or (select count(distinct invoice_id) from jsonb_to_recordset(p_lines) as l(invoice_id uuid)) <> n
    or exists (select 1 from jsonb_to_recordset(p_lines) as l(amount integer) where amount is null or amount <= 0)
  then raise exception 'Ventilation du versement invalide'; end if;

  perform pg_advisory_xact_lock(hashtextextended(c::text || ':' || auth.uid()::text || ':' || p_request::text, 0));
  select * into existing from cashier_collections where clinic_id = c and cashier_id = auth.uid() and request_id = p_request;
  if found then
    if existing.patient_id = p_patient and existing.method = p_method and existing.allocation = p_lines
      and existing.reference is not distinct from p_reference then return existing.id; end if;
    raise exception 'Ce versement a déjà été enregistré avec une autre ventilation';
  end if;

  perform i.id from invoices i join jsonb_to_recordset(p_lines) as l(invoice_id uuid) on l.invoice_id = i.id
  where i.clinic_id = c and i.patient_id = p_patient order by i.id for update of i;
  if (select count(*) from invoices i join jsonb_to_recordset(p_lines) as l(invoice_id uuid) on l.invoice_id = i.id
      where i.clinic_id = c and i.patient_id = p_patient) <> n then raise exception 'Facture hors du dossier patient'; end if;

  select id into s from cash_sessions where clinic_id = c and cashier_id = auth.uid() and closed_at is null for update;
  if s is null then raise exception 'Ouvrez votre session de caisse avant d’encaisser'; end if;

  insert into cashier_collections(clinic_id,patient_id,session_id,cashier_id,request_id,method,reference,allocation)
  values(c,p_patient,s,auth.uid(),p_request,p_method,p_reference,p_lines) returning id into result;
  insert into payments(clinic_id, invoice_id, amount, method, reference, received_by, session_id, collection_id)
  select c, invoice_id, amount, p_method, p_reference, auth.uid(), s, result
  from jsonb_to_recordset(p_lines) as l(invoice_id uuid, amount integer) order by invoice_id;
  return result;
end $$;
revoke all on function admit_with_emergency_link(uuid,uuid,uuid,uuid,text,text,text,boolean,boolean,uuid),
  collect_patient_invoices(uuid,uuid,text,text,jsonb) from public,anon;
grant execute on function admit_with_emergency_link(uuid,uuid,uuid,uuid,text,text,text,boolean,boolean,uuid),
  collect_patient_invoices(uuid,uuid,text,text,jsonb) to authenticated;
-- Read the completed, unbilled acts after serializing requests for this patient.
create or replace function bill_external_acts(p_patient uuid)
returns uuid language plpgsql security invoker set search_path = public as $$
declare c uuid := current_clinic_id(); result uuid;
begin
  if c is null or not has_role('admin','accueil','caisse') then raise exception 'Accès facturation requis'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = c) then raise exception 'Patient introuvable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(c::text || ':' || p_patient::text || ':actes-externes', 0));
  insert into invoices(clinic_id,patient_id,created_by)
  values(c,p_patient,auth.uid()) returning id into result;
  insert into invoice_items(clinic_id,invoice_id,kind,ref_id,label,quantity,unit_price,base_price)
  select c,result,u.kind,u.ref_id,u.label,u.quantity,u.unit_price,u.unit_price
  from unbilled_items(p_patient,null) u;
  if not found then raise exception 'Aucun acte externe ne reste à facturer pour ce patient'; end if;
  return result;
end $$;
revoke all on function bill_external_acts(uuid) from public,anon;
grant execute on function bill_external_acts(uuid) to authenticated;
