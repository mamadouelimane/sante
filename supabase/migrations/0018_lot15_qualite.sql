-- Gravity Santé — lot 15 : qualité et gestion des risques.
-- Déclaration des événements indésirables par tout le personnel (anonyme possible, démarche non punitive),
-- analyse des causes, plan d'actions correctives, surveillance des infections associées aux soins (IAS),
-- indicateurs rapportés aux journées d'hospitalisation.
-- Idempotent. La valeur d'énumération doit être ajoutée seule, avant le reste.
alter type staff_role add value if not exists 'qualite';

create table if not exists incidents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  category text not null check (category in ('chute','medicament','infection','identitovigilance','escarre','transfusion',
    'materiel','soins','agression','fugue','deces_inattendu','autre')),
  severity integer not null check (severity between 1 and 5),     -- 1 mineur … 5 catastrophique
  occurred_at timestamptz not null,
  department_id uuid references departments(id) on delete set null,
  patient_id uuid references patients(id) on delete set null,
  location text,
  description text not null,
  immediate_actions text,
  anonymous boolean not null default false,
  reported_by uuid references profiles(id) on delete set null,       -- vide si anonyme
  -- infections associées aux soins
  infection_site text check (infection_site in ('site_operatoire','urinaire','pneumopathie','bacteriemie','catheter','autre')),
  germ text,
  multiresistant boolean,
  -- analyse
  status text not null default 'declare' check (status in ('declare','en_analyse','actions','clos','classe')),
  avoidable text check (avoidable in ('oui','non','indetermine')),
  root_causes text[] not null default '{}',
  analysis text,
  analysed_by uuid references profiles(id) on delete set null,
  analysed_at timestamptz,
  closed_at timestamptz,
  closing_note text,
  created_at timestamptz not null default now()
);
create index if not exists incidents_date_idx on incidents(clinic_id, occurred_at);

create table if not exists corrective_actions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  incident_id uuid not null references incidents(id) on delete cascade,
  title text not null,
  owner_id uuid references profiles(id) on delete set null,
  due_date date,
  status text not null default 'a_faire' check (status in ('a_faire','en_cours','fait','abandonne')),
  done_at timestamptz,
  evaluation text,
  created_at timestamptz not null default now()
);

create or replace function incidents_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.number := 'EI' || to_char(new.occurred_at, 'YY') || '-' || lpad(next_counter(new.clinic_id, 'incident')::text, 5, '0');
    if new.occurred_at > now() + interval '5 minutes' then raise exception 'La date de l''événement ne peut pas être dans le futur'; end if;
    if new.anonymous then new.reported_by := null; else new.reported_by := coalesce(new.reported_by, auth.uid()); end if;
    if new.category <> 'infection' then new.infection_site := null; new.germ := null; new.multiresistant := null; end if;
  else
    if new.status in ('clos','classe') and old.status not in ('clos','classe') then new.closed_at := now(); end if;
    if new.status = 'clos' and exists (select 1 from corrective_actions where incident_id = new.id and status in ('a_faire','en_cours')) then
      raise exception 'Des actions correctives restent ouvertes : elles doivent être faites ou abandonnées avant la clôture';
    end if;
    if new.analysis is distinct from old.analysis and new.analysis is not null then new.analysed_by := auth.uid(); new.analysed_at := now(); end if;
    -- l'anonymat et l'auteur d'une déclaration ne se modifient pas
    new.anonymous := old.anonymous; new.reported_by := old.reported_by;
  end if;
  return new;
end $$;
drop trigger if exists incidents_before on incidents;
create trigger incidents_before before insert or update on incidents for each row execute function incidents_before();

-- événement grave (sévérité 4 ou 5) : alerte immédiate à la direction et à la cellule qualité
create or replace function incidents_alert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.severity >= 4 then
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select new.clinic_id, p.id, 'critical', 'Événement indésirable grave ' || new.number,
           left(new.description, 200), '/qualite/evenements/' || new.id
    from profiles p where p.clinic_id = new.clinic_id and p.active and p.role in ('admin','direction','qualite');
  end if;
  return null;
