create table if not exists porter_receipts (
  request_id uuid primary key references porter_requests(id),
  clinic_id uuid not null references clinics(id),
  received_by uuid not null references profiles(id),
  received_at timestamptz not null default now()
);
create table if not exists ambulance_handover_receipts (
  call_id uuid primary key references emergency_calls(id),
  emergency_visit_id uuid not null references er_visits(id),
  clinic_id uuid not null references clinics(id),
  received_by uuid not null references profiles(id),
  received_at timestamptz not null default now()
);
create table if not exists waste_incinerators (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  asset_code text not null check (length(trim(asset_code)) between 2 and 60),
  location text not null check (length(trim(location)) between 2 and 180),
  authorization_reference text not null check (length(trim(authorization_reference)) between 2 and 180),
  authorized_until date not null,
  created_at timestamptz not null default now(),
  created_by uuid not null references profiles(id),
  unique (clinic_id, asset_code)
);
create table if not exists waste_treatment_proofs (
  removal_id uuid primary key references waste_removals(id),
  clinic_id uuid not null references clinics(id),
  incinerator_id uuid references waste_incinerators(id),
  evidence_reference text not null check (length(trim(evidence_reference)) between 2 and 180),
  treated_on date not null,
  verified_by uuid not null references profiles(id),
  verified_at timestamptz not null default now()
);
alter table porter_receipts enable row level security;
alter table ambulance_handover_receipts enable row level security;
alter table waste_incinerators enable row level security;
alter table waste_treatment_proofs enable row level security;
create policy porter_receipts_read on porter_receipts for select to authenticated using (
  clinic_id = current_clinic_id() and exists(select 1 from porter_requests p where p.id = request_id)
);
create policy ambulance_handover_read on ambulance_handover_receipts for select to authenticated using (
  clinic_id = current_clinic_id() and exists(select 1 from emergency_calls e where e.id = call_id)
);
create policy waste_incinerators_read on waste_incinerators for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','technique','qualite','direction')
);
create policy waste_proof_read on waste_treatment_proofs for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','technique','qualite','direction')
);
grant select on porter_receipts, ambulance_handover_receipts, waste_incinerators, waste_treatment_proofs to authenticated;

