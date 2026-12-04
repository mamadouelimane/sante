-- Lot TEC4 : rondes techniques. Une ronde est une liste de points à relever (mesure avec bornes, ou contrôle
-- visuel « conforme / non conforme ») ; toute valeur hors bornes ou tout point non conforme ouvre un ordre de
-- travail. Bornes saisies par l'établissement. Rejouable.
create table if not exists round_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 3),
  frequency text not null default 'quotidienne' check (frequency in ('quotidienne','hebdomadaire','mensuelle')),
  location text,
  equipment_id uuid references equipment(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists round_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  template_id uuid not null references round_templates(id) on delete cascade,
  position integer not null default 0,
  label text not null check (length(trim(label)) >= 2),
  kind text not null check (kind in ('mesure','controle')),
  unit text,
  min_value numeric,
  max_value numeric,
  check (kind = 'controle' or min_value is not null or max_value is not null),
  check (min_value is null or max_value is null or min_value <= max_value)
);
create table if not exists round_runs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  template_id uuid not null references round_templates(id) on delete cascade,
  done_at timestamptz not null default now(),
  done_by uuid references profiles(id) on delete set null default auth.uid(),
  anomalies integer not null default 0,
  notes text,
  work_order_id uuid references work_orders(id) on delete set null
);
create table if not exists round_run_values (
  run_id uuid not null references round_runs(id) on delete cascade,
  item_id uuid not null references round_items(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  value numeric,
  ok boolean,
  anomaly boolean not null default false,
  comment text,
  primary key (run_id, item_id)
);
create index if not exists round_runs_t on round_runs (template_id, done_at desc);
do $$ declare t text; begin
  foreach t in array array['round_templates','round_items','round_runs','round_run_values'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'',''direction'',''qualite''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''technique''))', t || '_write', t);
    execute format('grant select, insert, update on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Enregistre une ronde : p_values = [{"item": uuid, "value": nombre|null, "ok": bool|null, "comment": texte}].
create or replace function submit_round(p_template uuid, p_values jsonb, p_notes text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare t round_templates; i round_items; v jsonb; r uuid; num numeric; okv boolean; bad boolean; n integer := 0; lines text := ''; w uuid;
begin
  if not has_role('admin','technique') then raise exception 'Réservé à l''équipe technique'; end if;
  select * into t from round_templates where id = p_template and clinic_id = (select current_clinic_id()) and active;
  if t.id is null then raise exception 'Ronde introuvable'; end if;
  insert into round_runs (clinic_id, template_id, notes) values (t.clinic_id, t.id, nullif(trim(p_notes), '')) returning id into r;
  for i in select * from round_items where template_id = t.id order by position loop
    select x into v from jsonb_array_elements(p_values) x where x->>'item' = i.id::text limit 1;
    num := nullif(v->>'value', '')::numeric;
    okv := case when v->>'ok' in ('true','false') then (v->>'ok')::boolean end;
    if i.kind = 'mesure' and num is null then raise exception 'Valeur manquante : %', i.label; end if;
    if i.kind = 'controle' and okv is null then raise exception 'Point non renseigné : %', i.label; end if;
    bad := (i.kind = 'mesure' and ((i.min_value is not null and num < i.min_value) or (i.max_value is not null and num > i.max_value))) or (i.kind = 'controle' and not okv);
    insert into round_run_values (run_id, item_id, clinic_id, value, ok, anomaly, comment) values (r, i.id, t.clinic_id, num, okv, bad, nullif(trim(v->>'comment'), ''));
    if bad then
      n := n + 1;
      lines := lines || '• ' || i.label || ' : ' || case when i.kind = 'mesure' then num::text || coalesce(' ' || i.unit, '') || ' (attendu ' || coalesce('≥ ' || i.min_value::text, '') || case when i.min_value is not null and i.max_value is not null then ' et ' else '' end || coalesce('≤ ' || i.max_value::text, '') || ')' else 'non conforme' end
        || coalesce(' — ' || nullif(trim(v->>'comment'), ''), '') || E'\n';
    end if;
  end loop;
  update round_runs set anomalies = n where id = r;
  if n > 0 then
    insert into work_orders (clinic_id, equipment_id, kind, priority, title, description, equipment_down, location, due_on)
    values (t.clinic_id, t.equipment_id, 'corrective', 'haute', 'Ronde « ' || t.name || ' » : ' || n || ' anomalie(s)', rtrim(lines, E'\n'), false, t.location, current_date + 1)
    returning id into w;
    update round_runs set work_order_id = w where id = r;
  end if;
  return r;
end $$;
grant execute on function submit_round(uuid, jsonb, text) to authenticated;

-- Démonstration : trois rondes usuelles (bornes indicatives saisies comme par l'établissement) et deux semaines d'historique.
create or replace function seed_demo_rounds(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare t uuid; d integer; r uuid; it record; n integer := 0; ge uuid; fr uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from round_templates where clinic_id = p_clinic) then return 0; end if;
  select id into ge from equipment where clinic_id = p_clinic and category = 'energie' and status <> 'reforme' limit 1;
  select id into fr from equipment where clinic_id = p_clinic and category = 'froid' and status <> 'reforme' limit 1;
  insert into round_templates (clinic_id, name, frequency, location, equipment_id) values (p_clinic, 'Groupe électrogène', 'quotidienne', 'Local du groupe', ge) returning id into t;
  insert into round_items (clinic_id, template_id, position, label, kind, unit, min_value, max_value) values
    (p_clinic, t, 1, 'Niveau de gasoil', 'mesure', '%', 40, null), (p_clinic, t, 2, 'Tension de la batterie de démarrage', 'mesure', 'V', 12.2, 14.5),
    (p_clinic, t, 3, 'Niveau d''huile', 'controle', null, null, null), (p_clinic, t, 4, 'Absence de fuite', 'controle', null, null, null);
  insert into round_templates (clinic_id, name, frequency, location, equipment_id) values (p_clinic, 'Chaîne du froid', 'quotidienne', 'Pharmacie, vaccination, morgue', fr) returning id into t;
  insert into round_items (clinic_id, template_id, position, label, kind, unit, min_value, max_value) values
    (p_clinic, t, 1, 'Réfrigérateur de vaccins', 'mesure', '°C', 2, 8), (p_clinic, t, 2, 'Réfrigérateur de la pharmacie', 'mesure', '°C', 2, 8),
    (p_clinic, t, 3, 'Cellules de la morgue', 'mesure', '°C', 0, 6), (p_clinic, t, 4, 'Enregistreur de température en marche', 'controle', null, null, null);
  insert into round_templates (clinic_id, name, frequency, location) values (p_clinic, 'Centrale d''oxygène et vide médical', 'quotidienne', 'Centrale de fluides médicaux') returning id into t;
  insert into round_items (clinic_id, template_id, position, label, kind, unit, min_value, max_value) values
    (p_clinic, t, 1, 'Pression du réseau d''oxygène', 'mesure', 'bar', 4, 5.5), (p_clinic, t, 2, 'Bouteilles pleines en réserve', 'mesure', 'bouteilles', 10, null),
    (p_clinic, t, 3, 'Pression de vide', 'mesure', 'kPa', null, -60), (p_clinic, t, 4, 'Alarmes de la centrale fonctionnelles', 'controle', null, null, null);
  for t in select id from round_templates where clinic_id = p_clinic loop
    for d in 1..14 loop
      insert into round_runs (clinic_id, template_id, done_at, done_by) values (p_clinic, t, now() - make_interval(days => d, hours => 0) + interval '7 hours' - (now() - date_trunc('day', now())), (select id from profiles where clinic_id = p_clinic and role = 'technique' limit 1)) returning id into r;
      for it in select * from round_items where template_id = t loop
        insert into round_run_values (run_id, item_id, clinic_id, value, ok) values (r, it.id, p_clinic,
          case when it.kind = 'mesure' then coalesce((it.min_value + coalesce(it.max_value, it.min_value * 2)) / 2, it.max_value * 1.2) end,
          case when it.kind = 'controle' then true end);
      end loop;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_rounds(uuid) from public, anon, authenticated;
grant execute on function seed_demo_rounds(uuid) to service_role;
select seed_demo_rounds(id) from clinics where is_demo;
