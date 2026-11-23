-- Lot 64 : logistique hospitalière.
--  1. Stérilisation : boîtes d'instruments, cycles d'autoclave avec tests de libération, traçabilité boîte → patient opéré.
--  2. Restauration : régime de chaque hospitalisé, plan de repas par unité, distribution tracée.
--  3. Hygiène des locaux : zones à risque, plan de bionettoyage, contrôles.

-- ---------------------------------------------------------------- stérilisation
create table if not exists steril_sets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (code ~ '^[A-Z0-9-]{3,20}$'),
  name text not null check (length(name) between 2 and 120),
  service text,
  instruments integer not null default 1 check (instruments between 1 and 500),
  status text not null default 'sale' check (status in ('sale', 'en_cycle', 'sterile', 'utilise', 'retire')),
  sterile_until date,
  last_cycle_id uuid,
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);

create table if not exists steril_cycles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null,
  autoclave text not null check (length(autoclave) between 1 and 40),
  program text not null default '134 °C 18 min' check (program in ('134 °C 18 min', '134 °C 5 min', '121 °C 20 min', 'Bowie-Dick')),
  started_at timestamptz not null default now(),
  started_by uuid references profiles(id) on delete set null default auth.uid(),
  ended_at timestamptz,
  bowie_dick boolean,
  chemical boolean,
  biological boolean,
  physical_ok boolean,
  status text not null default 'en_cours' check (status in ('en_cours', 'libere', 'rejete')),
  released_by uuid references profiles(id) on delete set null,
  reject_reason text,
  unique (clinic_id, number)
);
alter table steril_sets drop constraint if exists steril_sets_last_cycle_fk;
alter table steril_sets add constraint steril_sets_last_cycle_fk foreign key (last_cycle_id) references steril_cycles(id) on delete set null;

create table if not exists steril_cycle_items (
  cycle_id uuid not null references steril_cycles(id) on delete cascade,
  set_id uuid not null references steril_sets(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  primary key (cycle_id, set_id)
);

create table if not exists steril_uses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  set_id uuid not null references steril_sets(id) on delete cascade,
  cycle_id uuid references steril_cycles(id) on delete set null,
  surgery_id uuid references surgeries(id) on delete set null,
  patient_id uuid references patients(id) on delete set null,
  used_at timestamptz not null default now(),
  used_by uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists steril_uses_cycle on steril_uses(cycle_id);

-- ---------------------------------------------------------------- restauration
alter table admissions add column if not exists diet text not null default 'normal';
alter table admissions drop constraint if exists admissions_diet_check;
alter table admissions add constraint admissions_diet_check
  check (diet in ('normal', 'diabetique', 'sans_sel', 'hypocalorique', 'mixe', 'liquide', 'a_jeun', 'sans_residu', 'enfant'));
alter table admissions add column if not exists diet_note text;

create table if not exists meal_services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  ward_id uuid not null references wards(id) on delete cascade,
  service_date date not null default current_date,
  meal text not null check (meal in ('petit_dejeuner', 'dejeuner', 'diner')),
  counts jsonb not null,
  fasting text[] not null default '{}',
  served_at timestamptz not null default now(),
  served_by uuid references profiles(id) on delete set null default auth.uid(),
  note text,
  unique (ward_id, service_date, meal)
);

-- ---------------------------------------------------------------- hygiène des locaux
create table if not exists hygiene_zones (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(name) between 2 and 120),
  risk integer not null check (risk between 1 and 4),        -- 4 = très haut risque (bloc, réanimation)
  per_day integer not null check (per_day between 1 and 6),  -- bionettoyages attendus par jour
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists cleaning_logs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  zone_id uuid not null references hygiene_zones(id) on delete cascade,
  kind text not null default 'bionettoyage' check (kind in ('bionettoyage', 'desinfection', 'controle')),
  done_at timestamptz not null default now(),
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  product text,
  compliant boolean,              -- pour un contrôle : conforme ou non
  note text,
  check (kind <> 'controle' or compliant is not null),
  check (compliant is not false or coalesce(trim(note), '') <> '')
);
create index if not exists cleaning_logs_zone on cleaning_logs(zone_id, done_at desc);

