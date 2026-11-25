-- Gravity Santé — lot 99 : magasin central et logistique commune de l'hôpital, circuits de validation.
-- Le magasin central approvisionne tous les services (consommables, fournitures de bureau, entretien,
-- linge, petit matériel). Les services font des demandes internes, validées selon un circuit configurable,
-- préparées puis livrées par le magasin ; chaque sortie est valorisée au coût moyen pondéré et imputée au
-- service consommateur (comptabilité analytique). Le magasin se réapprovisionne par le circuit d'achat
-- existant (demande d'achat → bon de commande → réception), qui alimente désormais le magasin.
-- Les circuits de validation sont génériques : demandes internes, demandes d'achat, bons de commande
-- (et documents qualité, lot 100). Idempotent.

-- ================================================================ circuits de validation
create table if not exists approval_circuits (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  object_type text not null check (object_type in ('demande_interne', 'demande_achat', 'bon_commande', 'document')),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (clinic_id, object_type)
);
create table if not exists approval_steps (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  circuit_id uuid not null references approval_circuits(id) on delete cascade,
  position integer not null check (position between 1 and 9),
  label text not null,
  approver_role staff_role,
  approver_id uuid references profiles(id) on delete set null,
  head_of_department boolean not null default false,   -- le chef du service concerné
  min_amount bigint not null default 0,                -- étape requise à partir de ce montant (FCFA)
  check (approver_role is not null or approver_id is not null or head_of_department),
  unique (circuit_id, position)
);
create table if not exists approvals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  object_type text not null,
  object_id uuid not null,
  object_label text,
  link text,
  amount bigint not null default 0,
  department_id uuid references departments(id) on delete set null,
  position integer not null,
  label text not null,
  approver_role staff_role,
  approver_id uuid references profiles(id) on delete set null,
  status text not null default 'en_attente' check (status in ('en_attente', 'approuve', 'rejete', 'annule')),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  comment text,
  created_at timestamptz not null default now()
);
create index if not exists approvals_object on approvals(object_type, object_id);
create index if not exists approvals_pending on approvals(clinic_id, status) where status = 'en_attente';

alter table approval_circuits enable row level security;
alter table approval_steps enable row level security;
alter table approvals enable row level security;
drop policy if exists approval_circuits_read on approval_circuits;
create policy approval_circuits_read on approval_circuits for select using (clinic_id = current_clinic_id());
drop policy if exists approval_circuits_write on approval_circuits;
create policy approval_circuits_write on approval_circuits for all using (clinic_id = current_clinic_id() and has_role('admin')) with check (clinic_id = current_clinic_id() and has_role('admin'));
drop policy if exists approval_steps_read on approval_steps;
create policy approval_steps_read on approval_steps for select using (clinic_id = current_clinic_id());
drop policy if exists approval_steps_write on approval_steps;
create policy approval_steps_write on approval_steps for all using (clinic_id = current_clinic_id() and has_role('admin')) with check (clinic_id = current_clinic_id() and has_role('admin'));
drop policy if exists approvals_read on approvals;
create policy approvals_read on approvals for select using (clinic_id = current_clinic_id());

-- la personne connectée peut-elle décider de cette étape ?
create or replace function approval_can_decide(a approvals) returns boolean
language sql stable security definer set search_path = public as $$
  select a.clinic_id = current_clinic_id() and (
    has_role('admin')
    or (a.approver_id is not null and a.approver_id = auth.uid())
    or (a.approver_role is not null and has_role(a.approver_role)))
$$;

-- démarre le circuit ; renvoie le nombre d'étapes à franchir (0 : rien à valider)
create or replace function approval_start(p_type text, p_id uuid, p_amount bigint, p_department uuid, p_label text, p_link text)
returns integer language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); s record; n integer := 0; head uuid;
begin
  update approvals set status = 'annule' where object_type = p_type and object_id = p_id and status = 'en_attente';
  select head_id into head from departments where id = p_department;
  for s in select st.* from approval_steps st join approval_circuits ci on ci.id = st.circuit_id
           where ci.clinic_id = c and ci.object_type = p_type and ci.active and st.min_amount <= coalesce(p_amount, 0) order by st.position loop
    if s.head_of_department and head is null and s.approver_role is null and s.approver_id is null then continue; end if; -- service sans chef désigné
    insert into approvals(clinic_id, object_type, object_id, object_label, link, amount, department_id, position, label, approver_role, approver_id)
    values (c, p_type, p_id, p_label, p_link, coalesce(p_amount, 0), p_department, s.position, s.label, s.approver_role,
            case when s.head_of_department and head is not null then head else s.approver_id end);
    n := n + 1;
  end loop;
  if n > 0 then perform approval_notify(p_type, p_id); end if;
  return n;
end $$;

