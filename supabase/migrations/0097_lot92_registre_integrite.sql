-- Lot 92 : registre d'intégrité des dossiers médicaux (chaîne d'empreintes, blocs de Merkle, ancrage public),
-- sauvegardes complètes (toutes les tables de l'établissement) et supervision de la sécurité par la plateforme.
-- Aucune donnée de santé ne quitte la base : seules des empreintes SHA-256 sont chaînées, et seule l'empreinte
-- d'un bloc (32 octets) est ancrée publiquement (OpenTimestamps, blockchain Bitcoin).

-- ================================================================ registre : entrées chaînées
create table if not exists ledger_entries (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  seq bigint not null,
  at timestamptz not null,
  kind text not null,
  record_table text not null,
  record_id text not null,
  patient_id uuid,
  op text not null check (op in ('creation', 'modification', 'inventaire', 'suppression')),
  content_hash text not null,
  prev_hash text not null,
  entry_hash text not null,
  actor_id uuid,
  block_id bigint,
  unique (clinic_id, seq)
);
create index if not exists ledger_entries_record on ledger_entries(record_table, record_id, seq desc);
create index if not exists ledger_entries_patient on ledger_entries(patient_id, seq desc) where patient_id is not null;
create index if not exists ledger_entries_unblocked on ledger_entries(clinic_id, seq) where block_id is null;

create table if not exists ledger_blocks (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  height int not null,
  created_at timestamptz not null default now(),
  first_seq bigint not null,
  last_seq bigint not null,
  entries int not null,
  merkle_root text not null,
  prev_block_hash text not null,
  block_hash text not null,
  anchor_status text not null default 'non_ancre' check (anchor_status in ('non_ancre', 'soumis', 'echec')),
  anchor_calendar text,
  anchor_proof text,
  anchored_at timestamptz,
  anchor_error text,
  unique (clinic_id, height)
);

create table if not exists ledger_verifications (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  at timestamptz not null default now(),
  actor_id uuid,
  entries bigint not null,
  blocks int not null,
  ok boolean not null,
  first_bad_seq bigint,
  first_bad_block int,
  records_checked int not null default 0,
  records_altered int not null default 0,
  details jsonb not null default '{}'
);

alter table ledger_entries enable row level security;
alter table ledger_blocks enable row level security;
alter table ledger_verifications enable row level security;
grant select on ledger_entries, ledger_blocks, ledger_verifications to authenticated;
grant all on ledger_entries, ledger_blocks, ledger_verifications to service_role;
drop policy if exists ledger_entries_read on ledger_entries;
create policy ledger_entries_read on ledger_entries for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'qualite'));
drop policy if exists ledger_blocks_read on ledger_blocks;
create policy ledger_blocks_read on ledger_blocks for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'qualite'));
drop policy if exists ledger_verifications_read on ledger_verifications;
create policy ledger_verifications_read on ledger_verifications for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'qualite'));

-- Le registre ne se modifie pas : seules l'affectation d'une entrée à un bloc et l'ancrage d'un bloc sont permis.
create or replace function trg_ledger_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    -- suppression autorisée uniquement en cascade, quand l'établissement entier est supprimé
    if exists (select 1 from clinics where id = old.clinic_id) then raise exception 'Le registre d''intégrité ne peut pas être modifié'; end if;
    return old;
  end if;
  if tg_table_name = 'ledger_entries' then
    if (to_jsonb(new) - 'block_id') <> (to_jsonb(old) - 'block_id') or (old.block_id is not null and new.block_id is distinct from old.block_id) then
      raise exception 'Le registre d''intégrité ne peut pas être modifié';
    end if;
  else
    if (to_jsonb(new) - array['anchor_status', 'anchor_calendar', 'anchor_proof', 'anchored_at', 'anchor_error']) <> (to_jsonb(old) - array['anchor_status', 'anchor_calendar', 'anchor_proof', 'anchored_at', 'anchor_error']) then
      raise exception 'Un bloc scellé ne peut pas être modifié';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ledger_entries_append_only on ledger_entries;
