-- Lot 157 : kits et matériel du programme opératoire — kit de chaque intervention généré depuis la fiche de préférences,
-- boîtes stériles affectées par code (stérilité vérifiée pour la date), consommables et implants préparés, vérification
-- à l'ouverture en salle (utilisation des boîtes tracée : boîte → cycle → patient). Rejouable.

create table if not exists surgery_kits (
  surgery_id uuid primary key references surgeries(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  card_id uuid references preference_cards(id) on delete set null,
  generated_by uuid references profiles(id) on delete set null default auth.uid(),
  generated_at timestamptz not null default now(),
  checked_by uuid references profiles(id) on delete set null,
  checked_at timestamptz
);
create table if not exists surgery_kit_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgery_kits(surgery_id) on delete cascade,
  kind text not null check (kind in ('boite', 'consommable', 'implant', 'instrument')),
  label text not null,
  quantity integer not null default 1 check (quantity between 1 and 500),
  set_id uuid references steril_sets(id) on delete set null,
  prepared boolean not null default false,
  prepared_by uuid references profiles(id) on delete set null,
  prepared_at timestamptz
);
create index if not exists surgery_kit_lines_surgery_idx on surgery_kit_lines (surgery_id);
create index if not exists surgery_kit_lines_set_idx on surgery_kit_lines (set_id) where set_id is not null;
alter table surgery_kits enable row level security;
alter table surgery_kit_lines enable row level security;
drop policy if exists surgery_kits_select on surgery_kits;
drop policy if exists surgery_kit_lines_select on surgery_kit_lines;
create policy surgery_kits_select on surgery_kits for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','technique','qualite'));
create policy surgery_kit_lines_select on surgery_kit_lines for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','technique','qualite'));
grant select on surgery_kits, surgery_kit_lines to authenticated;
revoke all on surgery_kits, surgery_kit_lines from anon;
grant all on surgery_kits, surgery_kit_lines to service_role;

create or replace function kit_guard() returns void language plpgsql stable as $$
begin
  if not has_role('admin','medecin','infirmier','technique') then raise exception 'Réservé à l''équipe du bloc et à la stérilisation'; end if;
end $$;

