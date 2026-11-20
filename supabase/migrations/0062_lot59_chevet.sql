-- Lot 59 : application soignant au lit du patient (« Chevet »).
-- Plan de soins horaire (pansements, retournements, glycémies…), créneaux d'administration des
-- médicaments, transmissions ciblées rapides et relève d'équipe tracée (qui transmet, qui reçoit).

alter table med_admins add column if not exists slot_at timestamptz;   -- créneau prévu (tour de 8 h, 14 h…)
drop index if exists med_admins_slot;
create unique index if not exists med_admins_slot_uniq on med_admins(prescription_item_id, slot_at) where slot_at is not null;

create table if not exists care_tasks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  admission_id uuid not null references admissions(id) on delete cascade,
  kind text not null check (kind in ('pansement', 'retournement', 'glycemie', 'perfusion', 'sonde', 'hygiene', 'surveillance', 'autre')),
  label text not null check (length(label) between 2 and 200),
  times text[] not null check (cardinality(times) between 1 and 24),     -- heures « HH:MM »
  start_on date not null default current_date,
  end_on date,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (end_on is null or end_on >= start_on)
);
create index if not exists care_tasks_adm on care_tasks(admission_id) where active;

create table if not exists care_task_logs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  task_id uuid not null references care_tasks(id) on delete cascade,
  admission_id uuid not null references admissions(id) on delete cascade,
  slot_at timestamptz not null,
  status text not null check (status in ('fait', 'non_fait')),
  value text,                     -- résultat (glycémie 1,32 g/L…)
  note text,
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  done_at timestamptz not null default now(),
  unique (task_id, slot_at),
  check (status = 'fait' or coalesce(trim(note), '') <> '')
);

create table if not exists shift_handovers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  ward_id uuid not null references wards(id) on delete cascade,
  shift text not null check (shift in ('matin', 'apres_midi', 'nuit')),
  summary jsonb not null,          -- photographie des patients au moment de la relève
  notes text,
  handed_by uuid references profiles(id) on delete set null default auth.uid(),
  handed_at timestamptz not null default now(),
  received_by uuid references profiles(id) on delete set null,
  received_at timestamptz
);
create index if not exists shift_handovers_ward on shift_handovers(clinic_id, ward_id, handed_at desc);

do $$ declare t text; begin
  foreach t in array array['care_tasks','care_task_logs','shift_handovers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy care_tasks_select on care_tasks for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'qualite'));
create policy care_task_logs_select on care_task_logs for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'qualite'));
create policy shift_handovers_select on shift_handovers for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'qualite'));

-- soin planifié (prescription médicale ou rôle propre infirmier)
create or replace function plan_care_task(p_admission uuid, p_kind text, p_label text, p_times text[], p_end date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; t text; v_times text[] := '{}';
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from admissions where id = p_admission and clinic_id = current_clinic_id() and status = 'en_cours') then
    raise exception 'Séjour introuvable ou terminé';
  end if;
  foreach t in array coalesce(p_times, '{}') loop
    t := trim(t);
    if t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Heure invalide : % (format HH:MM)', t; end if;
    if not t = any(v_times) then v_times := v_times || t; end if;
  end loop;
  if cardinality(v_times) = 0 then raise exception 'Indiquez au moins une heure'; end if;
  insert into care_tasks(clinic_id, admission_id, kind, label, times, end_on)
  values (current_clinic_id(), p_admission, p_kind, trim(p_label), (select array_agg(x order by x) from unnest(v_times) x), p_end)
  returning id into v;
  return v;
end $$;