-- prévient les personnes de l'étape en cours
create or replace function approval_notify(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a approvals;
begin
  select * into a from approvals where object_type = p_type and object_id = p_id and status = 'en_attente' order by position limit 1;
  if a.id is null then return; end if;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select a.clinic_id, p.id, 'info', 'À valider : ' || coalesce(a.object_label, a.object_type), a.label, '/validations'
  from profiles p where p.clinic_id = a.clinic_id and p.active and p.id is distinct from auth.uid()
    and (p.id = a.approver_id or (a.approver_id is null and a.approver_role is not null and (p.role = a.approver_role or a.approver_role = any(p.extra_roles))))
  limit 20;
end $$;

-- applique la décision finale à l'objet validé (complété par les lots suivants)
create or replace function approval_finalize(p_type text, p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_type = 'demande_interne' then
    update requisitions set status = case when p_ok then 'validee' else 'rejetee' end, decided_at = now(), decision_note = p_note where id = p_id;
  elsif p_type = 'demande_achat' then
    update purchase_requests set status = case when p_ok then 'approuvee' else 'rejetee' end, decided_by = auth.uid(), decided_at = now(), decision_note = p_note
    where id = p_id and status = 'soumise';
  elsif p_type = 'bon_commande' then
    update purchase_orders set status = case when p_ok then 'approuve' else 'brouillon' end,
      approved_by = case when p_ok then auth.uid() end, approved_at = case when p_ok then now() end
    where id = p_id and status = 'a_approuver';
  end if;
end $$;

create or replace function approval_decide(p_approval uuid, p_ok boolean, p_comment text) returns text
language plpgsql security definer set search_path = public as $$
declare a approvals; first_pending integer;
begin
  select * into a from approvals where id = p_approval and clinic_id = current_clinic_id() for update;
  if a.id is null then raise exception 'Validation introuvable'; end if;
  if a.status <> 'en_attente' then raise exception 'Cette étape est déjà traitée'; end if;
  select min(position) into first_pending from approvals where object_type = a.object_type and object_id = a.object_id and status = 'en_attente';
  if a.position <> first_pending then raise exception 'Une étape précédente du circuit n''est pas encore validée'; end if;
  if not approval_can_decide(a) then raise exception 'Cette étape ne vous revient pas'; end if;
  if not p_ok and coalesce(trim(p_comment), '') = '' then raise exception 'Indiquez le motif du refus'; end if;
  update approvals set status = case when p_ok then 'approuve' else 'rejete' end, decided_by = auth.uid(), decided_at = now(), comment = nullif(trim(p_comment), '')
  where id = a.id;
  if not p_ok then
    update approvals set status = 'annule' where object_type = a.object_type and object_id = a.object_id and status = 'en_attente';
    perform approval_finalize(a.object_type, a.object_id, false, p_comment);
    return 'rejete';
  end if;
  if exists (select 1 from approvals where object_type = a.object_type and object_id = a.object_id and status = 'en_attente') then
    perform approval_notify(a.object_type, a.object_id);
    return 'etape_suivante';
  end if;
  perform approval_finalize(a.object_type, a.object_id, true, p_comment);
  return 'approuve';
end $$;

-- un circuit est-il actif pour ce type d'objet ?
create or replace function approval_circuit_active(p_type text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from approval_circuits ci join approval_steps s on s.circuit_id = ci.id
                 where ci.clinic_id = current_clinic_id() and ci.object_type = p_type and ci.active)
$$;

-- ================================================================ magasins et articles
create table if not exists stores (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null,
  kind text not null default 'central' check (kind in ('central', 'annexe')),
  location text,
  keeper_id uuid references profiles(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, name)
);
create table if not exists articles (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  name text not null,
  category text not null default 'consommable_medical' check (category in
    ('consommable_medical', 'fourniture_bureau', 'entretien', 'linge', 'alimentaire', 'petit_materiel', 'informatique', 'autre')),
  unit text not null default 'unité',
  min_qty numeric not null default 0 check (min_qty >= 0),
  reorder_qty numeric not null default 0 check (reorder_qty >= 0),
  unit_cost bigint not null default 0 check (unit_cost >= 0),       -- coût moyen pondéré (FCFA)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, code)
);
create table if not exists store_stock (
  clinic_id uuid not null references clinics(id) on delete cascade,
  store_id uuid not null references stores(id) on delete cascade,
  article_id uuid not null references articles(id) on delete cascade,
  quantity numeric not null default 0 check (quantity >= 0),
  location text,
  primary key (store_id, article_id)
);
create table if not exists store_moves (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  store_id uuid not null references stores(id) on delete cascade,
  article_id uuid not null references articles(id) on delete cascade,
  kind text not null check (kind in ('entree', 'sortie', 'transfert', 'ajustement', 'perte', 'retour')),
  quantity numeric not null,               -- positif = entrée, négatif = sortie
  unit_cost bigint not null default 0,
  department_id uuid references departments(id) on delete set null,   -- service consommateur
  requisition_id uuid,
  receipt_id uuid references goods_receipts(id) on delete set null,
  reason text,
  user_id uuid references profiles(id) on delete set null default auth.uid(),
  at timestamptz not null default now()
);
create index if not exists store_moves_article on store_moves(article_id, at desc);
create index if not exists store_moves_dept on store_moves(clinic_id, department_id, at) where kind = 'sortie';

-- ================================================================ demandes internes des services
create table if not exists requisitions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  number text,
  department_id uuid not null references departments(id) on delete restrict,
  store_id uuid not null references stores(id) on delete restrict,
  requested_by uuid references profiles(id) on delete set null,
  needed_by date,
  urgent boolean not null default false,
  note text,
  status text not null default 'en_validation' check (status in ('en_validation', 'validee', 'livree', 'receptionnee', 'rejetee', 'annulee')),
  amount bigint not null default 0,
  decided_at timestamptz,
  decision_note text,
  delivered_by uuid references profiles(id) on delete set null,
  delivered_at timestamptz,
  received_by uuid references profiles(id) on delete set null,
  received_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists requisition_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  requisition_id uuid not null references requisitions(id) on delete cascade,
  article_id uuid not null references articles(id) on delete restrict,
  qty_requested numeric not null check (qty_requested > 0),
  qty_delivered numeric not null default 0 check (qty_delivered >= 0)
);
create index if not exists requisition_items_req on requisition_items(requisition_id);
create index if not exists requisitions_dept on requisitions(clinic_id, department_id, created_at desc);