create trigger ledger_entries_append_only before update or delete on ledger_entries for each row execute function trg_ledger_append_only();
drop trigger if exists ledger_blocks_append_only on ledger_blocks;
create trigger ledger_blocks_append_only before update or delete on ledger_blocks for each row execute function trg_ledger_append_only();

-- Empreinte d'une entrée : tous ses champs, dans un ordre fixe, horodatage en UTC à la microseconde.
create or replace function ledger_entry_hash(p_prev text, p_seq bigint, p_at timestamptz, p_kind text, p_table text, p_id text, p_op text, p_content text)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(concat_ws('|', p_prev, p_seq::text, to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), p_kind, p_table, p_id, p_op, p_content), 'sha256'), 'hex')
$$;

-- Empreinte du contenu d'un enregistrement (représentation JSON canonique de PostgreSQL : clés triées)
create or replace function ledger_content_hash(p_row jsonb) returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(p_row::text, 'sha256'), 'hex')
$$;

create or replace function ledger_append(p_clinic uuid, p_kind text, p_table text, p_id text, p_patient uuid, p_op text, p_content text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare last_seq bigint; last_hash text; t timestamptz := clock_timestamp();
begin
  -- une seule écriture à la fois par établissement : la chaîne reste linéaire
  perform pg_advisory_xact_lock(hashtextextended('ledger:' || p_clinic::text, 0));
  select seq, entry_hash into last_seq, last_hash from ledger_entries where clinic_id = p_clinic order by seq desc limit 1;
  last_seq := coalesce(last_seq, 0);
  last_hash := coalesce(last_hash, repeat('0', 64));
  insert into ledger_entries(clinic_id, seq, at, kind, record_table, record_id, patient_id, op, content_hash, prev_hash, entry_hash, actor_id)
  values (p_clinic, last_seq + 1, t, p_kind, p_table, p_id, p_patient, p_op, p_content, last_hash,
          ledger_entry_hash(last_hash, last_seq + 1, t, p_kind, p_table, p_id, p_op, p_content), auth.uid());
end $$;
revoke all on function ledger_append(uuid, text, text, text, uuid, text, text) from public, anon, authenticated;

-- Déclencheur générique : chaque création ou modification d'un document médical ajoute une entrée
create or replace function trg_ledger() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb; c uuid; p uuid;
begin
  if tg_op = 'DELETE' then
    r := to_jsonb(old);
  else
    r := to_jsonb(new);
    if tg_op = 'UPDATE' and r = to_jsonb(old) then return new; end if;
  end if;
  c := (r ->> 'clinic_id')::uuid;
  if c is null then return coalesce(new, old); end if;
  p := case when r ? 'patient_id' then (r ->> 'patient_id')::uuid end;
  perform ledger_append(c, tg_argv[0], tg_table_name, r ->> tg_argv[1], p,
    case tg_op when 'INSERT' then 'creation' when 'UPDATE' then 'modification' else 'suppression' end,
    case when tg_op = 'DELETE' then ledger_content_hash('null'::jsonb) else ledger_content_hash(r) end);
  return coalesce(new, old);
end $$;

-- Documents médicaux protégés (et les sauvegardes, pour prouver qu'un fichier n'a pas été altéré)
create table if not exists ledger_sources (record_table text primary key, kind text not null, label text not null, key_col text not null default 'id');
alter table ledger_sources enable row level security;
grant select on ledger_sources to authenticated;
drop policy if exists ledger_sources_read on ledger_sources;
create policy ledger_sources_read on ledger_sources for select using (auth.uid() is not null);
insert into ledger_sources values
  ('clinical_reports', 'compte_rendu', 'Comptes rendus', 'id'), ('opd_notes', 'consultation', 'Notes de consultation', 'visit_id'),
  ('lab_results', 'resultat_labo', 'Résultats de laboratoire', 'order_id'), ('prescriptions', 'ordonnance', 'Ordonnances', 'id'),
  ('imaging_orders', 'imagerie', 'Examens et comptes rendus d''imagerie', 'id'), ('surgeries', 'intervention', 'Interventions chirurgicales', 'id'),
  ('deliveries', 'accouchement', 'Accouchements', 'id'), ('death_certificates', 'certificat_deces', 'Certificats de décès', 'id'),
  ('micro_isolates', 'microbiologie', 'Germes et antibiogrammes', 'id'), ('chemo_cycles', 'chimiotherapie', 'Cures de chimiothérapie', 'id'),
  ('mh_assessments', 'sante_mentale', 'Évaluations de santé mentale', 'id'), ('nursing_notes', 'note_soins', 'Transmissions infirmières', 'id'),
  ('referrals', 'reference', 'Références et contre-références', 'id'), ('admissions', 'hospitalisation', 'Hospitalisations', 'id'),
  ('backup_runs', 'sauvegarde', 'Sauvegardes', 'id')
on conflict (record_table) do update set kind = excluded.kind, label = excluded.label, key_col = excluded.key_col;

do $$ declare s record; begin
  for s in select * from ledger_sources loop
    if to_regclass('public.' || s.record_table) is not null then
      execute format('drop trigger if exists %I on %I', s.record_table || '_ledger', s.record_table);
      execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_ledger(%L, %L)', s.record_table || '_ledger', s.record_table, s.kind, s.key_col);
    end if;
  end loop;
end $$;

-- Inventaire initial : une entrée par document déjà présent (dans l'ordre de création), une seule fois
create or replace function ledger_inventory(p_clinic uuid) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare s record; r record; n int := 0;
begin
  if exists (select 1 from ledger_entries where clinic_id = p_clinic) then return 0; end if;
  for s in select * from ledger_sources order by record_table loop
    if to_regclass('public.' || s.record_table) is null then continue; end if;
    for r in execute format('select to_jsonb(t) j from %I t where clinic_id = $1 order by %s', s.record_table,
      case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = s.record_table and column_name = 'created_at') then 'created_at, ' || quote_ident(s.key_col) else quote_ident(s.key_col) end) using p_clinic loop
      perform ledger_append(p_clinic, s.kind, s.record_table, r.j ->> s.key_col, case when r.j ? 'patient_id' then (r.j ->> 'patient_id')::uuid end, 'inventaire', ledger_content_hash(r.j));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function ledger_inventory(uuid) from public, anon, authenticated;
grant execute on function ledger_inventory(uuid) to service_role;

-- ================================================================ blocs : arbre de Merkle des entrées non scellées
create or replace function merkle_root(p_hashes text[]) returns text language plpgsql immutable set search_path = public, extensions as $$
declare lvl text[] := p_hashes; nxt text[]; i int;
begin
  if coalesce(array_length(lvl, 1), 0) = 0 then return repeat('0', 64); end if;
  while array_length(lvl, 1) > 1 loop
    nxt := '{}';
    i := 1;
    while i <= array_length(lvl, 1) loop
      nxt := array_append(nxt, encode(digest(decode(lvl[i], 'hex') || decode(coalesce(lvl[i + 1], lvl[i]), 'hex'), 'sha256'), 'hex'));
      i := i + 2;
    end loop;
    lvl := nxt;
  end loop;
  return lvl[1];
end $$;

create or replace function ledger_block_hash(p_prev text, p_height int, p_root text, p_last_seq bigint) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(digest(concat_ws('|', p_prev, p_height::text, p_root, p_last_seq::text), 'sha256'), 'hex')
$$;

-- Scelle un bloc avec toutes les entrées non encore scellées (serveur, ou administrateur pour son établissement)
create or replace function seal_ledger_block(p_clinic uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c uuid := coalesce(p_clinic, current_clinic_id()); hs text[]; f bigint; l bigint; prev ledger_blocks; h int; root text; bh text; b bigint;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' and not (has_role('admin') and c = current_clinic_id()) then raise exception 'Réservé à l''administrateur'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ledger:' || c::text, 0));
  select array_agg(entry_hash order by seq), min(seq), max(seq) into hs, f, l from ledger_entries where clinic_id = c and block_id is null;
  if hs is null then return jsonb_build_object('scelle', false, 'raison', 'Aucune nouvelle entrée'); end if;
  select * into prev from ledger_blocks where clinic_id = c order by height desc limit 1;
  h := coalesce(prev.height, 0) + 1;
  root := merkle_root(hs);
  bh := ledger_block_hash(coalesce(prev.block_hash, repeat('0', 64)), h, root, l);
  insert into ledger_blocks(clinic_id, height, first_seq, last_seq, entries, merkle_root, prev_block_hash, block_hash)
  values (c, h, f, l, array_length(hs, 1), root, coalesce(prev.block_hash, repeat('0', 64)), bh) returning id into b;
  update ledger_entries set block_id = b where clinic_id = c and block_id is null and seq between f and l;
  return jsonb_build_object('scelle', true, 'hauteur', h, 'entrees', array_length(hs, 1), 'empreinte', bh, 'id', b);