do $$ declare t text; begin
  foreach t in array array['steril_sets','steril_cycles','steril_cycle_items','steril_uses','meal_services','hygiene_zones','cleaning_logs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;
create policy steril_sets_select on steril_sets for select using (clinic_id = current_clinic_id());
create policy steril_cycles_select on steril_cycles for select using (clinic_id = current_clinic_id());
create policy steril_cycle_items_select on steril_cycle_items for select using (clinic_id = current_clinic_id());
create policy steril_uses_select on steril_uses for select using (clinic_id = current_clinic_id() and has_role('admin', 'medecin', 'infirmier', 'qualite', 'direction', 'technique'));
create policy meal_services_select on meal_services for select using (clinic_id = current_clinic_id());
create policy hygiene_zones_select on hygiene_zones for select using (clinic_id = current_clinic_id());
create policy cleaning_logs_select on cleaning_logs for select using (clinic_id = current_clinic_id());

-- ================================================================ fonctions : stérilisation
create or replace function steril_guard() returns void language plpgsql stable as $$
begin
  if not has_role('admin', 'infirmier', 'technique', 'qualite') then raise exception 'Réservé au service de stérilisation (infirmiers, techniciens, qualité)'; end if;
end $$;

create or replace function save_steril_set(p_code text, p_name text, p_service text, p_instruments integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  perform steril_guard();
  insert into steril_sets(clinic_id, code, name, service, instruments) values (current_clinic_id(), upper(trim(p_code)), trim(p_name), nullif(trim(p_service), ''), coalesce(p_instruments, 1))
  returning id into v;
  return v;
exception when unique_violation then raise exception 'Code de boîte déjà utilisé : %', upper(trim(p_code));
end $$;

-- lancement d'un cycle : les boîtes (codes scannés) doivent être sales/utilisées, et pas dans un autre cycle
create or replace function start_steril_cycle(p_autoclave text, p_program text, p_codes text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; c text; s steril_sets; n integer := 0;
begin
  perform steril_guard();
  insert into steril_cycles(clinic_id, number, autoclave, program) values (current_clinic_id(), next_counter(current_clinic_id(), 'sterilisation'), trim(p_autoclave), p_program)
  returning id into v;
  foreach c in array coalesce(p_codes, '{}') loop
    c := upper(trim(c));
    continue when c = '';
    select * into s from steril_sets where clinic_id = current_clinic_id() and code = c for update;
    if s.id is null then raise exception 'Boîte inconnue : %', c; end if;
    if s.status = 'en_cycle' then raise exception 'La boîte % est déjà dans un cycle', c; end if;
    if s.status = 'retire' then raise exception 'La boîte % est retirée du service', c; end if;
    insert into steril_cycle_items(cycle_id, set_id, clinic_id) values (v, s.id, s.clinic_id) on conflict do nothing;
    update steril_sets set status = 'en_cycle', sterile_until = null where id = s.id;
    n := n + 1;
  end loop;
  if n = 0 and p_program <> 'Bowie-Dick' then raise exception 'Scannez au moins une boîte'; end if;
  return v;
end $$;

-- libération : tous les indicateurs conformes ; sinon rejet et boîtes à re-stériliser
create or replace function finish_steril_cycle(p_cycle uuid, p_physical boolean, p_chemical boolean, p_bowie boolean, p_bio boolean, p_reason text) returns text
language plpgsql security definer set search_path = public as $$
declare c steril_cycles; ok boolean;
begin
  perform steril_guard();
  select * into c from steril_cycles where id = p_cycle and clinic_id = current_clinic_id() for update;
  if c.id is null then raise exception 'Cycle introuvable'; end if;
  if c.status <> 'en_cours' then raise exception 'Cycle déjà terminé'; end if;
  if p_physical is null or p_chemical is null then raise exception 'Renseignez les paramètres physiques et l''indicateur chimique'; end if;
  if c.program = 'Bowie-Dick' and p_bowie is null then raise exception 'Renseignez le résultat du test de Bowie-Dick'; end if;
  ok := p_physical and p_chemical and coalesce(p_bowie, true) and coalesce(p_bio, true);
  if not ok and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez la cause du rejet'; end if;
  -- un cycle n'est libérable que si le test de Bowie-Dick du jour sur cet autoclave est conforme
  if ok and c.program <> 'Bowie-Dick' and not exists (
       select 1 from steril_cycles b where b.clinic_id = c.clinic_id and b.autoclave = c.autoclave and b.program = 'Bowie-Dick'
          and b.status = 'libere' and b.started_at::date = c.started_at::date) then
    raise exception 'Pas de test de Bowie-Dick conforme aujourd''hui sur l''autoclave % : cycle non libérable', c.autoclave;
  end if;
  update steril_cycles set ended_at = now(), physical_ok = p_physical, chemical = p_chemical, bowie_dick = p_bowie, biological = p_bio,
         status = case when ok then 'libere' else 'rejete' end, released_by = auth.uid(), reject_reason = case when ok then null else trim(p_reason) end
   where id = c.id;
  update steril_sets s set status = case when ok then 'sterile' else 'sale' end,
         sterile_until = case when ok then current_date + 30 end, last_cycle_id = case when ok then c.id else s.last_cycle_id end
    from steril_cycle_items i where i.cycle_id = c.id and i.set_id = s.id;
  return case when ok then 'libere' else 'rejete' end;
end $$;

-- utilisation au bloc : la boîte doit être stérile et non périmée ; lien boîte → cycle → patient
create or replace function use_steril_set(p_code text, p_surgery uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s steril_sets; v uuid; v_patient uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe du bloc'; end if;
  select * into s from steril_sets where clinic_id = current_clinic_id() and code = upper(trim(p_code)) for update;
  if s.id is null then raise exception 'Boîte inconnue : %', upper(trim(p_code)); end if;
  if s.status <> 'sterile' then raise exception 'BOÎTE NON STÉRILE (%) : ne pas utiliser', s.status; end if;
  if s.sterile_until < current_date then
    update steril_sets set status = 'sale' where id = s.id;
    raise exception 'BOÎTE PÉRIMÉE depuis le % : renvoyer en stérilisation', to_char(s.sterile_until, 'DD/MM/YYYY');
  end if;
  if p_surgery is not null then
    select patient_id into v_patient from surgeries where id = p_surgery and clinic_id = current_clinic_id();
    if v_patient is null then raise exception 'Intervention introuvable'; end if;
  end if;
  insert into steril_uses(clinic_id, set_id, cycle_id, surgery_id, patient_id) values (s.clinic_id, s.id, s.last_cycle_id, p_surgery, v_patient) returning id into v;
  update steril_sets set status = 'utilise' where id = s.id;
  return v;
end $$;

-- ================================================================ fonctions : restauration
create or replace function set_diet(p_admission uuid, p_diet text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Le régime est prescrit par l''équipe soignante'; end if;
  update admissions set diet = p_diet, diet_note = nullif(trim(p_note), '') where id = p_admission and clinic_id = current_clinic_id() and status = 'en_cours';
  if not found then raise exception 'Séjour introuvable ou terminé'; end if;
end $$;

-- distribution : photographie des régimes de l'unité au moment du service (patients à jeun listés)
create or replace function serve_meal(p_ward uuid, p_meal text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_counts jsonb; v_fast text[];
begin
  if not has_role('admin', 'infirmier', 'technique') then raise exception 'Réservé aux soignants et à la restauration'; end if;
  if not exists (select 1 from wards where id = p_ward and clinic_id = current_clinic_id()) then raise exception 'Unité introuvable'; end if;
  select coalesce(jsonb_object_agg(diet, n), '{}') into v_counts from (select diet, count(*) n from admissions where ward_id = p_ward and status = 'en_cours' group by diet) x;
  select coalesce(array_agg(p.file_number order by p.file_number), '{}') into v_fast
    from admissions a join patients p on p.id = a.patient_id where a.ward_id = p_ward and a.status = 'en_cours' and a.diet = 'a_jeun';
  insert into meal_services(clinic_id, ward_id, meal, counts, fasting, note) values (current_clinic_id(), p_ward, p_meal, v_counts, v_fast, nullif(trim(p_note), ''))
  returning id into v;
  return v;
exception when unique_violation then raise exception 'Ce repas a déjà été servi aujourd''hui dans cette unité';
end $$;

-- ================================================================ fonctions : hygiène
create or replace function save_hygiene_zone(p_name text, p_risk integer, p_per_day integer) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'qualite', 'technique', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  insert into hygiene_zones(clinic_id, name, risk, per_day) values (current_clinic_id(), trim(p_name), p_risk, p_per_day) returning id into v;
  return v;
end $$;

create or replace function log_cleaning(p_zone uuid, p_kind text, p_product text, p_compliant boolean, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; z hygiene_zones;
begin
  if p_kind = 'controle' and not has_role('admin', 'qualite', 'infirmier') then raise exception 'Le contrôle est fait par l''hygiène ou l''encadrement'; end if;
  if not has_role('admin', 'qualite', 'technique', 'infirmier', 'medecin') then raise exception 'Droits insuffisants'; end if;
  select * into z from hygiene_zones where id = p_zone and clinic_id = current_clinic_id() and active;
  if z.id is null then raise exception 'Zone introuvable'; end if;
  if p_kind = 'controle' and p_compliant is null then raise exception 'Indiquez si le contrôle est conforme'; end if;
  if p_compliant is false and coalesce(trim(p_note), '') = '' then raise exception 'Décrivez la non-conformité'; end if;
  insert into cleaning_logs(clinic_id, zone_id, kind, product, compliant, note) values (z.clinic_id, z.id, p_kind, nullif(trim(p_product), ''), case when p_kind = 'controle' then p_compliant end, nullif(trim(p_note), ''))
  returning id into v;
  -- non-conformité en zone à haut risque : alerte à l'équipe qualité
  if p_kind = 'controle' and p_compliant is false and z.risk >= 3 then
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select z.clinic_id, id, 'warn', 'Hygiène : contrôle non conforme', z.name || ' — ' || trim(p_note), '/hygiene' from profiles where clinic_id = z.clinic_id and active and role in ('qualite', 'admin');
  end if;
  return v;
end $$;

revoke all on function steril_guard(), save_steril_set(text, text, text, integer), start_steril_cycle(text, text, text[]),
  finish_steril_cycle(uuid, boolean, boolean, boolean, boolean, text), use_steril_set(text, uuid), set_diet(uuid, text, text), serve_meal(uuid, text, text),
  save_hygiene_zone(text, integer, integer), log_cleaning(uuid, text, text, boolean, text) from public, anon;
grant execute on function steril_guard(), save_steril_set(text, text, text, integer), start_steril_cycle(text, text, text[]),
  finish_steril_cycle(uuid, boolean, boolean, boolean, boolean, text), use_steril_set(text, uuid), set_diet(uuid, text, text), serve_meal(uuid, text, text),
  save_hygiene_zone(text, integer, integer), log_cleaning(uuid, text, text, boolean, text) to authenticated, service_role;
