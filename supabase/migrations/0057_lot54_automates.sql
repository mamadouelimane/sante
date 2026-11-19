-- Lot 54 : connexion aux automates de laboratoire (HL7 v2 ORU^R01 et ASTM E1394 / LIS2-A2).
-- Un intergiciel (ou l'automate) poste ses messages sur /api/automates avec la clé de l'automate.
-- Le tube est reconnu par le code-barres de l'étiquette (« n° de dossier-XXXXXX ») ; chaque code
-- d'analyse de l'automate est relié à un paramètre d'examen. Les valeurs arrivent comme résultats
-- NON validés : le biologiste les contrôle et les valide comme d'habitude. Un résultat déjà validé
-- n'est jamais modifié par l'automate.

create table if not exists lab_instruments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(name) between 2 and 80),
  protocol text not null check (protocol in ('hl7', 'astm')),
  key_hash text unique check (key_hash is null or key_hash ~ '^[0-9a-f]{64}$'),
  active boolean not null default true,
  last_message_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists lab_instrument_mappings (
  id uuid primary key default gen_random_uuid(),
  instrument_id uuid not null references lab_instruments(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (length(code) between 1 and 40),
  test_id uuid not null references lab_tests(id) on delete cascade,
  param_name text not null,
  unique (instrument_id, code)
);
create table if not exists lab_instrument_messages (
  id bigint generated always as identity primary key,
  instrument_id uuid not null references lab_instruments(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  received_at timestamptz not null default now(),
  sample text,
  order_id uuid references lab_orders(id) on delete set null,
  status text not null check (status in ('integre', 'partiel', 'inconnu', 'erreur')),
  detail text,
  raw text check (raw is null or length(raw) <= 20000)
);
create index if not exists lab_instrument_messages_recent on lab_instrument_messages(clinic_id, received_at desc);

alter table lab_instruments enable row level security;
alter table lab_instrument_mappings enable row level security;
alter table lab_instrument_messages enable row level security;
drop policy if exists lab_instruments_select on lab_instruments;
drop policy if exists lab_instruments_write on lab_instruments;
drop policy if exists lab_mappings_select on lab_instrument_mappings;
drop policy if exists lab_mappings_write on lab_instrument_mappings;
drop policy if exists lab_messages_select on lab_instrument_messages;
create policy lab_instruments_select on lab_instruments for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo'));
create policy lab_instruments_write on lab_instruments for all using (clinic_id = current_clinic_id() and has_role('admin', 'labo')) with check (clinic_id = current_clinic_id() and has_role('admin', 'labo'));
create policy lab_mappings_select on lab_instrument_mappings for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo'));
create policy lab_mappings_write on lab_instrument_mappings for all using (clinic_id = current_clinic_id() and has_role('admin', 'labo')) with check (clinic_id = current_clinic_id() and has_role('admin', 'labo'));
create policy lab_messages_select on lab_instrument_messages for select using (clinic_id = current_clinic_id() and has_role('admin', 'labo'));
revoke all on lab_instruments, lab_instrument_mappings, lab_instrument_messages from anon;
grant select, insert, update, delete on lab_instrument_mappings to authenticated;
grant select (id, clinic_id, name, protocol, active, last_message_at, created_at), insert (name, protocol, active), update (name, protocol, active), delete on lab_instruments to authenticated;
grant select on lab_instrument_messages to authenticated;
grant all on lab_instruments, lab_instrument_mappings, lab_instrument_messages to service_role;

create or replace function set_instrument_key(p_instrument uuid, p_hash text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  update lab_instruments set key_hash = p_hash where id = p_instrument and clinic_id = current_clinic_id();
  if not found then raise exception 'Automate introuvable'; end if;
end $$;
revoke all on function set_instrument_key(uuid, text) from public, anon;
grant execute on function set_instrument_key(uuid, text) to authenticated;

-- intégration d'un échantillon : p_results = [{code, value, unit, flag}] ; renvoie {status, detail, order_id}
create or replace function integrate_instrument_results(p_instrument uuid, p_sample text, p_results jsonb, p_raw text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare ins lab_instruments; o lab_orders; v_file text; v_pref text; r jsonb; m lab_instrument_mappings; it lab_order_items;
        cur jsonb; lr lab_results; n_ok int := 0; n_skip int := 0; unknown text[] := '{}'; v_status text; v_detail text; v_val text;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  select * into ins from lab_instruments where id = p_instrument and active;
  if ins.id is null then raise exception 'Automate inactif'; end if;
  update lab_instruments set last_message_at = now() where id = ins.id;
  -- « n° de dossier-XXXXXX » : 6 premiers caractères de l'identifiant de la demande
  v_file := upper(substring(trim(coalesce(p_sample, '')) from '^(.*)-[0-9A-Fa-f]{6}$'));
  v_pref := lower(substring(trim(coalesce(p_sample, '')) from '-([0-9A-Fa-f]{6})$'));
  if v_pref is not null then
    select lo.* into o from lab_orders lo join patients p on p.id = lo.patient_id
     where lo.clinic_id = ins.clinic_id and lo.id::text like v_pref || '%' and upper(p.file_number) = v_file and lo.status <> 'annulee'
     order by lo.created_at desc limit 1;
  end if;
  if o.id is null then
    insert into lab_instrument_messages(instrument_id, clinic_id, sample, status, detail, raw) values (ins.id, ins.clinic_id, p_sample, 'inconnu', 'Tube non reconnu', left(p_raw, 20000));
    return jsonb_build_object('status', 'inconnu', 'detail', 'Tube non reconnu : ' || coalesce(p_sample, '?'));
  end if;
  select * into lr from lab_results where order_id = o.id for update;
  if lr.validated_at is not null then
    insert into lab_instrument_messages(instrument_id, clinic_id, sample, order_id, status, detail, raw) values (ins.id, ins.clinic_id, p_sample, o.id, 'erreur', 'Résultats déjà validés : non modifiés', left(p_raw, 20000));
    return jsonb_build_object('status', 'erreur', 'detail', 'Résultats déjà validés', 'order_id', o.id);
  end if;
  cur := coalesce(lr.results, '{}'::jsonb);
  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    select * into m from lab_instrument_mappings where instrument_id = ins.id and code = r->>'code';
    if m.id is null then unknown := unknown || (r->>'code'); n_skip := n_skip + 1; continue; end if;
    select * into it from lab_order_items where order_id = o.id and test_id = m.test_id limit 1;
    if it.id is null then n_skip := n_skip + 1; continue; end if;   -- examen non demandé pour ce tube
    v_val := replace(trim(r->>'value'), '.', ',');
    if v_val = '' then n_skip := n_skip + 1; continue; end if;
    cur := jsonb_set(cur, array[it.id::text], coalesce(cur->it.id::text, '{}'::jsonb) || jsonb_build_object(m.param_name, v_val), true);
    n_ok := n_ok + 1;
  end loop;
  if n_ok > 0 then
    insert into lab_results(order_id, clinic_id, results, comment) values (o.id, o.clinic_id, cur, 'Valeurs reçues de l''automate ' || ins.name || ', à valider.')
    on conflict (order_id) do update set results = excluded.results,
      comment = coalesce(lab_results.comment, excluded.comment), updated_at = now();
    update lab_orders set status = 'resultats', updated_at = now() where id = o.id and status in ('demandee', 'prelevee', 'resultats');
  end if;
  v_status := case when n_ok = 0 then 'erreur' when n_skip > 0 then 'partiel' else 'integre' end;
  v_detail := n_ok || ' valeur(s) intégrée(s)' || case when n_skip > 0 then ', ' || n_skip || ' ignorée(s)' else '' end
              || case when array_length(unknown, 1) > 0 then ' (codes non reliés : ' || array_to_string(unknown, ', ') || ')' else '' end;
  insert into lab_instrument_messages(instrument_id, clinic_id, sample, order_id, status, detail, raw) values (ins.id, ins.clinic_id, p_sample, o.id, v_status, v_detail, left(p_raw, 20000));
  return jsonb_build_object('status', v_status, 'detail', v_detail, 'order_id', o.id);
end $$;
revoke all on function integrate_instrument_results(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function integrate_instrument_results(uuid, text, jsonb, text) to service_role;

-- automates dont la clé est définie (l'empreinte elle-même n'est pas lisible)
create or replace function instruments_with_key() returns table(id uuid)
language sql stable security definer set search_path = public as $$
  select i.id from lab_instruments i where i.clinic_id = current_clinic_id() and i.key_hash is not null and has_role('admin', 'labo')
$$;
revoke all on function instruments_with_key() from public, anon;
grant execute on function instruments_with_key() to authenticated;