end $$;
revoke all on function seal_ledger_block(uuid) from public, anon;
grant execute on function seal_ledger_block(uuid) to authenticated, service_role;

-- Enregistre le résultat de l'ancrage public (serveur uniquement)
create or replace function record_block_anchor(p_block bigint, p_ok boolean, p_calendar text, p_proof text, p_error text) returns void
language sql security definer set search_path = public as $$
  update ledger_blocks set anchor_status = case when p_ok then 'soumis' else 'echec' end, anchor_calendar = p_calendar,
    anchor_proof = case when p_ok then p_proof else anchor_proof end, anchored_at = case when p_ok then now() else anchored_at end,
    anchor_error = case when p_ok then null else left(p_error, 300) end
  where id = p_block
$$;
revoke all on function record_block_anchor(bigint, boolean, text, text, text) from public, anon, authenticated;
grant execute on function record_block_anchor(bigint, boolean, text, text, text) to service_role;

-- ================================================================ vérification
-- Recalcule toute la chaîne, chaque bloc, et compare chaque document à sa dernière empreinte enregistrée.
create or replace function verify_ledger(p_clinic uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c uuid := coalesce(p_clinic, current_clinic_id()); e record; prev text := repeat('0', 64); expect bigint := 1; bad_seq bigint; bad_block int;
  b record; pb text := repeat('0', 64); n bigint := 0; nb int := 0; checked int := 0; altered int := 0; alt jsonb := '[]'; s record; r record; cur text;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' and not (has_role('admin', 'direction', 'qualite') and c = current_clinic_id()) then raise exception 'Réservé à l''administration'; end if;
  for e in select * from ledger_entries where clinic_id = c order by seq loop
    n := n + 1;
    if bad_seq is null and (e.seq <> expect or e.prev_hash <> prev
        or e.entry_hash <> ledger_entry_hash(e.prev_hash, e.seq, e.at, e.kind, e.record_table, e.record_id, e.op, e.content_hash)) then
      bad_seq := e.seq;
    end if;
    prev := e.entry_hash; expect := e.seq + 1;
  end loop;
  for b in select * from ledger_blocks where clinic_id = c order by height loop
    nb := nb + 1;
    if bad_block is null and (b.prev_block_hash <> pb
        or b.merkle_root <> merkle_root((select array_agg(entry_hash order by seq) from ledger_entries where clinic_id = c and seq between b.first_seq and b.last_seq))
        or b.block_hash <> ledger_block_hash(b.prev_block_hash, b.height, b.merkle_root, b.last_seq)) then
      bad_block := b.height;
    end if;
    pb := b.block_hash;
  end loop;
  -- chaque document existant doit correspondre exactement à sa dernière empreinte
  for s in select * from ledger_sources loop
    if to_regclass('public.' || s.record_table) is null then continue; end if;
    for r in execute format('select t.%2$I::text id, to_jsonb(t) j, (select l.content_hash from ledger_entries l where l.clinic_id = $1 and l.record_table = %1$L and l.record_id = t.%2$I::text order by l.seq desc limit 1) h from %1$I t where t.clinic_id = $1', s.record_table, s.key_col) using c loop
      checked := checked + 1;
      cur := ledger_content_hash(r.j);
      if r.h is null or r.h <> cur then
        altered := altered + 1;
        if jsonb_array_length(alt) < 50 then alt := alt || jsonb_build_object('table', s.record_table, 'libelle', s.label, 'id', r.id, 'raison', case when r.h is null then 'absent du registre' else 'contenu différent de la dernière empreinte' end); end if;
      end if;
    end loop;
  end loop;
  insert into ledger_verifications(clinic_id, actor_id, entries, blocks, ok, first_bad_seq, first_bad_block, records_checked, records_altered, details)
  values (c, auth.uid(), n, nb, bad_seq is null and bad_block is null and altered = 0, bad_seq, bad_block, checked, altered, jsonb_build_object('documents', alt));
  return jsonb_build_object('ok', bad_seq is null and bad_block is null and altered = 0, 'entrees', n, 'blocs', nb, 'premiere_entree_invalide', bad_seq,
    'premier_bloc_invalide', bad_block, 'documents_verifies', checked, 'documents_alteres', altered, 'alteres', alt);
end $$;
revoke all on function verify_ledger(uuid) from public, anon;
grant execute on function verify_ledger(uuid) to authenticated, service_role;

-- Preuve d'intégrité d'un document : historique de ses empreintes et état actuel
create or replace function record_integrity(p_table text, p_id text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare c uuid := current_clinic_id(); j jsonb; cur text; last ledger_entries; hist jsonb; lbl text; k text;
begin
  if not has_role('admin', 'direction', 'qualite', 'medecin') then raise exception 'Accès réservé'; end if;
  select label, key_col into lbl, k from ledger_sources where record_table = p_table;
  if lbl is null then raise exception 'Type de document non protégé'; end if;
  execute format('select to_jsonb(t) from %I t where t.%I::text = $1 and t.clinic_id = $2', p_table, k) into j using p_id, c;
  select * into last from ledger_entries where clinic_id = c and record_table = p_table and record_id = p_id order by seq desc limit 1;
  if last.id is null and j is null then raise exception 'Document introuvable'; end if;
  cur := case when j is null then null else ledger_content_hash(j) end;
  select coalesce(jsonb_agg(jsonb_build_object('seq', e.seq, 'at', e.at, 'op', e.op, 'empreinte', e.content_hash, 'entree', e.entry_hash,
      'auteur', (select full_name from profiles where id = e.actor_id), 'bloc', b.height, 'bloc_empreinte', b.block_hash, 'ancrage', b.anchor_status, 'ancre_le', b.anchored_at) order by e.seq), '[]')
    into hist from ledger_entries e left join ledger_blocks b on b.id = e.block_id where e.clinic_id = c and e.record_table = p_table and e.record_id = p_id;
  if j is not null and (j ? 'patient_id') then perform log_access((j ->> 'patient_id')::uuid, 'integrite_document', null); end if;
  return jsonb_build_object('type', lbl, 'table', p_table, 'id', p_id, 'etat', case when j is null then 'supprime' when last.id is null then 'non_enregistre' when last.content_hash = cur then 'intact' else 'altere' end,
    'empreinte_actuelle', cur, 'patient_id', j ->> 'patient_id', 'historique', hist);
end $$;
revoke all on function record_integrity(text, text) from public, anon;
grant execute on function record_integrity(text, text) to authenticated, service_role;

-- Documents protégés d'un patient (pour la fiche patient)
create or replace function patient_ledger(p_patient uuid) returns table(record_table text, label text, record_id text, versions bigint, last_at timestamptz, sealed boolean, anchored boolean)
language sql stable security definer set search_path = public as $$
  select e.record_table, s.label, e.record_id, count(*), max(e.at), bool_and(e.block_id is not null),
    bool_and(exists (select 1 from ledger_blocks b where b.id = e.block_id and b.anchor_status = 'soumis'))
  from ledger_entries e join ledger_sources s on s.record_table = e.record_table
  where e.clinic_id = current_clinic_id() and e.patient_id = p_patient and has_role('admin', 'direction', 'qualite', 'medecin')
  group by e.record_table, s.label, e.record_id order by max(e.at) desc limit 200
$$;
revoke all on function patient_ledger(uuid) from public, anon;
grant execute on function patient_ledger(uuid) to authenticated, service_role;

-- ================================================================ sauvegardes complètes
-- Toutes les tables de l'établissement (celles qui portent clinic_id), sauf les secrets d'activation.
create or replace function backup_tables() returns table(name text, rows bigint)
language plpgsql stable security definer set search_path = public as $$
declare t text; n bigint;
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  for t in select c.table_name from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
           where c.table_schema = 'public' and c.column_name = 'clinic_id' and x.table_type = 'BASE TABLE' and c.table_name not in ('account_activations')
           order by c.table_name loop
    execute format('select count(*) from %I where clinic_id = $1', t) into n using current_clinic_id();
    name := t; rows := n; return next;
  end loop;
  name := 'clinics'; rows := 1; return next;
end $$;
revoke all on function backup_tables() from public, anon;
grant execute on function backup_tables() to authenticated, service_role;

create or replace function backup_table(p_table text, p_offset integer default 0, p_limit integer default 1000)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not has_role('admin') then raise exception 'Sauvegarde réservée à l''administrateur'; end if;
  if p_table = 'clinics' then
    select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from clinics c where c.id = current_clinic_id();
    return r;
  end if;
  if p_table = 'account_activations' or not exists (select 1 from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
      where c.table_schema = 'public' and c.table_name = p_table and c.column_name = 'clinic_id' and x.table_type = 'BASE TABLE') then
    raise exception 'Table non sauvegardable : %', p_table;
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from %I where clinic_id = $1 order by 1 limit $2 offset $3) t', p_table)
    into r using current_clinic_id(), least(p_limit, 5000), p_offset;
  return r;
end $$;

-- ================================================================ supervision par la plateforme
create or replace function platform_security() returns table(clinic_id uuid, clinic text, is_demo boolean, last_backup timestamptz, last_backup_rows int, last_test timestamptz, last_test_ok boolean,
  comptes bigint, comptes_mfa bigint, admins_sans_mfa bigint, echecs_24h bigint, ledger_entries bigint, last_block timestamptz, unanchored int, last_verification timestamptz, last_verification_ok boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.is_demo,
    (select max(created_at) from backup_runs b where b.clinic_id = c.id and b.kind = 'sauvegarde' and b.ok),
    (select total_rows from backup_runs b where b.clinic_id = c.id and b.kind = 'sauvegarde' and b.ok order by created_at desc limit 1),
    (select max(created_at) from backup_runs b where b.clinic_id = c.id and b.kind = 'test_restauration'),
    (select ok from backup_runs b where b.clinic_id = c.id and b.kind = 'test_restauration' order by created_at desc limit 1),
    (select count(*) from profiles p where p.clinic_id = c.id and p.active),
    (select count(*) from profiles p where p.clinic_id = c.id and p.active and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')),
    (select count(*) from profiles p where p.clinic_id = c.id and p.active and (p.role = 'admin' or 'admin' = any(p.extra_roles)) and not exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')),
    (select count(*) from login_failures l join profiles p on lower(p.email) = lower(l.email) where p.clinic_id = c.id and l.at > now() - interval '24 hours'),
    (select count(*) from ledger_entries e where e.clinic_id = c.id),
    (select max(created_at) from ledger_blocks b where b.clinic_id = c.id),
    (select count(*)::int from ledger_blocks b where b.clinic_id = c.id and b.anchor_status <> 'soumis'),
    (select max(at) from ledger_verifications v where v.clinic_id = c.id),
    (select ok from ledger_verifications v where v.clinic_id = c.id order by at desc limit 1)
  from clinics c where is_platform_operator() order by c.is_demo, c.name
$$;
revoke all on function platform_security() from public, anon;
grant execute on function platform_security() to authenticated, service_role;

-- inventaire initial de chaque établissement existant (une seule fois)
do $$ declare c uuid; begin
  for c in select id from clinics loop perform ledger_inventory(c); end loop;
end $$;
