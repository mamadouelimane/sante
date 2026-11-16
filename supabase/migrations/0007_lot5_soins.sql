-- Gravity Santé — lot 5 : soins infirmiers (constantes, score de détérioration, transmissions,
-- administration des médicaments tracée par scan du bracelet), alertes (résultats critiques).
-- Idempotent.

create table if not exists vitals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  patient_id uuid not null references patients(id) on delete cascade,
  admission_id uuid references admissions(id) on delete cascade,
  taken_at timestamptz not null default now(),
  sys integer check (sys between 30 and 300),
  dia integer check (dia between 10 and 200),
  hr integer check (hr between 10 and 300),
  rr integer check (rr between 2 and 80),
  spo2 integer check (spo2 between 30 and 100),
  o2 boolean not null default false,
  temp numeric(4,1) check (temp between 25 and 45),
  consciousness text not null default 'A' check (consciousness in ('A','C','V','P','U')),
  pain integer check (pain between 0 and 10),
  glucose numeric(5,2),
  weight numeric(5,1),
  news2 integer,
  notes text,
  taken_by uuid references profiles(id) on delete set null
);
create index if not exists vitals_adm_idx on vitals(admission_id, taken_at desc);
create index if not exists vitals_patient_idx on vitals(patient_id, taken_at desc);

create table if not exists nursing_notes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  admission_id uuid not null references admissions(id) on delete cascade,
  target text not null,          -- cible (douleur, chute, alimentation…)
  data text,                     -- D : données
  actions text,                  -- A : actions
  results text,                  -- R : résultats
  author_id uuid references profiles(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists nursing_notes_idx on nursing_notes(admission_id, at desc);

create table if not exists med_admins (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  admission_id uuid not null references admissions(id) on delete cascade,
  prescription_item_id uuid not null references prescription_items(id) on delete cascade,
  status text not null check (status in ('donne','refuse','non_donne','reporte')),
  dose text,
  scanned boolean not null default false,   -- bracelet scanné et reconnu
  note text,
  given_by uuid references profiles(id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists med_admins_idx on med_admins(admission_id, at desc);

-- administration : le bracelet doit correspondre, sinon une justification est exigée
create or replace function med_admins_check() returns trigger language plpgsql as $$
begin
  if new.status = 'donne' and not new.scanned and coalesce(trim(new.note), '') = '' then
    raise exception 'Bracelet non scanné : indiquez pourquoi (bracelet absent, lecteur en panne…)';
  end if;
  if new.status in ('refuse','non_donne','reporte') and coalesce(trim(new.note), '') = '' then
    raise exception 'Indiquez le motif';
  end if;
  return new;
end $$;
drop trigger if exists med_admins_check_trg on med_admins;
create trigger med_admins_check_trg before insert on med_admins for each row execute function med_admins_check();

-- ---------------------------------------------------------------- alertes destinées à une personne
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  level text not null default 'info' check (level in ('info','warn','critical')),
  title text not null,
  body text,
  link text,
  patient_id uuid references patients(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  acknowledged_at timestamptz
);
create index if not exists notifications_user_idx on notifications(user_id, read_at, created_at desc);

-- résultat critique : prévient le prescripteur (ou tous les médecins s'il n'est pas connu)
create or replace function notify_critical(p_order uuid, p_text text) returns integer
language plpgsql security definer set search_path = public as $$
declare o lab_orders; n integer := 0; u uuid;
begin
  if not has_role('admin','labo') then raise exception 'Réservé au laboratoire'; end if;
  select * into o from lab_orders where id = p_order and clinic_id = current_clinic_id();
  if o.id is null then return 0; end if;
  for u in select id from profiles where clinic_id = o.clinic_id and active
           and (id = o.doctor_id or (o.doctor_id is null and role = 'medecin')) loop
    insert into notifications(clinic_id, user_id, level, title, body, link, patient_id)
      values (o.clinic_id, u, 'critical', 'Résultat critique', p_text, '/labo/' || o.id, o.patient_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- droits
select apply_tenant_policies('vitals',        array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('nursing_notes', array['admin','medecin','infirmier']::staff_role[]);
select apply_tenant_policies('med_admins',    array['admin','medecin','infirmier']::staff_role[]);
alter table notifications enable row level security;
drop policy if exists notifications_own on notifications;
create policy notifications_own on notifications for select using (user_id = auth.uid() and clinic_id = current_clinic_id());
drop policy if exists notifications_update on notifications;
create policy notifications_update on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['vitals','nursing_notes','med_admins'] loop
    execute format('drop trigger if exists %I_audit on %I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function trg_audit()', t, t);
  end loop;
end $$;

grant select, insert, update, delete on vitals, nursing_notes, med_admins to authenticated;
grant select, update on notifications to authenticated;
grant execute on function notify_critical(uuid, text) to authenticated;
