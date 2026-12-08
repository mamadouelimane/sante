-- Les appels RPC enregistrent chaque pièce et ses lignes dans une même transaction.
create or replace function save_manual_accounting_entry(
  p_journal text, p_date date, p_label text, p_lines jsonb, p_post boolean
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_clinic uuid := current_clinic_id();
  v_entry uuid;
begin
  if auth.uid() is null or v_clinic is null or not has_role('admin', 'comptable') then
    raise exception 'Accès comptable requis';
  end if;
  if p_date is null or nullif(trim(p_label), '') is null
      or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Pièce comptable incomplète';
  end if;
  if jsonb_array_length(p_lines) < 2 or jsonb_array_length(p_lines) > 10000 then
    raise exception 'Nombre de lignes invalide';
  end if;

  insert into journal_entries (clinic_id, journal, entry_date, label, created_by)
  values (v_clinic, p_journal, p_date, left(trim(p_label), 300), auth.uid())
  returning id into v_entry;

  insert into entry_lines (clinic_id, entry_id, account, debit, credit, label, department_id, third_party_id, partner)
  select v_clinic, v_entry, l.account, l.debit, l.credit, l.label, l.department_id, l.third_party_id, l.partner
  from jsonb_to_recordset(p_lines) as l(
    account text, debit bigint, credit bigint, label text, department_id uuid, third_party_id uuid, partner text
  )
  where (l.department_id is null or exists (
    select 1 from departments d where d.id = l.department_id and d.clinic_id = v_clinic
  )) and (l.third_party_id is null or exists (
    select 1 from third_parties t where t.id = l.third_party_id and t.clinic_id = v_clinic and l.account like '4%'
  ));
  if (select count(*) from entry_lines where entry_id = v_entry) <> jsonb_array_length(p_lines) then
    raise exception 'Service ou tiers incompatible avec cette pièce';
  end if;

  if p_post then
    update journal_entries set status = 'validee' where id = v_entry;
  end if;
  return v_entry;
end;
$$;

create or replace function reverse_accounting_entry(p_entry uuid, p_date date)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_clinic uuid := current_clinic_id();
  v_source journal_entries%rowtype;
  v_entry uuid;
begin
  if auth.uid() is null or v_clinic is null or not has_role('admin', 'comptable') then
    raise exception 'Accès comptable requis';
  end if;

  select * into v_source from journal_entries
  where id = p_entry and clinic_id = v_clinic and status = 'validee' for update;
  if not found then
    raise exception 'Seule une écriture validée peut être contrepassée';
  end if;

  select id into v_entry from journal_entries
  where clinic_id = v_clinic and reverses = p_entry and status = 'validee'
  order by created_at, id limit 1;
  if found then
    return v_entry;
  end if;

  insert into journal_entries (clinic_id, journal, entry_date, label, reverses, created_by)
  values (v_clinic, v_source.journal, p_date,
    left(concat('Contrepassation de ', v_source.number, ' — ', v_source.label), 300), p_entry, auth.uid())
  returning id into v_entry;

  insert into entry_lines (clinic_id, entry_id, account, debit, credit, label, department_id, third_party_id, partner)
  select v_clinic, v_entry, account, credit, debit, label, department_id, third_party_id, partner
  from entry_lines where clinic_id = v_clinic and entry_id = p_entry;

  update journal_entries set status = 'validee' where id = v_entry;
  return v_entry;
end;
$$;

revoke all on function save_manual_accounting_entry(text, date, text, jsonb, boolean) from public, anon;
revoke all on function reverse_accounting_entry(uuid, date) from public, anon;
grant execute on function save_manual_accounting_entry(text, date, text, jsonb, boolean) to authenticated;
grant execute on function reverse_accounting_entry(uuid, date) to authenticated;
