-- Lot 82 : marchés publics et inventaires physiques.
--  Marchés : plan de passation (objet, nature, montant estimé), procédure déduite des seuils réglés par l'établissement
--  (à vérifier par la cellule de passation au regard du Code des marchés publics en vigueur), étapes suivies
--  (lancement, ouverture des plis, attribution, contrat), offres reçues, contrôle du fractionnement.
--  Inventaires : comptage des lots de médicaments (écarts, validation par une seconde personne, ajustement du stock)
--  et pointage du matériel (présent, absent, déplacé).

create table if not exists procurement_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  threshold_quote int not null default 5000000,      -- en dessous : demande de cotation (au moins 3 devis)
  threshold_drp int not null default 25000000,       -- en dessous : demande de renseignements et de prix ; au-delà : appel d'offres
  min_quotes int not null default 3 check (min_quotes between 1 and 10),
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (threshold_quote > 0 and threshold_drp > threshold_quote)
);

create table if not exists tenders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  year int not null,
  subject text not null check (length(trim(subject)) >= 5),
  nature text not null check (nature in ('fournitures', 'travaux', 'services', 'prestations_intellectuelles')),
  category text not null,                               -- famille homogène (médicaments, réactifs, entretien…) pour le contrôle du fractionnement
  estimated_amount bigint not null check (estimated_amount > 0),
  procedure text not null check (procedure in ('cotation', 'drp', 'appel_offres', 'entente_directe')),
  justification text,                                   -- obligatoire pour une entente directe ou une procédure moins exigeante que celle des seuils
  status text not null default 'planifie' check (status in ('planifie', 'lance', 'ouverture', 'attribue', 'contrat', 'execute', 'infructueux', 'annule')),
  planned_launch date,
  launched_at date, bids_opened_at date, awarded_at date, contract_signed_at date,
  awarded_supplier_id uuid references suppliers(id) on delete set null,
  awarded_amount bigint,
  award_note text,
  purchase_order_id uuid references purchase_orders(id) on delete set null,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, number)
);

create table if not exists tender_bids (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  tender_id uuid not null references tenders(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete restrict,
  amount bigint not null check (amount > 0),
  compliant boolean not null default true,
  note text,
  received_at timestamptz not null default now(),
  unique (tender_id, supplier_id)
);

create table if not exists inventory_counts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number text not null,
  kind text not null check (kind in ('stock', 'materiel')),
  scope text,
  status text not null default 'en_cours' check (status in ('en_cours', 'valide', 'annule')),
  opened_by uuid references profiles(id) on delete set null default auth.uid(),
  opened_at timestamptz not null default now(),
  validated_by uuid references profiles(id) on delete set null,
  validated_at timestamptz,
  note text,
  unique (clinic_id, number)
);

create table if not exists inventory_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  count_id uuid not null references inventory_counts(id) on delete cascade,
  lot_id uuid references stock_lots(id) on delete cascade,
  equipment_id uuid references equipment(id) on delete cascade,
  label text not null,
  expected numeric,
  counted numeric check (counted is null or counted >= 0),
  presence text check (presence in ('present', 'absent', 'deplace')),
  found_location text,
  counted_by uuid references profiles(id) on delete set null,
  counted_at timestamptz,
  check ((lot_id is null) <> (equipment_id is null))
);
create index if not exists inventory_lines_count on inventory_lines(count_id);