end $$;
drop trigger if exists incidents_alert on incidents;
create trigger incidents_alert after insert on incidents for each row execute function incidents_alert();

create or replace function corrective_actions_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'fait' and (tg_op = 'INSERT' or old.status <> 'fait') then new.done_at := now(); end if;
  if new.status <> 'fait' then new.done_at := null; end if;
  return new;
end $$;
drop trigger if exists corrective_actions_before on corrective_actions;
create trigger corrective_actions_before before insert or update on corrective_actions for each row execute function corrective_actions_before();

-- l'ouverture d'un plan d'actions fait passer l'événement à l'étape « actions »
create or replace function corrective_actions_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update incidents set status = 'actions' where id = new.incident_id and status in ('declare','en_analyse');
  return null;
end $$;
drop trigger if exists corrective_actions_after on corrective_actions;
create trigger corrective_actions_after after insert on corrective_actions for each row execute function corrective_actions_after();

-- déclaration par n'importe quel agent ; le déclarant (non anonyme) peut ensuite suivre sa déclaration
create or replace function declare_incident(p_category text, p_severity integer, p_occurred timestamptz, p_department uuid, p_patient uuid,
  p_location text, p_description text, p_actions text, p_anonymous boolean, p_site text, p_germ text, p_bmr boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if current_clinic_id() is null then raise exception 'Non connecté'; end if;
  if length(coalesce(trim(p_description), '')) < 15 then raise exception 'Décrivez l''événement (15 caractères au moins)'; end if;
  if p_patient is not null and not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  insert into incidents(clinic_id, category, severity, occurred_at, department_id, patient_id, location, description, immediate_actions, anonymous,
                        infection_site, germ, multiresistant)
  values (current_clinic_id(), p_category, p_severity, p_occurred, p_department, p_patient, nullif(p_location, ''), p_description, nullif(p_actions, ''),
          coalesce(p_anonymous, false), nullif(p_site, ''), nullif(p_germ, ''), p_bmr)
  returning id into v;
  return v;
end $$;

-- indicateurs de la période : nombres, taux pour 1 000 journées d'hospitalisation, délais, actions en retard
create or replace function quality_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with i as (select * from incidents where clinic_id = current_clinic_id() and occurred_at::date between p_from and p_to),
  days as (
    select coalesce(sum(greatest(0, least(coalesce(discharged_at::date, current_date), p_to, current_date) - greatest(admitted_at::date, p_from))), 0) d
    from admissions where clinic_id = current_clinic_id() and admitted_at::date <= p_to and coalesce(discharged_at::date, current_date) >= p_from)
  select jsonb_build_object(
    'total', (select count(*) from i),
    'graves', (select count(*) from i where severity >= 4),
    'par_categorie', (select coalesce(jsonb_object_agg(category, n), '{}') from (select category, count(*) n from i group by 1) x),
    'par_gravite', (select coalesce(jsonb_object_agg(severity, n), '{}') from (select severity, count(*) n from i group by 1) x),
    'journees', (select d from days),
    'ias', (select count(*) from i where category = 'infection'),
    'bmr', (select count(*) from i where category = 'infection' and multiresistant),
    'chutes', (select count(*) from i where category = 'chute'),
    'evitables', (select count(*) from i where avoidable = 'oui'),
    'delai_analyse_jours', (select round(avg(extract(epoch from analysed_at - created_at) / 86400)::numeric, 1) from i where analysed_at is not null),
    'non_analyses', (select count(*) from i where status = 'declare'),
    'actions_en_retard', (select count(*) from corrective_actions a where a.clinic_id = current_clinic_id() and a.status in ('a_faire','en_cours') and a.due_date < current_date))
  where has_role('admin','direction','qualite')
$$;

-- ================================================================ sauvegarde
create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; allowed text[] := array['clinics','departments','profiles','services','packages','package_services','lab_tests','payers',
  'wards','beds','theatres','drugs','imaging_exams','counters','patients','appointments','opd_visits','opd_notes','vitals','nursing_notes',
  'diagnoses','lab_orders','lab_order_items','lab_results','imaging_orders','admissions','er_visits','pregnancies','anc_visits','deliveries',
  'newborns','surgeries','prescriptions','prescription_items','med_admins','stock_lots','stock_moves','invoices','invoice_items','payments',
  'payment_requests','cash_sessions','claim_batches','dhis2_mappings','patient_merges','duplicate_dismissals','backup_runs',
  'maintenance_contracts','equipment','equipment_status_log','maintenance_plans','spare_parts','work_orders','work_order_parts',
  'accounts','fiscal_periods','journal_entries','entry_lines','suppliers','expenses','expense_payments',
  'payroll_settings','employees','leaves','pay_runs','payslips','payslip_items',
  'purchase_settings','purchase_requests','purchase_request_items','purchase_orders','purchase_order_items','goods_receipts','goods_receipt_items',
  'incidents','corrective_actions','access_log','audit_log'];
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if not p_table = any(allowed) then raise exception 'Table non sauvegardable : %', p_table; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
  elsif p_table in ('payroll_settings','purchase_settings') then
    execute format('select coalesce(jsonb_agg(to_jsonb(s)), ''[]'') from %I s where s.clinic_id = $1', p_table) into r using current_clinic_id();
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
      into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  end if;
  return r;
end $$;

-- ================================================================ droits
-- la cellule qualité, la direction et l'administrateur voient tout ; chaque agent voit ses déclarations
-- non anonymes et les actions dont il est responsable
alter table incidents enable row level security;
alter table corrective_actions enable row level security;
drop policy if exists incidents_select on incidents;
drop policy if exists incidents_write on incidents;
create policy incidents_select on incidents for select using (clinic_id = current_clinic_id()
  and (has_role('admin','direction','qualite') or reported_by = auth.uid() or id in (select incident_id from corrective_actions where owner_id = auth.uid())));
create policy incidents_write on incidents for update using (clinic_id = current_clinic_id() and has_role('admin','qualite'))
  with check (clinic_id = current_clinic_id() and has_role('admin','qualite'));
drop policy if exists corrective_actions_select on corrective_actions;
drop policy if exists corrective_actions_write on corrective_actions;
drop policy if exists corrective_actions_owner on corrective_actions;
create policy corrective_actions_select on corrective_actions for select using (clinic_id = current_clinic_id()
  and (has_role('admin','direction','qualite') or owner_id = auth.uid()));
create policy corrective_actions_write on corrective_actions for all using (clinic_id = current_clinic_id() and has_role('admin','qualite'))
  with check (clinic_id = current_clinic_id() and has_role('admin','qualite'));
-- le responsable d'une action peut la mettre à jour
create policy corrective_actions_owner on corrective_actions for update using (clinic_id = current_clinic_id() and owner_id = auth.uid())
  with check (clinic_id = current_clinic_id() and owner_id = auth.uid());
-- pas de journal d'audit à la création d'un événement : il révélerait l'auteur d'une déclaration anonyme
drop trigger if exists incidents_audit on incidents;
create trigger incidents_audit after update or delete on incidents for each row execute function trg_audit();
drop trigger if exists corrective_actions_audit on corrective_actions;
create trigger corrective_actions_audit after insert or update or delete on corrective_actions for each row execute function trg_audit();
grant select, update on incidents to authenticated;
grant select, insert, update, delete on corrective_actions to authenticated;
grant execute on function declare_incident(text, integer, timestamptz, uuid, uuid, text, text, text, boolean, text, text, boolean), quality_indicators(date, date) to authenticated;
