-- Lot 150 : dispensation journalière par service (plan de cueillette, piluliers), retours de médicaments non administrés.
-- Rejouable. La sortie des lots se fait déjà au plus près de la péremption (dispense_item, ordre par date de péremption).

-- journal des journées délivrées : une journée par unité de soins, délivrée une seule fois
create table if not exists daily_dispensations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  ward_id uuid not null references wards(id) on delete cascade,
  day date not null,
  lines jsonb not null default '[]',
  dispensed_by uuid references profiles(id) on delete set null default auth.uid(),
  dispensed_at timestamptz not null default now(),
  unique (clinic_id, ward_id, day)
);
alter table daily_dispensations enable row level security;
drop policy if exists daily_dispensations_select on daily_dispensations;
create policy daily_dispensations_select on daily_dispensations for select
  using (clinic_id = (select current_clinic_id()) and has_role('admin','pharmacie','infirmier','medecin'));
grant select on daily_dispensations to authenticated;
revoke all on daily_dispensations from anon;
grant all on daily_dispensations to service_role;

-- délivrer une journée : toutes les lignes ou aucune (une erreur annule la journée entière)
create or replace function dispense_day(p_ward uuid, p_day date, p_lines jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare l jsonb; n integer := 0; q integer;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if not exists (select 1 from wards where id = p_ward and clinic_id = (select current_clinic_id())) then raise exception 'Unité introuvable'; end if;
  if exists (select 1 from daily_dispensations where clinic_id = (select current_clinic_id()) and ward_id = p_ward and day = p_day) then
    raise exception 'Cette journée a déjà été délivrée pour cette unité';
  end if;
  for l in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    q := (l->>'qty')::integer;
    if q is null or q <= 0 then continue; end if;
    -- la ligne doit appartenir à un patient hospitalisé dans l'unité
    if not exists (select 1 from prescription_items i join prescriptions r on r.id = i.prescription_id join admissions a on a.id = r.admission_id
                   where i.id = (l->>'item')::uuid and a.ward_id = p_ward and a.status = 'en_cours') then
      raise exception 'Ligne hors de l''unité ou patient sorti';
    end if;
    perform dispense_item((l->>'item')::uuid, q);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Rien à délivrer'; end if;
  insert into daily_dispensations (clinic_id, ward_id, day, lines) values ((select current_clinic_id()), p_ward, p_day, p_lines);
  return n;
end $$;
revoke all on function dispense_day(uuid, date, jsonb) from public, anon;
grant execute on function dispense_day(uuid, date, jsonb) to authenticated;

-- retour d'un médicament délivré mais non administré : remis dans le dernier lot sorti pour cette ligne, s'il n'est pas périmé
create or replace function return_item(p_item uuid, p_qty integer, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare it prescription_items; v_lot uuid; v_total integer; v_done integer;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select * into it from prescription_items where id = p_item and clinic_id = (select current_clinic_id()) for update;
  if it.id is null then raise exception 'Ligne introuvable'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Quantité à retourner invalide'; end if;
  if p_qty > it.dispensed then raise exception 'Retour supérieur à la quantité délivrée (%)', it.dispensed; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Motif du retour obligatoire'; end if;
  select m.lot_id into v_lot from stock_moves m join stock_lots s on s.id = m.lot_id
    where m.prescription_item_id = p_item and m.kind = 'dispensation' and s.expiry > current_date order by m.at desc limit 1;
  if v_lot is null then raise exception 'Lot d''origine introuvable ou périmé : retour à détruire, pas à remettre en stock'; end if;
  update stock_lots set quantity = quantity + p_qty where id = v_lot;
  insert into stock_moves (clinic_id, drug_id, lot_id, kind, quantity, reason, prescription_item_id, user_id)
    values (it.clinic_id, it.drug_id, v_lot, 'retour', p_qty, 'Retour du service : ' || trim(p_reason), it.id, auth.uid());
  update prescription_items set dispensed = dispensed - p_qty where id = p_item;
  select sum(quantity), sum(dispensed) into v_total, v_done from prescription_items where prescription_id = it.prescription_id;
  update prescriptions set status = case when v_done >= v_total then 'dispensee' when v_done > 0 then 'partielle' else 'a_dispenser' end
    where id = it.prescription_id and status <> 'annulee';
end $$;
revoke all on function return_item(uuid, integer, text) from public, anon;
grant execute on function return_item(uuid, integer, text) to authenticated;
