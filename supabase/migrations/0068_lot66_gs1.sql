-- Lot 66 : traçabilité GS1 des médicaments (code DataMatrix des boîtes : GTIN, lot, péremption, numéro de série).
-- Chaque boîte sérialisée est enregistrée à la réception puis à la délivrance : une boîte jamais reçue, déjà
-- délivrée ou dont le numéro de série apparaît deux fois est signalée comme suspecte (possible contrefaçon).
-- Les lots rappelés et les boîtes périmées sont bloqués.

alter table drugs add column if not exists gtin text;
alter table drugs drop constraint if exists drugs_gtin_check;
alter table drugs add constraint drugs_gtin_check check (gtin is null or gtin ~ '^[0-9]{14}$');
create unique index if not exists drugs_gtin_uniq on drugs(clinic_id, gtin) where gtin is not null;

create table if not exists drug_packs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  drug_id uuid not null references drugs(id) on delete cascade,
  gtin text not null,
  serial text not null check (length(serial) between 1 and 20),
  lot text,
  expiry date,
  status text not null default 'en_stock' check (status in ('en_stock', 'dispense', 'retire')),
  received_at timestamptz not null default now(),
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  dispensed_at timestamptz,
  dispensed_by uuid references profiles(id) on delete set null,
  patient_id uuid references patients(id) on delete set null,
  unique (clinic_id, gtin, serial)
);
create index if not exists drug_packs_lot on drug_packs(clinic_id, gtin, lot);

create table if not exists drug_recalls (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  gtin text not null check (gtin ~ '^[0-9]{14}$'),
  lot text not null check (length(lot) between 1 and 20),
  reason text not null check (length(reason) between 3 and 300),
  source text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (clinic_id, gtin, lot)
);

-- journal des contrôles (suspicions comprises), pour la pharmacovigilance et l'inspection
create table if not exists gs1_scans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  action text not null check (action in ('verification', 'reception', 'delivrance')),
  gtin text, serial text, lot text, expiry date,
  verdict text not null check (verdict in ('ok', 'perime', 'rappele', 'inconnu', 'suspect', 'deja_recu')),
  message text,
  scanned_by uuid references profiles(id) on delete set null default auth.uid(),
  scanned_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['drug_packs','drug_recalls','gs1_scans'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    if t <> 'gs1_scans' then
      execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
    end if;
  end loop;
end $$;
create policy drug_packs_select on drug_packs for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'qualite', 'direction'));
create policy drug_recalls_select on drug_recalls for select using (clinic_id = current_clinic_id());
create policy gs1_scans_select on gs1_scans for select using (clinic_id = current_clinic_id() and has_role('admin', 'pharmacie', 'qualite', 'direction'));

create or replace function gtin_valid(p text) returns boolean language sql immutable as $$
  select p ~ '^[0-9]{14}$' and (
    (10 - (select sum(substr(p, i, 1)::int * case when i % 2 = 1 then 3 else 1 end) from generate_series(1, 13) i) % 10) % 10
  ) = substr(p, 14, 1)::int
$$;