create or replace function requisitions_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.number is null then new.number := 'DI' || to_char(now(), 'YY') || '-' || lpad(next_counter(new.clinic_id, 'demande_interne')::text, 5, '0'); end if;
  return new;
end $$;
drop trigger if exists requisitions_before on requisitions;
create trigger requisitions_before before insert on requisitions for each row execute function requisitions_before();

-- liens avec les achats : un article du magasin peut être demandé, commandé et réceptionné
alter table purchase_request_items add column if not exists article_id uuid references articles(id) on delete set null;
alter table purchase_order_items add column if not exists article_id uuid references articles(id) on delete set null;
alter table purchase_orders add column if not exists store_id uuid references stores(id) on delete set null;

-- RLS
alter table stores enable row level security;
alter table articles enable row level security;
alter table store_stock enable row level security;
alter table store_moves enable row level security;
alter table requisitions enable row level security;
alter table requisition_items enable row level security;
drop policy if exists stores_read on stores;
create policy stores_read on stores for select using (clinic_id = current_clinic_id());
drop policy if exists stores_write on stores;
create policy stores_write on stores for all using (clinic_id = current_clinic_id() and has_role('admin', 'achats')) with check (clinic_id = current_clinic_id() and has_role('admin', 'achats'));
drop policy if exists articles_read on articles;
create policy articles_read on articles for select using (clinic_id = current_clinic_id());
drop policy if exists articles_write on articles;
create policy articles_write on articles for all using (clinic_id = current_clinic_id() and has_role('admin', 'achats')) with check (clinic_id = current_clinic_id() and has_role('admin', 'achats'));
drop policy if exists store_stock_read on store_stock;
create policy store_stock_read on store_stock for select using (clinic_id = current_clinic_id());
drop policy if exists store_moves_read on store_moves;
create policy store_moves_read on store_moves for select using (clinic_id = current_clinic_id() and has_role('admin', 'achats', 'direction', 'comptable'));
drop policy if exists requisitions_read on requisitions;
create policy requisitions_read on requisitions for select using (clinic_id = current_clinic_id() and (
  has_role('admin', 'achats', 'direction', 'comptable') or requested_by = auth.uid()
  or department_id = (select department_id from profiles where id = auth.uid())
  or exists (select 1 from approvals a where a.object_type = 'demande_interne' and a.object_id = requisitions.id and approval_can_decide(a))
  or exists (select 1 from departments d where d.id = requisitions.department_id and d.head_id = auth.uid())));
drop policy if exists requisition_items_read on requisition_items;
create policy requisition_items_read on requisition_items for select using (exists (select 1 from requisitions r where r.id = requisition_id));

grant select, insert, update, delete on approval_circuits, approval_steps, stores, articles to authenticated;
grant select on approvals, store_stock, store_moves, requisitions, requisition_items to authenticated;
grant all on approval_circuits, approval_steps, approvals, stores, articles, store_stock, store_moves, requisitions, requisition_items to service_role;

