-- Un verrou commun à la délivrance, aux retours et à la facturation.
create or replace function dispense_item(p_item uuid, p_qty integer)
returns integer language plpgsql security definer set search_path = public as $$
declare it prescription_items; v_rx uuid; v_status text; v_left integer; v_take integer; l record; v_total integer; v_done integer;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select r.id, r.status into v_rx, v_status
  from prescription_items i join prescriptions r on r.id = i.prescription_id
  where i.id = p_item and i.clinic_id = current_clinic_id() and r.clinic_id = i.clinic_id for update of r;
  select * into it from prescription_items where id = p_item and prescription_id = v_rx for update;
  if it.id is null then raise exception 'Ligne introuvable'; end if;
  if v_status = 'annulee' then raise exception 'Ordonnance annulée'; end if;
  if p_qty is null or p_qty <= 0 then return 0; end if;
  if it.dispensed + p_qty > it.quantity then
    raise exception 'Quantité supérieure au reste à délivrer (%)', it.quantity - it.dispensed;
  end if;
  select coalesce(sum(quantity), 0) into v_left from stock_lots
    where clinic_id = it.clinic_id and drug_id = it.drug_id and quantity > 0 and expiry > current_date;
  if v_left < p_qty then raise exception 'Stock insuffisant : % disponible(s) hors lots périmés', v_left; end if;
  v_left := p_qty;
  for l in select id, quantity from stock_lots
           where clinic_id = it.clinic_id and drug_id = it.drug_id and quantity > 0 and expiry > current_date
           order by expiry, received_at, id for update
  loop
    exit when v_left = 0;
    v_take := least(v_left, l.quantity);
    update stock_lots set quantity = quantity - v_take where id = l.id;
    insert into stock_moves(clinic_id, drug_id, lot_id, kind, quantity, reason, prescription_item_id, user_id)
      values (it.clinic_id, it.drug_id, l.id, 'dispensation', -v_take, 'Ordonnance', it.id, auth.uid());
    v_left := v_left - v_take;
  end loop;
  if v_left <> 0 then raise exception 'Stock insuffisant après mise à jour des lots par un autre poste'; end if;
  update prescription_items set dispensed = dispensed + p_qty where id = p_item;
  select sum(quantity), sum(dispensed) into v_total, v_done from prescription_items where prescription_id = it.prescription_id;
  update prescriptions set status = case when v_done >= v_total then 'dispensee' when v_done > 0 then 'partielle' else 'a_dispenser' end
    where id = it.prescription_id;
  return p_qty;
end $$;

create or replace function return_item(p_item uuid, p_qty integer, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare it prescription_items; v_rx uuid; v_lot uuid; v_total integer; v_done integer;
begin
  if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  select r.id into v_rx
  from prescription_items i join prescriptions r on r.id = i.prescription_id
  where i.id = p_item and i.clinic_id = current_clinic_id() and r.clinic_id = i.clinic_id for update of r;
  select * into it from prescription_items where id = p_item and prescription_id = v_rx for update;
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

-- Une délivrance saisie au guichet est une opération unique.
create function public.dispense_prescription(p_rx uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  line record;
  line_count integer;
begin
  if c is null or not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Lignes de délivrance invalides'; end if;
  line_count := jsonb_array_length(p_lines);
  if line_count = 0 or exists (
    select 1 from jsonb_to_recordset(p_lines) as x(item uuid, quantity integer, expected integer)
    where x.item is null or x.quantity is null or x.quantity <= 0 or x.expected is null or x.expected < 0
  ) or (select count(distinct x.item) from jsonb_to_recordset(p_lines) as x(item uuid)) <> line_count then
    raise exception 'Lignes de délivrance invalides';
  end if;

  perform id from prescriptions where id = p_rx and clinic_id = c for update;
  if not found then raise exception 'Ordonnance introuvable'; end if;
  if (
    select count(*) from jsonb_to_recordset(p_lines) as x(item uuid)
    join prescription_items i on i.id = x.item and i.prescription_id = p_rx and i.clinic_id = c
  ) <> line_count then raise exception 'Une ligne n’appartient pas à cette ordonnance'; end if;

  for line in
    select x.item, x.quantity, x.expected, i.dispensed
    from jsonb_to_recordset(p_lines) as x(item uuid, quantity integer, expected integer)
    join prescription_items i on i.id = x.item
    order by i.drug_id, i.id
  loop
    if line.expected <> line.dispensed then
      raise exception 'Délivrance modifiée depuis l’affichage. Vérifiez les quantités avant de réessayer.';
    end if;
    perform dispense_item(line.item, line.quantity);
  end loop;
end $$;
revoke all on function public.dispense_prescription(uuid, jsonb) from public, anon;
grant execute on function public.dispense_prescription(uuid, jsonb) to authenticated;

-- Sérialise le calcul des quantités restant à facturer avec la délivrance et les autres factures.
create function public.bill_dispensed_prescription(p_rx uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  r prescriptions%rowtype;
  invoice uuid;
begin
  if c is null or not has_role('admin','accueil','caisse') then raise exception 'Accès facturation requis'; end if;
  select * into r from prescriptions where id = p_rx and clinic_id = c for update;
  if not found then raise exception 'Ordonnance introuvable'; end if;
  if r.admission_id is not null then raise exception 'Facturez cette ordonnance depuis le séjour'; end if;

  insert into invoices(clinic_id, patient_id, created_by, prescription_id)
  values(c, r.patient_id, auth.uid(), r.id) returning id into invoice;
  insert into invoice_items(clinic_id, invoice_id, kind, ref_id, label, quantity, unit_price)
  select c, invoice, 'medicament', i.id, trim(concat_ws(' ', d.dci, d.form, d.strength)), i.dispensed - billed.quantity, d.price
  from prescription_items i
  join drugs d on d.id = i.drug_id and d.clinic_id = c
  cross join lateral (
    select coalesce(sum(ii.quantity), 0) as quantity
    from invoice_items ii join invoices f on f.id = ii.invoice_id
    where ii.clinic_id = c and f.clinic_id = c and f.status <> 'annulee' and ii.ref_id = i.id
  ) billed
  where i.clinic_id = c and i.prescription_id = r.id and i.dispensed > billed.quantity;
  if not found then raise exception 'Rien à facturer : aucun médicament délivré non facturé.'; end if;
  return invoice;
end $$;
revoke all on function public.bill_dispensed_prescription(uuid) from public, anon;
grant execute on function public.bill_dispensed_prescription(uuid) to authenticated;