do $$ declare t text; begin
  foreach t in array array['procurement_settings', 'tenders', 'tender_bids', 'inventory_counts', 'inventory_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''achats'', ''direction'', ''comptable'', ''pharmacie'', ''technique''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
  end loop;
end $$;
create trigger tenders_audit after insert or update or delete on tenders for each row execute function trg_audit();
create trigger tender_bids_audit after insert or update or delete on tender_bids for each row execute function trg_audit();
create trigger inventory_counts_audit after insert or update or delete on inventory_counts for each row execute function trg_audit();
create trigger inventory_lines_audit after insert or update or delete on inventory_lines for each row execute function trg_audit();

create or replace function proc_guard() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin', 'achats', 'direction') then raise exception 'Réservé à la cellule de passation des marchés'; end if;
end $$;

create or replace function set_procurement_settings(p_quote int, p_drp int, p_min int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à la direction'; end if;
  insert into procurement_settings(clinic_id, threshold_quote, threshold_drp, min_quotes, updated_by, updated_at)
  values (current_clinic_id(), p_quote, p_drp, p_min, auth.uid(), now())
  on conflict (clinic_id) do update set threshold_quote = excluded.threshold_quote, threshold_drp = excluded.threshold_drp, min_quotes = excluded.min_quotes, updated_by = auth.uid(), updated_at = now();
end $$;

-- Procédure exigée par les seuils pour un montant.
create or replace function required_procedure(p_amount bigint) returns text language sql stable security definer set search_path = public as $$
  select case when p_amount < coalesce(s.threshold_quote, 5000000) then 'cotation' when p_amount < coalesce(s.threshold_drp, 25000000) then 'drp' else 'appel_offres' end
    from (select 1) x left join procurement_settings s on s.clinic_id = current_clinic_id()
$$;

create or replace function plan_tender(p_subject text, p_nature text, p_category text, p_amount bigint, p_procedure text, p_justification text, p_launch date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid; req text; rank_req int; rank_p int; y int := extract(year from coalesce(p_launch, current_date)); v_cat_total bigint; warn text[] := '{}';
begin
  perform proc_guard();
  req := required_procedure(p_amount);
  rank_req := array_position(array['cotation', 'drp', 'appel_offres'], req);
  rank_p := array_position(array['cotation', 'drp', 'appel_offres'], p_procedure);
  if (p_procedure = 'entente_directe' or rank_p < rank_req) and coalesce(trim(p_justification), '') = '' then
    raise exception 'Le montant impose « % » : justifiez le choix d''une procédure moins exigeante', req;
  end if;
  insert into tenders(clinic_id, number, year, subject, nature, category, estimated_amount, procedure, justification, planned_launch)
  values (current_clinic_id(), 'M' || y || '-' || lpad(next_counter(current_clinic_id(), 'marche')::text, 3, '0'), y, trim(p_subject), p_nature, lower(trim(p_category)),
          p_amount, p_procedure, nullif(trim(p_justification), ''), p_launch)
  returning id into v;
  -- fractionnement : marchés de même famille dans l'année dont le cumul franchit un seuil que chacun reste en dessous
  select sum(estimated_amount) into v_cat_total from tenders
   where clinic_id = current_clinic_id() and year = y and category = lower(trim(p_category)) and nature = p_nature and status <> 'annule';
  if (select count(*) from tenders where clinic_id = current_clinic_id() and year = y and category = lower(trim(p_category)) and nature = p_nature and status <> 'annule') > 1
     and array_position(array['cotation', 'drp', 'appel_offres'], required_procedure(v_cat_total)) >
         (select max(array_position(array['cotation', 'drp', 'appel_offres'], required_procedure(estimated_amount))) from tenders
           where clinic_id = current_clinic_id() and year = y and category = lower(trim(p_category)) and nature = p_nature and status <> 'annule') then
    warn := warn || format('Risque de fractionnement : %s marchés « %s » en %s pour %s FCFA au total, ce qui relève de « %s »',
      (select count(*) from tenders where clinic_id = current_clinic_id() and year = y and category = lower(trim(p_category)) and nature = p_nature and status <> 'annule'),
      lower(trim(p_category)), y, v_cat_total, required_procedure(v_cat_total));
  end if;
  return jsonb_build_object('id', v, 'warnings', to_jsonb(warn));
end $$;

create or replace function tender_step(p_tender uuid, p_step text, p_date date, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t tenders; n int; s procurement_settings;
begin
  perform proc_guard();
  select * into t from tenders where id = p_tender and clinic_id = current_clinic_id();
  if t.id is null then raise exception 'Marché introuvable'; end if;
  if p_step = 'lance' and t.status = 'planifie' then update tenders set status = 'lance', launched_at = coalesce(p_date, current_date) where id = t.id;
  elsif p_step = 'ouverture' and t.status = 'lance' then
    select * into s from procurement_settings where clinic_id = t.clinic_id;
    select count(*) into n from tender_bids where tender_id = t.id;
    if n = 0 then raise exception 'Aucune offre enregistrée'; end if;
    if t.procedure = 'cotation' and n < coalesce(s.min_quotes, 3) and coalesce(trim(p_note), '') = '' then
      raise exception 'Demande de cotation : % devis au moins (% reçu) ; justifiez pour continuer', coalesce(s.min_quotes, 3), n;
    end if;
    update tenders set status = 'ouverture', bids_opened_at = coalesce(p_date, current_date), award_note = coalesce(nullif(trim(p_note), ''), award_note) where id = t.id;
  elsif p_step = 'contrat' and t.status = 'attribue' then update tenders set status = 'contrat', contract_signed_at = coalesce(p_date, current_date) where id = t.id;
  elsif p_step = 'execute' and t.status = 'contrat' then update tenders set status = 'execute' where id = t.id;
  elsif p_step in ('infructueux', 'annule') and t.status in ('planifie', 'lance', 'ouverture') then
    if coalesce(trim(p_note), '') = '' then raise exception 'Motif obligatoire'; end if;
    update tenders set status = p_step, award_note = trim(p_note) where id = t.id;
  else raise exception 'Étape impossible depuis l''état « % »', t.status;
  end if;
end $$;

create or replace function add_bid(p_tender uuid, p_supplier uuid, p_amount bigint, p_compliant boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t tenders;
begin
  perform proc_guard();
  select * into t from tenders where id = p_tender and clinic_id = current_clinic_id();
  if t.id is null then raise exception 'Marché introuvable'; end if;
  if t.status <> 'lance' then raise exception 'Les offres se saisissent pendant la consultation (marché lancé)'; end if;
  if not exists (select 1 from suppliers where id = p_supplier and clinic_id = t.clinic_id) then raise exception 'Fournisseur introuvable'; end if;
  insert into tender_bids(clinic_id, tender_id, supplier_id, amount, compliant, note) values (t.clinic_id, t.id, p_supplier, p_amount, coalesce(p_compliant, true), nullif(trim(p_note), ''))
  on conflict (tender_id, supplier_id) do update set amount = excluded.amount, compliant = excluded.compliant, note = excluded.note;
end $$;

-- Attribution : à l'offre conforme la moins-disante, sauf justification écrite.
create or replace function award_tender(p_tender uuid, p_bid uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare t tenders; b tender_bids; best tender_bids;
begin
  perform proc_guard();
  select * into t from tenders where id = p_tender and clinic_id = current_clinic_id();
  if t.id is null then raise exception 'Marché introuvable'; end if;
  if t.status <> 'ouverture' then raise exception 'Attribution possible après l''ouverture des plis'; end if;
  select * into b from tender_bids where id = p_bid and tender_id = t.id;
  if b.id is null then raise exception 'Offre introuvable'; end if;
  if not b.compliant then raise exception 'Offre non conforme : elle ne peut pas être retenue'; end if;
  select * into best from tender_bids where tender_id = t.id and compliant order by amount, received_at limit 1;
  if b.id <> best.id and coalesce(trim(p_note), '') = '' then raise exception 'Cette offre n''est pas la moins-disante : justifiez l''attribution'; end if;
  update tenders set status = 'attribue', awarded_at = current_date, awarded_supplier_id = b.supplier_id, awarded_amount = b.amount,
         award_note = coalesce(nullif(trim(p_note), ''), 'Offre conforme la moins-disante') where id = t.id;
end $$;

-- Inventaire : photographie des quantités théoriques à l'ouverture.
create or replace function open_inventory(p_kind text, p_scope text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if p_kind = 'stock' and not has_role('admin', 'pharmacie', 'direction') then raise exception 'Inventaire de stock réservé à la pharmacie'; end if;
  if p_kind = 'materiel' and not has_role('admin', 'technique', 'achats', 'direction') then raise exception 'Inventaire du matériel réservé au service technique'; end if;
  if exists (select 1 from inventory_counts where clinic_id = current_clinic_id() and kind = p_kind and status = 'en_cours') then raise exception 'Un inventaire de ce type est déjà en cours'; end if;
  insert into inventory_counts(clinic_id, number, kind, scope) values (current_clinic_id(), 'INV-' || lpad(next_counter(current_clinic_id(), 'inventaire')::text, 4, '0'), p_kind, nullif(trim(p_scope), ''))
  returning id into v;
  if p_kind = 'stock' then
    insert into inventory_lines(clinic_id, count_id, lot_id, label, expected)
    select l.clinic_id, v, l.id, d.dci || ' ' || coalesce(d.strength, '') || ' — lot ' || coalesce(l.lot_number, '?') || ' (exp. ' || to_char(l.expiry, 'MM/YYYY') || ')', l.quantity
      from stock_lots l join drugs d on d.id = l.drug_id where l.clinic_id = current_clinic_id() and l.quantity > 0;
  else
    insert into inventory_lines(clinic_id, count_id, equipment_id, label, expected)
    select e.clinic_id, v, e.id, coalesce(e.inventory_number, '?') || ' — ' || e.name || coalesce(' (' || e.location || ')', ''), 1
      from equipment e where e.clinic_id = current_clinic_id() and e.status <> 'reforme';
  end if;
  return v;
end $$;

create or replace function count_line(p_line uuid, p_counted numeric, p_presence text, p_location text) returns void
language plpgsql security definer set search_path = public as $$
declare l inventory_lines; c inventory_counts;
begin
  select * into l from inventory_lines where id = p_line and clinic_id = current_clinic_id();
  if l.id is null then raise exception 'Ligne introuvable'; end if;
  select * into c from inventory_counts where id = l.count_id;
  if c.status <> 'en_cours' then raise exception 'Inventaire clos'; end if;
  if c.kind = 'stock' and not has_role('admin', 'pharmacie', 'direction') then raise exception 'Réservé à la pharmacie'; end if;
  if c.kind = 'materiel' and not has_role('admin', 'technique', 'achats', 'direction') then raise exception 'Réservé au service technique'; end if;
  update inventory_lines set counted = case when c.kind = 'stock' then p_counted else null end,
         presence = case when c.kind = 'materiel' then p_presence else null end, found_location = nullif(trim(p_location), ''), counted_by = auth.uid(), counted_at = now()
   where id = l.id;
end $$;

-- Validation par une autre personne que celle qui a ouvert l'inventaire : ajuste le stock (mouvement « ajustement ») ou les emplacements.
create or replace function validate_inventory(p_count uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c inventory_counts; r record; n_adj int := 0; n_missing int := 0; left_ int;
begin
  select * into c from inventory_counts where id = p_count and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Inventaire introuvable'; end if;
  if c.status <> 'en_cours' then raise exception 'Inventaire déjà clos'; end if;
  if not has_role('admin', 'direction', 'pharmacie', 'technique') then raise exception 'Droits insuffisants'; end if;
  if c.opened_by = auth.uid() then raise exception 'La validation doit être faite par une autre personne que celle qui a ouvert l''inventaire'; end if;
  select count(*) into left_ from inventory_lines where count_id = c.id and counted is null and presence is null;
  if left_ > 0 then raise exception '% ligne(s) non comptée(s)', left_; end if;
  if c.kind = 'stock' then
    for r in select l.*, sl.drug_id from inventory_lines l join stock_lots sl on sl.id = l.lot_id where l.count_id = c.id and l.counted <> l.expected loop
      update stock_lots set quantity = r.counted where id = r.lot_id;
      insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
      values (c.clinic_id, r.drug_id, r.lot_id, 'ajustement', (r.counted - r.expected)::int, 'Inventaire ' || c.number, auth.uid());
      n_adj := n_adj + 1;
    end loop;
  else
    for r in select * from inventory_lines where count_id = c.id and presence = 'deplace' and found_location is not null loop
      update equipment set location = r.found_location where id = r.equipment_id;
    end loop;
    select count(*) into n_missing from inventory_lines where count_id = c.id and presence = 'absent';
  end if;
  update inventory_counts set status = 'valide', validated_by = auth.uid(), validated_at = now(), note = nullif(trim(p_note), '') where id = c.id;
  return jsonb_build_object('ajustements', n_adj, 'absents', n_missing);
end $$;

revoke all on function proc_guard(), set_procurement_settings(int, int, int), required_procedure(bigint), plan_tender(text, text, text, bigint, text, text, date),
  tender_step(uuid, text, date, text), add_bid(uuid, uuid, bigint, boolean, text), award_tender(uuid, uuid, text), open_inventory(text, text),
  count_line(uuid, numeric, text, text), validate_inventory(uuid, text) from public, anon;
grant execute on function proc_guard(), set_procurement_settings(int, int, int), required_procedure(bigint), plan_tender(text, text, text, bigint, text, text, date),
  tender_step(uuid, text, date, text), add_bid(uuid, uuid, bigint, boolean, text), award_tender(uuid, uuid, text), open_inventory(text, text),
  count_line(uuid, numeric, text, text), validate_inventory(uuid, text) to authenticated, service_role;
