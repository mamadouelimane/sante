-- Lot A1 : registre d'intégrité — re-scellement des documents dont le contenu ne correspond plus à leur dernière empreinte
-- (par exemple après l'ajout d'une colonne à une table protégée). Rien n'est réécrit : une nouvelle entrée « rescellement »
-- est AJOUTÉE à la chaîne pour chaque document, avec l'empreinte actuelle ; l'opération est tracée (auteur, motif, nombre).
-- Déclenchée uniquement par un administrateur depuis l'application, jamais par une migration. Rejouable.
alter table ledger_entries drop constraint if exists ledger_entries_op_check;
alter table ledger_entries add constraint ledger_entries_op_check check (op in ('creation', 'modification', 'inventaire', 'suppression', 'rescellement'));

create table if not exists ledger_reseals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  reason text not null check (length(reason) >= 10),
  records integer not null,
  details jsonb not null default '{}',
  at timestamptz not null default now()
);
alter table ledger_reseals enable row level security;
drop policy if exists ledger_reseals_select on ledger_reseals;
create policy ledger_reseals_select on ledger_reseals for select using (clinic_id = (select current_clinic_id()) and has_role('admin','direction','qualite'));
grant select on ledger_reseals to authenticated;
grant all on ledger_reseals to service_role;
-- table en ajout seul, comme le registre
drop trigger if exists ledger_reseals_append_only on ledger_reseals;
create trigger ledger_reseals_append_only before update or delete on ledger_reseals for each row execute function trg_ledger_append_only();

create or replace function ledger_reseal(p_reason text) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare c uuid := current_clinic_id(); s record; r record; cur text; n integer := 0; per jsonb := '{}';
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'Motif du re-scellement obligatoire (10 caractères au moins)'; end if;
  for s in select * from ledger_sources loop
    if to_regclass('public.' || s.record_table) is null then continue; end if;
    for r in execute format('select t.%2$I::text id, to_jsonb(t) j, (%3$s)::uuid p, (select l.content_hash from ledger_entries l where l.clinic_id = $1 and l.record_table = %1$L and l.record_id = t.%2$I::text order by l.seq desc limit 1) h from %1$I t where t.clinic_id = $1',
        s.record_table, s.key_col,
        case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = s.record_table and column_name = 'patient_id') then 't.patient_id' else 'null' end) using c loop
      cur := ledger_content_hash(r.j);
      if r.h is null or r.h <> cur then
        perform ledger_append(c, s.kind, s.record_table, r.id, r.p, 'rescellement', cur);
        n := n + 1;
        per := jsonb_set(per, array[s.record_table], to_jsonb(coalesce((per ->> s.record_table)::int, 0) + 1));
      end if;
    end loop;
  end loop;
  insert into ledger_reseals (clinic_id, actor_id, reason, records, details) values (c, auth.uid(), trim(p_reason), n, per);
  return n;
end $$;
revoke all on function ledger_reseal(text) from public, anon;
grant execute on function ledger_reseal(text) to authenticated;
