create table public.asset_reconciliation_snapshots (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  balance_date date not null default current_date,
  balances jsonb not null,
  note text not null check (length(trim(note)) between 5 and 1000),
  recorded_by uuid not null references public.profiles(id),
  recorded_at timestamptz not null default now()
);
create index asset_reconciliation_snapshots_clinic_idx
on public.asset_reconciliation_snapshots(clinic_id,recorded_at desc,id);
alter table public.asset_reconciliation_snapshots enable row level security;
revoke all on public.asset_reconciliation_snapshots from anon,authenticated;
grant select on public.asset_reconciliation_snapshots to authenticated;
create policy asset_reconciliation_snapshots_read on public.asset_reconciliation_snapshots
for select to authenticated using (clinic_id = current_clinic_id() and has_role('admin','comptable','direction'));

create function public.save_asset_reconciliation(p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); frozen jsonb; result uuid;
begin
  if c is null or not has_role('admin','comptable') then raise exception 'Accès comptable requis'; end if;
  if length(trim(coalesce(p_note,''))) not between 5 and 1000 then raise exception 'Une note de contrôle est requise'; end if;
  select jsonb_agg(to_jsonb(r) order by r.account) into frozen from reconcile_fixed_assets() r;
  if frozen is null then raise exception 'Aucun solde à archiver'; end if;
  insert into asset_reconciliation_snapshots(clinic_id,balances,note,recorded_by)
  values(c,frozen,trim(p_note),auth.uid()) returning id into result;
  return result;
end $$;
revoke all on function public.save_asset_reconciliation(text) from public,anon;
grant execute on function public.save_asset_reconciliation(text) to authenticated;
create trigger asset_reconciliation_snapshot_audit after insert on public.asset_reconciliation_snapshots
for each row execute function public.trg_audit();
