-- Lot 179 : logistique — dotations des services : armoire de chaque service (articles, dotation cible, seuil de
-- réapprovisionnement, quantité constatée à l'inventaire), demande au magasin générée pour revenir à la dotation, armoire
-- réapprovisionnée à la réception de la demande. Rejouable.
create table if not exists ward_cabinet_items (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  department_id uuid not null references departments(id) on delete cascade,
  article_id uuid not null references articles(id) on delete cascade,
  par_level numeric not null check (par_level > 0),
  reorder_level numeric not null check (reorder_level >= 0),
  quantity numeric not null default 0 check (quantity >= 0),
  counted_at timestamptz, counted_by uuid references profiles(id) on delete set null,
  primary key (department_id, article_id),
  check (reorder_level < par_level)
);
alter table ward_cabinet_items enable row level security;
drop policy if exists ward_cabinet_select on ward_cabinet_items;
drop policy if exists ward_cabinet_write on ward_cabinet_items;
create policy ward_cabinet_select on ward_cabinet_items for select using (clinic_id = (select current_clinic_id()));
create policy ward_cabinet_write on ward_cabinet_items for all using (clinic_id = (select current_clinic_id()) and has_role('admin','achats','infirmier','medecin','direction'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','achats','infirmier','medecin','direction'));
grant select, insert, update, delete on ward_cabinet_items to authenticated;
grant all on ward_cabinet_items to service_role;

-- À la réception d'une demande, les quantités livrées entrent dans l'armoire du service (articles de sa dotation)
create or replace function requisitions_fill_cabinet() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'receptionnee' and old.status is distinct from 'receptionnee' then
    update ward_cabinet_items w set quantity = w.quantity + i.qty_delivered
      from requisition_items i where i.requisition_id = new.id and w.department_id = new.department_id and w.article_id = i.article_id and coalesce(i.qty_delivered, 0) > 0;
  end if;
  return null;
end $$;
drop trigger if exists requisitions_fill_cabinet on requisitions;
create trigger requisitions_fill_cabinet after update of status on requisitions for each row execute function requisitions_fill_cabinet();
