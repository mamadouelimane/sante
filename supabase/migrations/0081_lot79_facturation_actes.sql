-- Lot 79 : facturation des actes et examens.
-- Catalogue des actes (soins, bloc, kinésithérapie, réanimation, nutrition), actes réalisés tracés par les soignants,
-- prix des interventions du bloc, et liste de ce qui reste à facturer pour un patient ou un séjour : analyses,
-- imagerie, interventions et actes. Un élément déjà présent sur une facture non annulée n'est jamais repris.

create table if not exists billable_acts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (code ~ '^[A-Z0-9-]{2,12}$'),
  label text not null,
  category text not null check (category in ('soins', 'bloc', 'kine', 'reanimation', 'nutrition', 'autre')),
  price int not null check (price >= 0),
  active boolean not null default true,
  unique (clinic_id, code)
);

create table if not exists performed_acts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  visit_id uuid references opd_visits(id) on delete set null,
  act_id uuid not null references billable_acts(id) on delete restrict,
  label text not null,
  quantity int not null default 1 check (quantity between 1 and 100),
  unit_price int not null check (unit_price >= 0),
  performed_at timestamptz not null default now(),
  performed_by uuid references profiles(id) on delete set null default auth.uid(),
  note text,
  cancelled_at timestamptz,
  cancel_reason text
);
create index if not exists performed_acts_patient on performed_acts(patient_id, performed_at desc);
create index if not exists performed_acts_admission on performed_acts(admission_id);

alter table surgeries add column if not exists act_id uuid references billable_acts(id) on delete set null;
alter table surgeries add column if not exists price int check (price is null or price >= 0);

do $$ declare t text; begin
  foreach t in array array['billable_acts', 'performed_acts'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id())', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;

-- Catalogue de départ : prix indicatifs en FCFA, à ajuster par l'établissement.
create or replace function seed_billable_acts() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not has_role('admin', 'caisse', 'comptable', 'direction') then raise exception 'Droits insuffisants'; end if;
  insert into billable_acts(clinic_id, code, label, category, price) values
    (current_clinic_id(), 'INJ', 'Injection (IM, IV, SC)', 'soins', 500),
    (current_clinic_id(), 'PERF', 'Pose de perfusion', 'soins', 2000),
    (current_clinic_id(), 'PANS', 'Pansement simple', 'soins', 1500),
    (current_clinic_id(), 'PANS-C', 'Pansement complexe ou de brûlure', 'soins', 5000),
    (current_clinic_id(), 'SOND', 'Sondage urinaire', 'soins', 3000),
    (current_clinic_id(), 'SUT', 'Suture de plaie', 'soins', 5000),
    (current_clinic_id(), 'PLAT', 'Pose de plâtre ou d''attelle', 'soins', 15000),
    (current_clinic_id(), 'ECG', 'Électrocardiogramme', 'soins', 7500),
    (current_clinic_id(), 'NEB', 'Aérosol, nébulisation', 'soins', 1500),
    (current_clinic_id(), 'BLOC-MIN', 'Intervention mineure', 'bloc', 50000),
    (current_clinic_id(), 'BLOC-MOY', 'Intervention moyenne (hernie, appendicite…)', 'bloc', 150000),
    (current_clinic_id(), 'BLOC-MAJ', 'Intervention majeure', 'bloc', 350000),
    (current_clinic_id(), 'ANESTH', 'Anesthésie générale', 'bloc', 50000),
    (current_clinic_id(), 'KINE', 'Séance de kinésithérapie', 'kine', 5000),
    (current_clinic_id(), 'KINE-R', 'Séance de kinésithérapie respiratoire', 'kine', 5000),
    (current_clinic_id(), 'REA-J', 'Journée de réanimation', 'reanimation', 50000),
    (current_clinic_id(), 'VENT', 'Ventilation mécanique (par jour)', 'reanimation', 30000),
    (current_clinic_id(), 'NUT-C', 'Consultation de nutrition', 'nutrition', 3000),
    (current_clinic_id(), 'NUT-E', 'Alimentation entérale (par jour)', 'nutrition', 5000)
  on conflict (clinic_id, code) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function save_billable_act(p_code text, p_label text, p_category text, p_price int, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'caisse', 'comptable', 'direction') then raise exception 'Droits insuffisants'; end if;
  insert into billable_acts(clinic_id, code, label, category, price, active) values (current_clinic_id(), upper(trim(p_code)), trim(p_label), p_category, p_price, coalesce(p_active, true))
  on conflict (clinic_id, code) do update set label = excluded.label, category = excluded.category, price = excluded.price, active = excluded.active;