create or replace function stop_care_task(p_task uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  update care_tasks set active = false, end_on = greatest(start_on, current_date) where id = p_task and clinic_id = current_clinic_id() and active;
  if not found then raise exception 'Soin introuvable ou déjà arrêté'; end if;
end $$;

-- validation d'un créneau de soin (une seule fois par créneau)
create or replace function log_care_task(p_task uuid, p_slot timestamptz, p_status text, p_value text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare k care_tasks; v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into k from care_tasks where id = p_task and clinic_id = current_clinic_id();
  if k.id is null then raise exception 'Soin introuvable'; end if;
  if p_slot > now() + interval '2 hours' then raise exception 'Ce créneau n''est pas encore ouvert'; end if;
  if p_status = 'non_fait' and coalesce(trim(p_note), '') = '' then raise exception 'Indiquez pourquoi le soin n''a pas été fait'; end if;
  insert into care_task_logs(clinic_id, task_id, admission_id, slot_at, status, value, note)
  values (k.clinic_id, k.id, k.admission_id, p_slot, p_status, nullif(trim(p_value), ''), nullif(trim(p_note), ''))
  returning id into v;
  return v;
exception when unique_violation then raise exception 'Ce créneau a déjà été validé';
end $$;

-- relève : photographie de l'unité (NEWS2 calculé à la saisie, soins et médicaments non faits)
create or replace function hand_over(p_ward uuid, p_shift text, p_since timestamptz, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; s jsonb;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if not exists (select 1 from wards where id = p_ward and clinic_id = current_clinic_id()) then raise exception 'Unité introuvable'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'admission_id', a.id, 'patient', p.first_name || ' ' || p.last_name, 'file', p.file_number, 'bed', b.number,
           'news2', (select v.news2 from vitals v where v.admission_id = a.id order by v.taken_at desc limit 1),
           'vitals_at', (select max(v.taken_at) from vitals v where v.admission_id = a.id),
           'meds_given', (select count(*) from med_admins m where m.admission_id = a.id and m.at >= p_since and m.status = 'donne'),
           'meds_not_given', (select count(*) from med_admins m where m.admission_id = a.id and m.at >= p_since and m.status <> 'donne'),
           'care_done', (select count(*) from care_task_logs c where c.admission_id = a.id and c.done_at >= p_since and c.status = 'fait'),
           'care_not_done', (select count(*) from care_task_logs c where c.admission_id = a.id and c.done_at >= p_since and c.status = 'non_fait'),
           'notes', (select coalesce(jsonb_agg(jsonb_build_object('target', n.target, 'data', n.data, 'actions', n.actions, 'results', n.results) order by n.at), '[]')
                       from nursing_notes n where n.admission_id = a.id and n.at >= p_since)
         ) order by b.number nulls last, p.last_name), '[]'::jsonb)
    into s
    from admissions a join patients p on p.id = a.patient_id left join beds b on b.id = a.bed_id
   where a.clinic_id = current_clinic_id() and a.ward_id = p_ward and a.status = 'en_cours';
  insert into shift_handovers(clinic_id, ward_id, shift, summary, notes)
  values (current_clinic_id(), p_ward, p_shift, s, nullif(trim(p_notes), '')) returning id into v;
  return v;
end $$;

create or replace function receive_handover(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare h shift_handovers;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into h from shift_handovers where id = p_id and clinic_id = current_clinic_id() for update;
  if h.id is null then raise exception 'Relève introuvable'; end if;
  if h.received_at is not null then raise exception 'Relève déjà prise'; end if;
  if h.handed_by = auth.uid() then raise exception 'La relève doit être prise par un autre soignant'; end if;
  update shift_handovers set received_by = auth.uid(), received_at = now() where id = p_id;
end $$;

revoke all on function plan_care_task(uuid, text, text, text[], date), stop_care_task(uuid), log_care_task(uuid, timestamptz, text, text, text),
  hand_over(uuid, text, timestamptz, text), receive_handover(uuid) from public, anon;
grant execute on function plan_care_task(uuid, text, text, text[], date), stop_care_task(uuid), log_care_task(uuid, timestamptz, text, text, text),
  hand_over(uuid, text, timestamptz, text), receive_handover(uuid) to authenticated, service_role;