create or replace function set_drug_gtin(p_drug uuid, p_gtin text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
  if p_gtin is not null and not gtin_valid(p_gtin) then raise exception 'GTIN invalide (14 chiffres, clé de contrôle fausse)'; end if;
  update drugs set gtin = p_gtin where id = p_drug and clinic_id = current_clinic_id();
  if not found then raise exception 'Médicament introuvable'; end if;
exception when unique_violation then raise exception 'Ce GTIN est déjà associé à un autre médicament';
end $$;

-- contrôle commun : renvoie le verdict et l'enregistre dans le journal
create or replace function gs1_scan(p_action text, p_gtin text, p_serial text, p_lot text, p_expiry date, p_patient uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d drugs; pk drug_packs; r drug_recalls; v_verdict text := 'ok'; v_msg text; v_drug text;
begin
  if not has_role('admin', 'pharmacie', 'qualite') then raise exception 'Réservé à la pharmacie'; end if;
  if p_action not in ('verification', 'reception', 'delivrance') then raise exception 'Action inconnue'; end if;
  if p_gtin is null or not gtin_valid(p_gtin) then
    v_verdict := 'inconnu'; v_msg := 'Code illisible ou GTIN invalide : saisissez le code à la main ou mettez la boîte en quarantaine';
  else
    select * into d from drugs where clinic_id = current_clinic_id() and gtin = p_gtin;
    v_drug := coalesce(d.dci || coalesce(' ' || d.strength, ''), null);
    select * into r from drug_recalls where clinic_id = current_clinic_id() and gtin = p_gtin and lot = p_lot;
    select * into pk from drug_packs where clinic_id = current_clinic_id() and gtin = p_gtin and serial = p_serial;
    if d.id is null then
      v_verdict := 'inconnu'; v_msg := 'GTIN ' || p_gtin || ' non associé à un médicament du catalogue : vérifiez la provenance avant tout usage';
    elsif r.id is not null then
      v_verdict := 'rappele'; v_msg := 'LOT RAPPELÉ (' || p_lot || ') : ' || r.reason || '. Ne pas délivrer, mettre en quarantaine';
    elsif p_expiry is not null and p_expiry < current_date then
      v_verdict := 'perime'; v_msg := 'PÉRIMÉ depuis le ' || to_char(p_expiry, 'DD/MM/YYYY') || ' : ne pas délivrer';
    elsif p_serial is null then
      v_verdict := 'suspect'; v_msg := 'Boîte sans numéro de série : traçabilité impossible, vérifiez la provenance';
    elsif p_action = 'reception' and pk.id is not null then
      v_verdict := 'deja_recu'; v_msg := 'Numéro de série déjà reçu le ' || to_char(pk.received_at, 'DD/MM/YYYY') || ' : boîte dupliquée, possible contrefaçon';
    elsif p_action in ('delivrance', 'verification') and pk.id is not null and pk.status = 'dispense' then
      v_verdict := 'suspect'; v_msg := 'BOÎTE DÉJÀ DÉLIVRÉE le ' || to_char(pk.dispensed_at, 'DD/MM/YYYY') || ' : possible contrefaçon, ne pas délivrer';
    elsif p_action = 'delivrance' and pk.id is null then
      v_verdict := 'suspect'; v_msg := 'Boîte jamais reçue par la pharmacie : provenance inconnue, ne pas délivrer';
    elsif pk.id is not null and (pk.lot is distinct from p_lot or pk.expiry is distinct from p_expiry) then
      v_verdict := 'suspect'; v_msg := 'Lot ou péremption différents de la boîte enregistrée sous ce numéro : possible contrefaçon';
    else
      v_msg := case p_action when 'reception' then 'Boîte authentique enregistrée en stock' when 'delivrance' then 'Boîte authentique délivrée' else
               case when pk.id is null then 'Code valide ; boîte non encore reçue' else 'Boîte authentique, en stock' end end;
    end if;
  end if;
  insert into gs1_scans(clinic_id, action, gtin, serial, lot, expiry, verdict, message) values (current_clinic_id(), p_action, p_gtin, p_serial, p_lot, p_expiry, v_verdict, v_msg);
  if v_verdict = 'ok' and p_action = 'reception' then
    insert into drug_packs(clinic_id, drug_id, gtin, serial, lot, expiry) values (current_clinic_id(), d.id, p_gtin, p_serial, p_lot, p_expiry);
  elsif v_verdict = 'ok' and p_action = 'delivrance' then
    update drug_packs set status = 'dispense', dispensed_at = now(), dispensed_by = auth.uid(), patient_id = p_patient where id = pk.id;
  elsif v_verdict in ('suspect', 'deja_recu') then
    insert into notifications(clinic_id, user_id, level, title, body, link)
    select current_clinic_id(), id, 'critical', 'Médicament suspect (GS1)', coalesce(v_drug, p_gtin) || ' — ' || v_msg, '/pharmacie/gs1?vue=journal'
      from profiles where clinic_id = current_clinic_id() and active and role in ('pharmacie', 'qualite');
  end if;
  return jsonb_build_object('verdict', v_verdict, 'message', v_msg, 'drug', v_drug, 'gtin', p_gtin, 'serial', p_serial, 'lot', p_lot, 'expiry', p_expiry);
end $$;

-- rappel de lot : enregistré, alerte à la pharmacie, et liste des patients ayant reçu une boîte du lot
create or replace function add_recall(p_gtin text, p_lot text, p_reason text, p_source text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v uuid; n_stock integer; n_patients integer;
begin
  if not has_role('admin', 'pharmacie', 'qualite') then raise exception 'Réservé à la pharmacie et à la qualité'; end if;
  if not gtin_valid(p_gtin) then raise exception 'GTIN invalide'; end if;
  insert into drug_recalls(clinic_id, gtin, lot, reason, source) values (current_clinic_id(), p_gtin, upper(trim(p_lot)), trim(p_reason), nullif(trim(p_source), '')) returning id into v;
  update drug_packs set status = 'retire' where clinic_id = current_clinic_id() and gtin = p_gtin and lot = upper(trim(p_lot)) and status = 'en_stock';
  get diagnostics n_stock = row_count;
  select count(distinct patient_id) into n_patients from drug_packs where clinic_id = current_clinic_id() and gtin = p_gtin and lot = upper(trim(p_lot)) and status = 'dispense' and patient_id is not null;
  insert into notifications(clinic_id, user_id, level, title, body, link)
  select current_clinic_id(), id, 'critical', 'Rappel de lot', p_gtin || ' lot ' || upper(trim(p_lot)) || ' : ' || n_stock || ' boîte(s) retirée(s) du stock, ' || n_patients || ' patient(s) à contacter', '/pharmacie/gs1?vue=rappels'
    from profiles where clinic_id = current_clinic_id() and active and role in ('pharmacie', 'qualite', 'admin');
  return jsonb_build_object('id', v, 'retirees', n_stock, 'patients', n_patients);
exception when unique_violation then raise exception 'Ce lot est déjà rappelé';
end $$;

revoke all on function gtin_valid(text), set_drug_gtin(uuid, text), gs1_scan(text, text, text, text, date, uuid), add_recall(text, text, text, text) from public, anon;
grant execute on function gtin_valid(text), set_drug_gtin(uuid, text), gs1_scan(text, text, text, text, date, uuid), add_recall(text, text, text, text) to authenticated, service_role;
