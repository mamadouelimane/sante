-- Lot SUP2 : cuisine — plan HACCP (points de contrôle de température avec limites fixées par l'établissement,
-- relevés et actions correctives), réception des marchandises, plats témoins, menus par régime sur un cycle. Rejouable.
create table if not exists kitchen_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  sample_retention_days integer check (sample_retention_days between 1 and 30),
  menu_cycle_weeks integer not null default 4 check (menu_cycle_weeks between 1 and 8),
  updated_at timestamptz not null default now()
);
create table if not exists haccp_points (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 2),
  kind text not null check (kind in ('chambre_froide','congelateur','cuisson','maintien_chaud','refroidissement','reception','autre')),
  min_c numeric(5,1), max_c numeric(5,1),
  active boolean not null default true,
  check (min_c is not null or max_c is not null), check (min_c is null or max_c is null or min_c <= max_c)
);
create table if not exists haccp_readings (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  point_id uuid not null references haccp_points(id) on delete cascade,
  at timestamptz not null default now(),
  value_c numeric(5,1) not null check (value_c between -60 and 300),
  compliant boolean not null default true,
  corrective_action text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid()
);
create table if not exists food_receptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  received_at timestamptz not null default now(),
  supplier text not null, product text not null, lot text, use_by date,
  temperature_c numeric(5,1),
  accepted boolean not null,
  refusal_reason text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  check (accepted or length(trim(coalesce(refusal_reason, ''))) >= 3)
);
create table if not exists food_samples (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  meal_date date not null,
  meal text not null check (meal in ('petit_dejeuner','dejeuner','diner')),
  dish text not null check (length(trim(dish)) >= 2),
  keep_until date not null,
  discarded_at timestamptz,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create table if not exists menu_items (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  week integer not null check (week between 1 and 8),
  weekday integer not null check (weekday between 1 and 7),
  meal text not null check (meal in ('petit_dejeuner','dejeuner','diner')),
  diet text not null,
  dishes text not null check (length(trim(dishes)) >= 2),
  primary key (clinic_id, week, weekday, meal, diet)
);
do $$ declare t text; begin
  foreach t in array array['kitchen_settings','haccp_points','haccp_readings','food_receptions','food_samples','menu_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats'',''direction'',''qualite'',''infirmier'',''medecin''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''achats''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Un relevé hors limites exige une action corrective.
create or replace function haccp_readings_check() returns trigger language plpgsql security definer set search_path = public as $$
declare p haccp_points;
begin
  select * into p from haccp_points where id = new.point_id;
  new.compliant := (p.min_c is null or new.value_c >= p.min_c) and (p.max_c is null or new.value_c <= p.max_c);
  if not new.compliant and length(trim(coalesce(new.corrective_action, ''))) < 3 then
    raise exception 'Température hors limites (%) : indiquez l''action corrective', new.value_c;
  end if;
  return new;
end $$;
drop trigger if exists haccp_readings_check on haccp_readings;
create trigger haccp_readings_check before insert on haccp_readings for each row execute function haccp_readings_check();

create or replace function seed_demo_kitchen(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare p record; i integer; n integer := 0; w integer; d integer;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from haccp_points where clinic_id = p_clinic) then return 0; end if;
  insert into kitchen_settings (clinic_id, sample_retention_days, menu_cycle_weeks) values (p_clinic, 5, 2) on conflict do nothing;
  insert into haccp_points (clinic_id, name, kind, min_c, max_c) values
    (p_clinic, 'Chambre froide positive (viandes, poissons)', 'chambre_froide', 0, 4), (p_clinic, 'Chambre froide positive (légumes)', 'chambre_froide', 0, 8),
    (p_clinic, 'Congélateur', 'congelateur', null, -18), (p_clinic, 'Cuisson à cœur des viandes', 'cuisson', 70, null),
    (p_clinic, 'Maintien au chaud avant distribution', 'maintien_chaud', 63, null), (p_clinic, 'Refroidissement rapide (fin de cycle)', 'refroidissement', null, 10);
  for p in select * from haccp_points where clinic_id = p_clinic loop
    for i in 1..14 loop
      insert into haccp_readings (clinic_id, point_id, at, value_c, corrective_action) values (p_clinic, p.id, now() - make_interval(days => i, hours => -8),
        case when p.kind = 'chambre_froide' and i = 6 then p.max_c + 3 else coalesce((p.min_c + p.max_c) / 2, p.min_c + 4, p.max_c - 3) end,
        case when p.kind = 'chambre_froide' and i = 6 then 'Porte restée ouverte : fermée, produits contrôlés, relevé refait à 3 °C une heure après' end);
      n := n + 1;
    end loop;
  end loop;
  insert into food_receptions (clinic_id, received_at, supplier, product, lot, use_by, temperature_c, accepted, refusal_reason) values
    (p_clinic, now() - interval '1 day', 'Fournisseur de viandes (fictif)', 'Poulet entier', 'L-4471', current_date + 4, 3, true, null),
    (p_clinic, now() - interval '1 day', 'Grossiste en produits frais (fictif)', 'Poisson (thiof)', 'L-2210', current_date + 2, 9, false, 'Température à réception trop élevée'),
    (p_clinic, now() - interval '3 days', 'Grossiste alimentaire (fictif)', 'Riz brisé (sacs de 50 kg)', 'R-0912', current_date + 300, null, true, null);
  for i in 0..4 loop
    insert into food_samples (clinic_id, meal_date, meal, dish, keep_until) values (p_clinic, current_date - i, 'dejeuner', (array['Thiéboudiène', 'Yassa poulet', 'Mafé', 'Soupe kandia', 'Domoda'])[i + 1], current_date - i + 5);
  end loop;
  for w in 1..2 loop for d in 1..7 loop
    insert into menu_items (clinic_id, week, weekday, meal, diet, dishes) values
      (p_clinic, w, d, 'petit_dejeuner', 'normal', 'Bouillie de mil, pain, lait'),
      (p_clinic, w, d, 'dejeuner', 'normal', (array['Thiéboudiène','Yassa poulet','Mafé','Soupe kandia','Domoda','Thiou poisson','Riz au poulet'])[1 + (d + w) % 7] || ', fruit'),
      (p_clinic, w, d, 'diner', 'normal', (array['Couscous de mil au lait','Ndambé','Soupe de légumes et pain','Fondé','Lakh','Pâtes à la viande','Omelette et légumes'])[1 + (d + 2 * w) % 7]),
      (p_clinic, w, d, 'dejeuner', 'diabetique', 'Poisson grillé, légumes vapeur, petite portion de riz complet, fruit peu sucré'),
      (p_clinic, w, d, 'dejeuner', 'sans_sel', 'Poulet rôti sans sel, légumes, riz, fruit'),
      (p_clinic, w, d, 'dejeuner', 'mixe', 'Purée de légumes et viande mixée, compote');
  end loop; end loop;
  return n;
end $$;
revoke execute on function seed_demo_kitchen(uuid) from public, anon, authenticated;
grant execute on function seed_demo_kitchen(uuid) to service_role;
select seed_demo_kitchen(id) from clinics where is_demo;