create or replace function confirm_porter_receipt(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r porter_requests%rowtype;
begin
  if c is null or not has_role('admin','medecin','infirmier','imagerie','labo') then raise exception 'Réception réservée au personnel habilité'; end if;
  select * into r from porter_requests where id = p_request and clinic_id = c and status = 'arrivee';
  if not found then raise exception 'Arrivée à confirmer introuvable'; end if;
  if r.porter_id = auth.uid() then raise exception 'Le destinataire doit être distinct du transporteur'; end if;
  insert into porter_receipts(request_id,clinic_id,received_by) values(p_request,c,auth.uid())
  on conflict (request_id) do nothing;
end $$;

create or replace function confirm_ambulance_handover(p_call uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); e emergency_calls%rowtype;
begin
  if c is null or not has_role('admin','medecin','infirmier') then raise exception 'Transmission réservée au personnel habilité'; end if;
  select * into e from emergency_calls where id = p_call and clinic_id = c and arrived_at is not null;
  if not found or e.er_visit_id is null then raise exception 'Le passage aux urgences doit être enregistré'; end if;
  if not exists (select 1 from er_visits v where v.id = e.er_visit_id and v.clinic_id = c) then raise exception 'Passage aux urgences introuvable'; end if;
  insert into ambulance_handover_receipts(call_id,emergency_visit_id,clinic_id,received_by)
  values(p_call,e.er_visit_id,c,auth.uid()) on conflict (call_id) do nothing;
end $$;

create or replace function register_waste_incinerator(p_code text,p_location text,p_authorization text,p_until date)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not has_role('admin','qualite') then raise exception 'Accès qualité requis'; end if;
  insert into waste_incinerators(clinic_id,asset_code,location,authorization_reference,authorized_until,created_by)
  values(c,upper(trim(p_code)),trim(p_location),trim(p_authorization),p_until,auth.uid());
end $$;

create or replace function verify_waste_treatment(p_removal uuid,p_incinerator uuid,p_reference text,p_date date)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r waste_removals%rowtype;
begin
  if c is null or not has_role('admin','qualite') then raise exception 'Vérification réservée au personnel qualité habilité'; end if;
  select * into r from waste_removals where id = p_removal and clinic_id = c;
  if not found then raise exception 'Bordereau introuvable'; end if;
  if p_date is null or p_date < (r.removed_at at time zone 'UTC')::date or p_date > current_date then
    raise exception 'La date de traitement doit être comprise entre le bordereau et aujourd’hui';
  end if;
  if p_incinerator is not null and (r.treatment <> 'incineration' or not exists (
    select 1 from waste_incinerators i where i.id = p_incinerator and i.clinic_id = c and i.authorized_until >= p_date
  )) then raise exception 'Incinérateur ou autorisation incompatible avec ce bordereau'; end if;
  insert into waste_treatment_proofs(removal_id,clinic_id,incinerator_id,evidence_reference,treated_on,verified_by)
  values(p_removal,c,p_incinerator,trim(p_reference),p_date,auth.uid());
end $$;
revoke all on function confirm_porter_receipt(uuid), confirm_ambulance_handover(uuid),
  register_waste_incinerator(text,text,text,date), verify_waste_treatment(uuid,uuid,text,date) from public,anon;
grant execute on function confirm_porter_receipt(uuid), confirm_ambulance_handover(uuid),
  register_waste_incinerator(text,text,text,date), verify_waste_treatment(uuid,uuid,text,date) to authenticated;
create or replace function register_internal_waste_treatment(
  p_incinerator uuid,p_lots uuid[],p_manifest text,p_evidence text,p_date date
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  machine waste_incinerators%rowtype;
  v_weight numeric;
  v_streams text[];
  v_count integer;
  v_id uuid;
begin
  if c is null or not has_role('admin','qualite') then raise exception 'Accès qualité requis'; end if;
  if coalesce(cardinality(p_lots),0) not between 1 and 100 then raise exception 'Sélectionnez 1 à 100 lots'; end if;
  select * into machine from waste_incinerators where id = p_incinerator and clinic_id = c;
  if not found or p_date is null or p_date > current_date or p_date > machine.authorized_until then
    raise exception 'Incinérateur ou date incompatible avec l’autorisation enregistrée';
  end if;

  -- Serialize competing allocations, including external removal updates.
  perform id from waste_productions where clinic_id = c and id = any(p_lots) order by id for update;
  select count(*), sum(weight_kg), array_agg(distinct stream)
    into v_count, v_weight, v_streams
  from waste_productions where clinic_id = c and id = any(p_lots) and removal_id is null
    and stream in ('dasri','piquants') and (recorded_at at time zone 'UTC')::date <= p_date;
  if v_count <> cardinality(p_lots) then raise exception 'Certains lots ont déjà été traités ou relèvent d’une autre filière'; end if;
  insert into waste_removals(clinic_id,removed_at,provider,manifest_no,treatment,streams,total_kg,recorded_by)
  values(c,p_date::timestamp at time zone 'UTC','Incinérateur ' || machine.asset_code,trim(p_manifest),'incineration',v_streams,v_weight,auth.uid())
  returning id into v_id;
  update waste_productions set removal_id = v_id where clinic_id = c and id = any(p_lots);
  perform verify_waste_treatment(v_id,p_incinerator,p_evidence,p_date);
  return v_id;
end $$;
revoke all on function register_internal_waste_treatment(uuid,uuid[],text,text,date) from public,anon;
grant execute on function register_internal_waste_treatment(uuid,uuid[],text,text,date) to authenticated;