end $$;

-- Acte réalisé : le prix du catalogue est figé au moment de l'acte.
create or replace function record_act(p_patient uuid, p_act uuid, p_qty int, p_admission uuid, p_visit uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; a billable_acts; p patients;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into p from patients where id = p_patient and clinic_id = current_clinic_id();
  if p.id is null then raise exception 'Patient introuvable'; end if;
  select * into a from billable_acts where id = p_act and clinic_id = current_clinic_id() and active;
  if a.id is null then raise exception 'Acte introuvable'; end if;
  if p_admission is not null and not exists (select 1 from admissions where id = p_admission and patient_id = p.id) then raise exception 'Séjour d''un autre patient'; end if;
  insert into performed_acts(clinic_id, patient_id, admission_id, visit_id, act_id, label, quantity, unit_price, note)
  values (p.clinic_id, p.id, p_admission, p_visit, a.id, a.label, coalesce(p_qty, 1), a.price, nullif(trim(p_note), ''))
  returning id into v;
  return v;
end $$;

create or replace function cancel_act(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Motif d''annulation obligatoire'; end if;
  if exists (select 1 from invoice_items ii join invoices i on i.id = ii.invoice_id where ii.ref_id = p_id and i.status <> 'annulee') then
    raise exception 'Acte déjà facturé : annulez d''abord la facture';
  end if;
  update performed_acts set cancelled_at = now(), cancel_reason = trim(p_reason) where id = p_id and clinic_id = current_clinic_id() and cancelled_at is null;
  if not found then raise exception 'Acte introuvable ou déjà annulé'; end if;
end $$;

create or replace function set_surgery_price(p_surgery uuid, p_act uuid, p_price int) returns void
language plpgsql security definer set search_path = public as $$
declare v_price int;
begin
  if not has_role('admin', 'medecin', 'caisse') then raise exception 'Droits insuffisants'; end if;
  select price into v_price from billable_acts where id = p_act and clinic_id = current_clinic_id();
  update surgeries set act_id = p_act, price = coalesce(p_price, v_price) where id = p_surgery and clinic_id = current_clinic_id();
  if not found then raise exception 'Intervention introuvable'; end if;
end $$;

-- Reste à facturer d'un patient : séjour donné (p_admission) ou soins externes (p_admission nul).
create or replace function unbilled_items(p_patient uuid, p_admission uuid)
returns table(kind text, ref_id uuid, label text, quantity int, unit_price int, done_at timestamptz, source text)
language sql stable security definer set search_path = public as $$
  with billed as (
    select ii.ref_id from invoice_items ii join invoices i on i.id = ii.invoice_id
     where i.patient_id = p_patient and i.status <> 'annulee' and ii.ref_id is not null
  ), stay as (
    select admitted_at, coalesce(discharged_at, now()) as until from admissions where id = p_admission and patient_id = p_patient
  ), stays as (
    select admitted_at, coalesce(discharged_at, now()) as until from admissions where patient_id = p_patient
  )
  select * from (
    select 'examen'::text, li.id, 'Analyse — ' || li.test_name, 1, li.price::int, lo.created_at, 'labo'::text
      from lab_order_items li join lab_orders lo on lo.id = li.order_id
     where lo.patient_id = p_patient and lo.status <> 'annulee'
       and not exists (select 1 from billed b where b.ref_id = li.id)
       and not exists (select 1 from invoices i where i.lab_order_id = lo.id and i.status <> 'annulee')
       and case when p_admission is null then not exists (select 1 from stays s where lo.created_at between s.admitted_at and s.until)
                else exists (select 1 from stay s where lo.created_at between s.admitted_at and s.until) end
    union all
    select 'examen', o.id, 'Imagerie — ' || o.exam_name, 1, coalesce(o.price, 0)::int, o.created_at, 'imagerie'
      from imaging_orders o
     where o.patient_id = p_patient and o.status <> 'annulee'
       and not exists (select 1 from billed b where b.ref_id = o.id)
       and not exists (select 1 from invoices i where i.imaging_order_id = o.id and i.status <> 'annulee')
       and case when p_admission is null then o.admission_id is null else o.admission_id = p_admission end
    union all
    select 'acte', s.id, 'Intervention — ' || s.procedure, 1, s.price, coalesce(s.ended_at, s.scheduled_at), 'bloc'
      from surgeries s
     where s.patient_id = p_patient and s.status = 'terminee' and s.price is not null
       and not exists (select 1 from billed b where b.ref_id = s.id)
       and case when p_admission is null then s.admission_id is null else s.admission_id = p_admission end
    union all
    select 'acte', a.id, a.label, a.quantity, a.unit_price, a.performed_at, 'acte'
      from performed_acts a
     where a.patient_id = p_patient and a.cancelled_at is null
       and not exists (select 1 from billed b where b.ref_id = a.id)
       and case when p_admission is null then a.admission_id is null else a.admission_id = p_admission end
  ) x
  where exists (select 1 from patients p where p.id = p_patient and p.clinic_id = current_clinic_id())
    and has_role('admin', 'accueil', 'caisse', 'comptable', 'direction')
  order by 6
$$;

-- Liste de travail de la caisse : patients ayant des éléments non facturés depuis 120 jours (soins externes).
create or replace function unbilled_patients() returns table(patient_id uuid, file_number text, full_name text, items bigint, amount bigint, oldest timestamptz)
language sql stable security definer set search_path = public as $$
  with c as (
    select distinct patient_id from (
      select lo.patient_id from lab_orders lo where lo.clinic_id = current_clinic_id() and lo.created_at > now() - interval '120 days' and lo.status <> 'annulee'
      union select o.patient_id from imaging_orders o where o.clinic_id = current_clinic_id() and o.created_at > now() - interval '120 days' and o.status <> 'annulee'
      union select s.patient_id from surgeries s where s.clinic_id = current_clinic_id() and s.status = 'terminee' and s.price is not null and s.scheduled_at > now() - interval '120 days'
      union select a.patient_id from performed_acts a where a.clinic_id = current_clinic_id() and a.cancelled_at is null and a.performed_at > now() - interval '120 days') z
  )
  select p.id, p.file_number, p.first_name || ' ' || p.last_name, count(*), sum(u.quantity * u.unit_price)::bigint, min(u.done_at)
    from c join patients p on p.id = c.patient_id
    cross join lateral unbilled_items(p.id, null) u
   where has_role('admin', 'accueil', 'caisse', 'comptable', 'direction')
   group by p.id, p.file_number, p.first_name, p.last_name
   order by min(u.done_at)
$$;

revoke all on function seed_billable_acts(), save_billable_act(text, text, text, int, boolean), record_act(uuid, uuid, int, uuid, uuid, text), cancel_act(uuid, text),
  set_surgery_price(uuid, uuid, int), unbilled_items(uuid, uuid), unbilled_patients() from public, anon;
grant execute on function seed_billable_acts(), save_billable_act(text, text, text, int, boolean), record_act(uuid, uuid, int, uuid, uuid, text), cancel_act(uuid, text),
  set_surgery_price(uuid, uuid, int), unbilled_items(uuid, uuid), unbilled_patients() to authenticated, service_role;