-- magasin central de l'établissement (créé au besoin)
create or replace function central_store(p_clinic uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare s uuid;
begin
  select id into s from stores where clinic_id = p_clinic and kind = 'central' and active order by created_at limit 1;
  if s is null then
    insert into stores(clinic_id, name, kind) values (p_clinic, 'Magasin central', 'central')
    on conflict (clinic_id, name) do update set active = true returning id into s;
  end if;
  return s;
end $$;

-- entrée en stock avec mise à jour du coût moyen pondéré
create or replace function store_add(p_store uuid, p_article uuid, p_qty numeric, p_unit_cost bigint, p_kind text, p_reason text, p_receipt uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid; total numeric; cost bigint;
begin
  if p_qty <= 0 then raise exception 'Quantité invalide'; end if;
  select clinic_id into c from stores where id = p_store;
  select coalesce(sum(quantity), 0) into total from store_stock where article_id = p_article;
  select unit_cost into cost from articles where id = p_article for update;
  if p_unit_cost is not null and p_unit_cost > 0 then
    update articles set unit_cost = round((total * coalesce(cost, 0) + p_qty * p_unit_cost) / (total + p_qty)) where id = p_article;
  end if;
  insert into store_stock(clinic_id, store_id, article_id, quantity) values (c, p_store, p_article, p_qty)
  on conflict (store_id, article_id) do update set quantity = store_stock.quantity + excluded.quantity;
  insert into store_moves(clinic_id, store_id, article_id, kind, quantity, unit_cost, reason, receipt_id)
  values (c, p_store, p_article, p_kind, p_qty, coalesce(nullif(p_unit_cost, 0), cost, 0), p_reason, p_receipt);
end $$;

-- sortie de stock (contrôle du disponible), imputée à un service
create or replace function store_remove(p_store uuid, p_article uuid, p_qty numeric, p_kind text, p_department uuid, p_requisition uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid; avail numeric; nm text; cost bigint;
begin
  if p_qty <= 0 then raise exception 'Quantité invalide'; end if;
  select clinic_id into c from stores where id = p_store;
  select quantity into avail from store_stock where store_id = p_store and article_id = p_article for update;
  select name, unit_cost into nm, cost from articles where id = p_article;
  if coalesce(avail, 0) < p_qty then raise exception '« % » : % en stock, % demandés', nm, coalesce(avail, 0), p_qty; end if;
  update store_stock set quantity = quantity - p_qty where store_id = p_store and article_id = p_article;
  insert into store_moves(clinic_id, store_id, article_id, kind, quantity, unit_cost, department_id, requisition_id, reason)
  values (c, p_store, p_article, p_kind, -p_qty, coalesce(cost, 0), p_department, p_requisition, p_reason);
end $$;

-- mouvements manuels du magasinier : entrée (don, dotation), perte, ajustement d'inventaire, transfert
create or replace function store_operation(p_kind text, p_store uuid, p_article uuid, p_qty numeric, p_unit_cost bigint, p_reason text, p_to_store uuid)
returns void language plpgsql security definer set search_path = public as $$
declare cur numeric;
begin
  if not has_role('admin', 'achats') then raise exception 'Réservé au magasin et aux achats'; end if;
  if not exists (select 1 from stores where id = p_store and clinic_id = current_clinic_id()) then raise exception 'Magasin introuvable'; end if;
  if not exists (select 1 from articles where id = p_article and clinic_id = current_clinic_id()) then raise exception 'Article introuvable'; end if;
  if p_kind in ('perte', 'ajustement') and coalesce(trim(p_reason), '') = '' then raise exception 'Indiquez le motif'; end if;
  if p_kind = 'entree' then perform store_add(p_store, p_article, p_qty, p_unit_cost, 'entree', p_reason, null);
  elsif p_kind = 'perte' then perform store_remove(p_store, p_article, p_qty, 'perte', null, null, p_reason);
  elsif p_kind = 'ajustement' then
    -- p_qty = quantité comptée
    if p_qty < 0 then raise exception 'Quantité invalide'; end if;
    select coalesce((select quantity from store_stock where store_id = p_store and article_id = p_article), 0) into cur;
    if p_qty > cur then perform store_add(p_store, p_article, p_qty - cur, null, 'ajustement', 'Inventaire : ' || p_reason, null);
    elsif p_qty < cur then perform store_remove(p_store, p_article, cur - p_qty, 'ajustement', null, null, 'Inventaire : ' || p_reason);
    end if;
  elsif p_kind = 'transfert' then
    if not exists (select 1 from stores where id = p_to_store and clinic_id = current_clinic_id()) or p_to_store = p_store then raise exception 'Magasin de destination invalide'; end if;
    perform store_remove(p_store, p_article, p_qty, 'transfert', null, null, coalesce(p_reason, 'Transfert'));
    perform store_add(p_to_store, p_article, p_qty, null, 'transfert', coalesce(p_reason, 'Transfert'), null);
  else raise exception 'Opération inconnue';
  end if;
end $$;

-- un service demande des articles au magasin : p_items = [{article, quantity}]
create or replace function submit_requisition(p_department uuid, p_store uuid, p_needed date, p_urgent boolean, p_note text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r uuid; it jsonb; amt bigint; n integer; lbl text; dn text;
begin
  if c is null then raise exception 'Non connecté'; end if;
  if p_department is null or not exists (select 1 from departments where id = p_department and clinic_id = c) then raise exception 'Choisissez le service demandeur'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Ajoutez au moins un article'; end if;
  insert into requisitions(clinic_id, department_id, store_id, requested_by, needed_by, urgent, note)
  values (c, p_department, coalesce(p_store, central_store(c)), auth.uid(), p_needed, coalesce(p_urgent, false), nullif(trim(p_note), '')) returning id into r;
  for it in select value from jsonb_array_elements(p_items) loop
    if not exists (select 1 from articles where id = (it->>'article')::uuid and clinic_id = c and active) then raise exception 'Article inconnu'; end if;
    if coalesce((it->>'quantity')::numeric, 0) <= 0 then raise exception 'Quantité invalide'; end if;
    insert into requisition_items(clinic_id, requisition_id, article_id, qty_requested) values (c, r, (it->>'article')::uuid, (it->>'quantity')::numeric);
  end loop;
  select coalesce(sum(i.qty_requested * a.unit_cost), 0) into amt from requisition_items i join articles a on a.id = i.article_id where i.requisition_id = r;
  select number into lbl from requisitions where id = r;
  select name into dn from departments where id = p_department;
  update requisitions set amount = amt where id = r;
  n := approval_start('demande_interne', r, amt, p_department, 'Demande interne ' || lbl || ' · ' || dn, '/logistique/demandes/' || r);
  if n = 0 then update requisitions set status = 'validee', decided_at = now() where id = r; end if;
  return r;
end $$;

-- le magasin livre : p_lines = [{item, quantity}] ; sortie de stock imputée au service
create or replace function deliver_requisition(p_req uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare q requisitions; ln jsonb; it requisition_items; qty numeric; n integer := 0;
begin
  if not has_role('admin', 'achats') then raise exception 'Livraison réservée au magasin'; end if;
  select * into q from requisitions where id = p_req and clinic_id = current_clinic_id() for update;
  if q.id is null then raise exception 'Demande introuvable'; end if;
  if q.status <> 'validee' then raise exception 'Seule une demande validée peut être livrée'; end if;
  for ln in select value from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    qty := coalesce((ln->>'quantity')::numeric, 0);
    continue when qty <= 0;
    select * into it from requisition_items where id = (ln->>'item')::uuid and requisition_id = q.id for update;
    if it.id is null then raise exception 'Ligne inconnue'; end if;
    if qty > it.qty_requested then raise exception 'Livraison supérieure à la quantité demandée'; end if;
    perform store_remove(q.store_id, it.article_id, qty, 'sortie', q.department_id, q.id, 'Demande ' || q.number);
    update requisition_items set qty_delivered = qty where id = it.id;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Aucune quantité livrée'; end if;
  update requisitions set status = 'livree', delivered_by = auth.uid(), delivered_at = now() where id = q.id;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select q.clinic_id, q.requested_by, 'info', 'Demande ' || q.number || ' livrée', 'Le magasin a préparé votre demande : confirmez la réception.', '/logistique/demandes/' || q.id
  where q.requested_by is not null;
end $$;

-- le service confirme la réception
create or replace function receive_requisition(p_req uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q requisitions;
begin
  select * into q from requisitions where id = p_req and clinic_id = current_clinic_id() for update;
  if q.id is null then raise exception 'Demande introuvable'; end if;
  if q.status <> 'livree' then raise exception 'La demande n''est pas encore livrée'; end if;
  if not (has_role('admin', 'achats') or q.requested_by = auth.uid() or q.department_id = (select department_id from profiles where id = auth.uid())) then
    raise exception 'Seul le service demandeur confirme la réception'; end if;
  update requisitions set status = 'receptionnee', received_by = auth.uid(), received_at = now() where id = q.id;
end $$;

create or replace function cancel_requisition(p_req uuid) returns void
language plpgsql security definer set search_path = public as $$
declare q requisitions;
begin
  select * into q from requisitions where id = p_req and clinic_id = current_clinic_id() for update;
  if q.id is null then raise exception 'Demande introuvable'; end if;
  if q.status not in ('en_validation', 'validee') then raise exception 'Demande déjà livrée ou close'; end if;
  if not (has_role('admin', 'achats') or q.requested_by = auth.uid()) then raise exception 'Seul le demandeur peut annuler'; end if;
  update requisitions set status = 'annulee' where id = q.id;
  update approvals set status = 'annule' where object_type = 'demande_interne' and object_id = q.id and status = 'en_attente';
end $$;

-- articles sous le seuil : quantité à commander (pour revenir au seuil + quantité de réapprovisionnement)
create or replace function reorder_suggestions() returns table(article_id uuid, code text, name text, unit text, stock numeric, min_qty numeric, suggested numeric, unit_cost bigint, on_order numeric)
language sql stable security definer set search_path = public as $$
  select a.id, a.code, a.name, a.unit, coalesce(s.q, 0), a.min_qty,
         greatest(a.reorder_qty, a.min_qty - coalesce(s.q, 0) + a.reorder_qty) - coalesce(o.q, 0), a.unit_cost, coalesce(o.q, 0)
  from articles a
  left join (select article_id, sum(quantity) q from store_stock group by 1) s on s.article_id = a.id
  left join (select i.article_id, sum(i.quantity - i.received_qty) q from purchase_order_items i join purchase_orders po on po.id = i.order_id
             where po.status in ('brouillon', 'a_approuver', 'approuve', 'envoye', 'partiel') and i.article_id is not null group by 1) o on o.article_id = a.id
  where a.clinic_id = current_clinic_id() and a.active and a.min_qty > 0 and coalesce(s.q, 0) <= a.min_qty
    and greatest(a.reorder_qty, a.min_qty - coalesce(s.q, 0) + a.reorder_qty) - coalesce(o.q, 0) > 0
  order by coalesce(s.q, 0) / nullif(a.min_qty, 0), a.name
$$;

-- consommation valorisée par service (comptabilité analytique)
create or replace function consumption_by_department(p_from date, p_to date)
returns table(department_id uuid, department text, cost_center text, lines bigint, value bigint)
language sql stable security definer set search_path = public as $$
  select d.id, coalesce(d.name, 'Non imputé'), d.cost_center, count(*), coalesce(sum(-m.quantity * m.unit_cost), 0)::bigint
  from store_moves m left join departments d on d.id = m.department_id
  where m.clinic_id = current_clinic_id() and m.kind = 'sortie' and m.at >= p_from and m.at < p_to + 1
    and has_role('admin', 'achats', 'direction', 'comptable')
  group by d.id, d.name, d.cost_center order by 5 desc
$$;

-- ================================================================ achats : articles du magasin et circuits
create or replace function submit_purchase_request(p_department uuid, p_justification text, p_needed date, p_urgent boolean, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r uuid; it jsonb; amt bigint; lbl text;
begin
  if c is null then raise exception 'Non connecté'; end if;
  if coalesce(trim(p_justification), '') = '' then raise exception 'Justifiez la demande'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Ajoutez au moins un article'; end if;
  insert into purchase_requests(clinic_id, department_id, requested_by, needed_by, justification, urgent)
    values (c, p_department, auth.uid(), p_needed, p_justification, coalesce(p_urgent, false)) returning id into r;
  for it in select value from jsonb_array_elements(p_items) loop
    insert into purchase_request_items(clinic_id, request_id, kind, label, quantity, estimated_price, drug_id, spare_part_id, article_id)
    values (c, r, coalesce(it->>'kind', 'consommable'), it->>'label', (it->>'quantity')::integer, coalesce((it->>'estimated_price')::bigint, 0),
            nullif(it->>'drug_id', '')::uuid, nullif(it->>'spare_part_id', '')::uuid, nullif(it->>'article_id', '')::uuid);
  end loop;
  select coalesce(sum(quantity::bigint * estimated_price), 0) into amt from purchase_request_items where request_id = r;
  select number into lbl from purchase_requests where id = r;
  perform approval_start('demande_achat', r, amt, p_department, 'Demande d''achat ' || lbl, '/achats/demandes/' || r);
  return r;
end $$;

create or replace function decide_purchase_request(p_request uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction','achats') then raise exception 'Réservé à la direction et aux achats'; end if;
  if exists (select 1 from approvals where object_type = 'demande_achat' and object_id = p_request and status = 'en_attente') then
    raise exception 'Cette demande suit le circuit de validation : décidez depuis « À valider »'; end if;
  update purchase_requests set status = case when p_approve then 'approuvee' else 'rejetee' end,
    decided_by = auth.uid(), decided_at = now(), decision_note = p_note
  where id = p_request and clinic_id = current_clinic_id() and status = 'soumise';
  if not found then raise exception 'Demande introuvable ou déjà traitée'; end if;
end $$;

create or replace function order_from_request(p_request uuid, p_supplier uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); q purchase_requests; o uuid;
begin
  if not has_role('admin','achats') then raise exception 'Réservé au service des achats'; end if;
  select * into q from purchase_requests where id = p_request and clinic_id = c for update;
  if q.status <> 'approuvee' then raise exception 'La demande doit être approuvée'; end if;
  insert into purchase_orders(clinic_id, supplier_id, request_id, department_id, created_by, notes, store_id)
    values (c, p_supplier, q.id, q.department_id, auth.uid(), 'Demande ' || q.number,
            case when exists (select 1 from purchase_request_items where request_id = q.id and article_id is not null) then central_store(c) end) returning id into o;
  insert into purchase_order_items(clinic_id, order_id, kind, drug_id, spare_part_id, article_id, label, quantity, unit_price)
    select c, o, kind, drug_id, spare_part_id, article_id, label, quantity, estimated_price from purchase_request_items where request_id = q.id;
  update purchase_requests set status = 'commandee' where id = q.id;
  return o;
end $$;

-- soumission d'un bon de commande : circuit de validation s'il existe, sinon seuil historique
create or replace function submit_purchase_order(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o purchase_orders; th bigint; n integer;
begin
  if not has_role('admin','achats') then raise exception 'Réservé au service des achats'; end if;
  select * into o from purchase_orders where id = p_order and clinic_id = current_clinic_id() for update;
  if o.status <> 'brouillon' then raise exception 'Commande déjà soumise'; end if;
  if o.total <= 0 or exists (select 1 from purchase_order_items where order_id = o.id and unit_price = 0) then
    raise exception 'Indiquez un prix pour chaque ligne'; end if;
  if approval_circuit_active('bon_commande') then
    update purchase_orders set status = 'a_approuver' where id = o.id;
    n := approval_start('bon_commande', o.id, o.total, o.department_id, 'Bon de commande ' || o.number, '/achats/commandes/' || o.id);
    if n = 0 then
      update purchase_orders set status = 'approuve', approved_by = auth.uid(), approved_at = now() where id = o.id; return 'approuve';
    end if;
    return 'a_approuver';
  end if;
  insert into purchase_settings(clinic_id) values (o.clinic_id) on conflict do nothing;
  select approval_threshold into th from purchase_settings where clinic_id = o.clinic_id;
  if o.total > th then
    update purchase_orders set status = 'a_approuver' where id = o.id; return 'a_approuver';
  end if;
  update purchase_orders set status = 'approuve', approved_by = auth.uid(), approved_at = now() where id = o.id;
  return 'approuve';
end $$;

create or replace function approve_purchase_order(p_order uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin','direction') then raise exception 'Visa réservé à la direction'; end if;
  if exists (select 1 from approvals where object_type = 'bon_commande' and object_id = p_order and status = 'en_attente') then
    raise exception 'Ce bon de commande suit le circuit de validation : décidez depuis « À valider »'; end if;
  update purchase_orders set status = case when p_approve then 'approuve' else 'brouillon' end,
    approved_by = case when p_approve then auth.uid() end, approved_at = case when p_approve then now() end
  where id = p_order and clinic_id = current_clinic_id() and status = 'a_approuver';
  if not found then raise exception 'Commande introuvable ou pas en attente de visa'; end if;
end $$;

-- réception : les articles du magasin entrent au magasin (coût moyen pondéré)
create or replace function receive_purchase_order(p_order uuid, p_delivery_note text, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); o purchase_orders; rc uuid; ln jsonb; it purchase_order_items; q integer; v_lot uuid; sup text; n integer := 0;
begin
  if not has_role('admin','achats','pharmacie','technique') then raise exception 'Réception réservée aux achats, à la pharmacie et au service technique'; end if;
  select * into o from purchase_orders where id = p_order and clinic_id = c for update;
  if o.id is null then raise exception 'Commande introuvable'; end if;
  if o.status not in ('envoye','partiel') then raise exception 'Seule une commande envoyée peut être réceptionnée'; end if;
  select name into sup from suppliers where id = o.supplier_id;
  insert into goods_receipts(clinic_id, order_id, delivery_note, received_by) values (c, o.id, p_delivery_note, auth.uid()) returning id into rc;
  for ln in select value from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    q := coalesce((ln->>'quantity')::integer, 0);
    continue when q <= 0;
    select * into it from purchase_order_items where id = (ln->>'item')::uuid and order_id = o.id for update;
    if it.id is null then raise exception 'Ligne de commande inconnue'; end if;
    if it.received_qty + q > it.quantity then raise exception '« % » : % reçus pour % commandés', it.label, it.received_qty + q, it.quantity; end if;
    if it.kind = 'medicament' and it.drug_id is not null then
      if coalesce(ln->>'lot_number', '') = '' or (ln->>'expiry') is null then raise exception '« % » : numéro de lot et péremption obligatoires', it.label; end if;
      if (ln->>'expiry')::date <= current_date then raise exception '« % » : lot déjà périmé', it.label; end if;
      insert into stock_lots(clinic_id, drug_id, lot_number, expiry, quantity, unit_cost, supplier)
        values (c, it.drug_id, ln->>'lot_number', (ln->>'expiry')::date, q, it.unit_price, sup)
      on conflict (drug_id, lot_number) do update set quantity = stock_lots.quantity + excluded.quantity
      returning id into v_lot;
      insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, user_id)
        values (c, it.drug_id, v_lot, 'entree', q, 'Réception ' || o.number || ' — ' || sup, auth.uid());
    elsif it.kind = 'piece' and it.spare_part_id is not null then
      update spare_parts set quantity = quantity + q, unit_cost = it.unit_price where id = it.spare_part_id;
    elsif it.article_id is not null then
      perform store_add(coalesce(o.store_id, central_store(c)), it.article_id, q, it.unit_price, 'entree', 'Réception ' || o.number || ' — ' || sup, rc);
    end if;
    insert into goods_receipt_items(clinic_id, receipt_id, order_item_id, quantity, lot_number, expiry)
      values (c, rc, it.id, q, nullif(ln->>'lot_number', ''), nullif(ln->>'expiry', '')::date);
    update purchase_order_items set received_qty = received_qty + q where id = it.id;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Aucune quantité reçue'; end if;
  update purchase_orders set status = case when exists (select 1 from purchase_order_items where order_id = o.id and received_qty < quantity) then 'partiel' else 'recu' end
  where id = o.id;
  return rc;
end $$;

-- réapprovisionnement : une demande d'achat pour les articles sous le seuil choisis
create or replace function reorder_request(p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); arr jsonb := '[]'; it jsonb; a articles;
begin
  if not has_role('admin', 'achats') then raise exception 'Réservé au magasin et aux achats'; end if;
  for it in select value from jsonb_array_elements(coalesce(p_items, '[]')) loop
    select * into a from articles where id = (it->>'article')::uuid and clinic_id = c;
    continue when a.id is null or coalesce((it->>'quantity')::numeric, 0) <= 0;
    arr := arr || jsonb_build_array(jsonb_build_object('kind', 'consommable', 'label', a.name || ' (' || a.code || ')', 'quantity', ceil((it->>'quantity')::numeric)::integer,
                                                       'estimated_price', a.unit_cost, 'article_id', a.id));
  end loop;
  if jsonb_array_length(arr) = 0 then raise exception 'Sélectionnez au moins un article'; end if;
  return submit_purchase_request((select department_id from profiles where id = auth.uid()), 'Réapprovisionnement du magasin central (articles sous le seuil)', null, false, arr);
end $$;

do $$ declare f text; begin
  foreach f in array array['approval_start(text, uuid, bigint, uuid, text, text)', 'approval_notify(text, uuid)', 'approval_finalize(text, uuid, boolean, text)',
                           'store_add(uuid, uuid, numeric, bigint, text, text, uuid)', 'store_remove(uuid, uuid, numeric, text, uuid, uuid, text)', 'central_store(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['approval_decide(uuid, boolean, text)', 'approval_can_decide(approvals)', 'approval_circuit_active(text)', 'store_operation(text, uuid, uuid, numeric, bigint, text, uuid)',
                           'submit_requisition(uuid, uuid, date, boolean, text, jsonb)', 'deliver_requisition(uuid, jsonb)', 'receive_requisition(uuid)', 'cancel_requisition(uuid)',
                           'reorder_suggestions()', 'consumption_by_department(date, date)', 'reorder_request(jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- profil type « Magasinier » (rôle achats : magasin et achats)
insert into staff_templates(code, label, category, role, extra_roles, description, sort)
values ('magasinier', 'Magasinier', 'technique', 'achats', '{}',
        'Magasin central : réceptions, préparation et livraison des demandes des services, inventaires, réapprovisionnement.', 62)
on conflict (code) do update set label = excluded.label, description = excluded.description;

-- ================================================================ établissements de démonstration
do $$
declare cl record; s uuid; a record; ci uuid;
begin
  for cl in select id from clinics where is_demo loop
    s := central_store(cl.id);
    insert into stores(clinic_id, name, kind, location) values (cl.id, 'Magasin du bloc opératoire', 'annexe', 'Bloc opératoire, niveau 1') on conflict do nothing;
    for a in select * from (values
      ('CM-001', 'Gants d''examen non stériles (boîte de 100)', 'consommable_medical', 'boîte', 40, 60, 3500),
      ('CM-002', 'Gants chirurgicaux stériles taille 7,5 (paire)', 'consommable_medical', 'paire', 200, 400, 450),
      ('CM-003', 'Compresses stériles 10x10 (paquet de 10)', 'consommable_medical', 'paquet', 150, 300, 600),
      ('CM-004', 'Seringues 5 ml', 'consommable_medical', 'unité', 500, 1000, 60),
      ('CM-005', 'Cathéters périphériques 20G', 'consommable_medical', 'unité', 200, 400, 350),
      ('CM-006', 'Masques chirurgicaux (boîte de 50)', 'consommable_medical', 'boîte', 30, 60, 2500),
      ('CM-007', 'Sparadrap 5 cm x 5 m', 'consommable_medical', 'rouleau', 60, 120, 900),
      ('CM-008', 'Solution hydroalcoolique 500 ml', 'consommable_medical', 'flacon', 80, 150, 2200),
      ('FB-001', 'Papier A4 (rame de 500)', 'fourniture_bureau', 'rame', 50, 100, 3200),
      ('FB-002', 'Stylos bille bleus (boîte de 50)', 'fourniture_bureau', 'boîte', 5, 10, 4500),
      ('FB-003', 'Registres de consultation', 'fourniture_bureau', 'unité', 20, 40, 2500),
      ('EN-001', 'Eau de Javel 1 L', 'entretien', 'litre', 100, 200, 600),
      ('EN-002', 'Détergent désinfectant surfaces 5 L', 'entretien', 'bidon', 20, 40, 8500),
      ('EN-003', 'Sacs poubelle DASRI jaunes 50 L', 'entretien', 'rouleau', 40, 80, 3000),
      ('LI-001', 'Draps de lit', 'linge', 'unité', 100, 150, 6000),
      ('LI-002', 'Blouses de soins', 'linge', 'unité', 50, 80, 7500),
      ('PM-001', 'Thermomètres électroniques', 'petit_materiel', 'unité', 10, 20, 4000),
      ('PM-002', 'Tensiomètres manuels', 'petit_materiel', 'unité', 5, 10, 18000),
      ('IN-001', 'Cartouches d''encre imprimante', 'informatique', 'unité', 10, 20, 15000)) v(code, name, cat, unit, mn, rq, cost) loop
      insert into articles(clinic_id, code, name, category, unit, min_qty, reorder_qty, unit_cost) values (cl.id, a.code, a.name, a.cat, a.unit, a.mn, a.rq, a.cost)
      on conflict (clinic_id, code) do nothing;
    end loop;
    -- stock initial (quelques articles volontairement sous le seuil)
    insert into store_stock(clinic_id, store_id, article_id, quantity)
    select cl.id, s, ar.id, case ar.code when 'CM-001' then 25 when 'FB-001' then 30 when 'EN-002' then 12 when 'PM-002' then 3 else ar.min_qty * 3 end
    from articles ar where ar.clinic_id = cl.id on conflict do nothing;
    insert into store_moves(clinic_id, store_id, article_id, kind, quantity, unit_cost, reason, user_id)
    select cl.id, s, st.article_id, 'entree', st.quantity, ar.unit_cost, 'Stock initial', null
    from store_stock st join articles ar on ar.id = st.article_id
    where st.store_id = s and not exists (select 1 from store_moves m where m.store_id = s and m.article_id = st.article_id);
    -- circuit type : chef du service demandeur, puis direction au-delà de 250 000 FCFA
    insert into approval_circuits(clinic_id, object_type) values (cl.id, 'demande_interne') on conflict do nothing returning id into ci;
    if ci is not null then
      insert into approval_steps(clinic_id, circuit_id, position, label, head_of_department, approver_role, min_amount)
      values (cl.id, ci, 1, 'Visa du chef de service', true, null, 0), (cl.id, ci, 2, 'Visa de la direction', false, 'direction', 250000);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