-- génération du kit depuis la fiche de préférences du chirurgien pour cet acte
create or replace function kit_generate(p_surgery uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare s surgeries; c preference_cards; n integer := 0; t text; m text[]; kinds text[] := array['consommable', 'implant', 'instrument']; k int;
begin
  perform kit_guard();
  select * into s from surgeries where id = p_surgery and clinic_id = (select current_clinic_id());
  if s.id is null then raise exception 'Intervention introuvable'; end if;
  if s.status in ('terminee', 'annulee') then raise exception 'Intervention terminée ou annulée'; end if;
  if exists (select 1 from surgery_kits where surgery_id = s.id) then raise exception 'Kit déjà préparé pour cette intervention'; end if;
  select * into c from preference_cards where clinic_id = s.clinic_id and surgeon_id = s.surgeon_id and lower(trim(procedure)) = lower(trim(s.procedure)) order by updated_at desc limit 1;
  if c.id is null then
    select * into c from preference_cards where clinic_id = s.clinic_id and surgeon_id = s.surgeon_id and (s.procedure ilike '%' || procedure || '%' or procedure ilike '%' || s.procedure || '%') order by updated_at desc limit 1;
  end if;
  if c.id is null then raise exception 'Aucune fiche de préférences du chirurgien pour cet acte : créez-la dans Bloc → Fiches de préférences'; end if;
  insert into surgery_kits (surgery_id, clinic_id, card_id) values (s.id, s.clinic_id, c.id);
  -- boîtes : une ligne par type de boîte (nom), autant que la fiche en cite
  insert into surgery_kit_lines (clinic_id, surgery_id, kind, label, quantity)
    select s.clinic_id, s.id, 'boite', st.name, 1 from steril_sets st, unnest(coalesce(c.sets, '{}')) with ordinality u(id, o) where st.id = u.id order by u.o;
  get diagnostics n = row_count;
  -- consommables, implants, instruments : une ligne par ligne de texte (« 2 × … » donne la quantité)
  for k in 1..3 loop
    for t in select trim(x) from regexp_split_to_table(coalesce(case k when 1 then c.consumables when 2 then c.implants else c.instruments end, ''), E'[\\n;]+') x where trim(x) <> '' loop
      m := regexp_match(t, '^(\d{1,3})\s*[×x*]\s*(.+)$');
      insert into surgery_kit_lines (clinic_id, surgery_id, kind, label, quantity)
        values (s.clinic_id, s.id, kinds[k], coalesce(trim(m[2]), t), coalesce(m[1]::int, 1));
      n := n + 1;
    end loop;
  end loop;
  if n = 0 then raise exception 'La fiche de préférences ne contient ni boîte ni matériel'; end if;
  return n;
end $$;

-- affectation d'une boîte physique (par son code) : bon type, stérile jusqu'au jour de l'intervention, non réservée ailleurs
create or replace function kit_assign_box(p_line uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare l surgery_kit_lines; s surgeries; b steril_sets;
begin
  perform kit_guard();
  select * into l from surgery_kit_lines where id = p_line and clinic_id = (select current_clinic_id()) for update;
  if l.id is null or l.kind <> 'boite' then raise exception 'Ligne de boîte introuvable'; end if;
  if exists (select 1 from surgery_kits where surgery_id = l.surgery_id and checked_at is not null) then raise exception 'Kit déjà vérifié en salle'; end if;
  select * into s from surgeries where id = l.surgery_id;
  select * into b from steril_sets where clinic_id = l.clinic_id and code = upper(trim(p_code));
  if b.id is null then raise exception 'Boîte inconnue : %', upper(trim(p_code)); end if;
  if b.name <> l.label then raise exception 'Mauvaise boîte : % attendue, % scannée', l.label, b.name; end if;
  if b.status <> 'sterile' then raise exception 'Boîte non stérile (%) : ne pas préparer', b.status; end if;
  if b.sterile_until < s.scheduled_at::date then raise exception 'Stérilité expirée avant l''intervention (jusqu''au %)', to_char(b.sterile_until, 'DD/MM/YYYY'); end if;
  if exists (select 1 from surgery_kit_lines x join surgery_kits k on k.surgery_id = x.surgery_id join surgeries y on y.id = x.surgery_id
             where x.set_id = b.id and x.id <> l.id and k.checked_at is null and y.status in ('programmee', 'en_cours')) then
    raise exception 'Boîte % déjà réservée pour une autre intervention', b.code;
  end if;
  update surgery_kit_lines set set_id = b.id, prepared = true, prepared_by = auth.uid(), prepared_at = now() where id = l.id;
end $$;

create or replace function kit_prepare(p_line uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare l surgery_kit_lines;
begin
  perform kit_guard();
  select * into l from surgery_kit_lines where id = p_line and clinic_id = (select current_clinic_id()) for update;
  if l.id is null or l.kind = 'boite' then raise exception 'Ligne introuvable (une boîte s''affecte par son code)'; end if;
  if exists (select 1 from surgery_kits where surgery_id = l.surgery_id and checked_at is not null) then raise exception 'Kit déjà vérifié en salle'; end if;
  update surgery_kit_lines set prepared = p_done, prepared_by = case when p_done then auth.uid() end, prepared_at = case when p_done then now() end where id = l.id;
end $$;

-- vérification à l'ouverture en salle : tout est prêt ; chaque boîte est utilisée (stérilité revérifiée, traçabilité patient)
create or replace function kit_check(p_surgery uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare k surgery_kits; l record; n integer := 0;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé à l''équipe du bloc'; end if;
  select * into k from surgery_kits where surgery_id = p_surgery and clinic_id = (select current_clinic_id()) for update;
  if k.surgery_id is null then raise exception 'Aucun kit pour cette intervention'; end if;
  if k.checked_at is not null then raise exception 'Kit déjà vérifié'; end if;
  if exists (select 1 from surgery_kit_lines where surgery_id = p_surgery and not prepared) then
    raise exception 'Kit incomplet : % élément(s) non préparé(s)', (select count(*) from surgery_kit_lines where surgery_id = p_surgery and not prepared);
  end if;
  for l in select b.code from surgery_kit_lines x join steril_sets b on b.id = x.set_id where x.surgery_id = p_surgery and x.kind = 'boite' loop
    perform use_steril_set(l.code, p_surgery); n := n + 1;
  end loop;
  update surgery_kits set checked_at = now(), checked_by = auth.uid() where surgery_id = p_surgery;
  return n;
end $$;
revoke all on function kit_generate(uuid), kit_assign_box(uuid, text), kit_prepare(uuid, boolean), kit_check(uuid) from public, anon;
grant execute on function kit_generate(uuid), kit_assign_box(uuid, text), kit_prepare(uuid, boolean), kit_check(uuid) to authenticated;
