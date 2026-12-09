begin;

insert into clinics (id, name) values
  ('00994202-0000-4000-8000-000000000001', 'Recette immobilisations A'),
  ('00994202-0000-4000-8000-000000000002', 'Recette immobilisations B');
insert into auth.users (id, email) values
  ('00994202-0000-4000-8000-000000000011', 'actifs-a@example.invalid'),
  ('00994202-0000-4000-8000-000000000012', 'actifs-b@example.invalid');
insert into profiles (id, clinic_id, full_name, role) values
  ('00994202-0000-4000-8000-000000000011', '00994202-0000-4000-8000-000000000001', 'Comptable A', 'comptable'),
  ('00994202-0000-4000-8000-000000000012', '00994202-0000-4000-8000-000000000002', 'Comptable B', 'comptable');
insert into fixed_assets (
  id, clinic_id, number, label, account, dep_account, acquired_on, in_service_on,
  cost, lifetime_months, acquisition_booked
) values (
  '00994202-0000-4000-8000-000000000021', '00994202-0000-4000-8000-000000000001',
  'RECETTE-IMM-001', 'Actif fictif', '2341', '2834', current_date, current_date, 100000, 60, true
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00994202-0000-4000-8000-000000000011', true);
select set_config('recette.asset_snapshot', save_asset_reconciliation('Recette rapprochement')::text, true);

reset role;
update fixed_assets set cost = 120000 where id = '00994202-0000-4000-8000-000000000021';

set local role authenticated;
do $$
begin
  if (select register_balance from reconcile_fixed_assets() where account = '2341') is distinct from 120000 then
    raise exception 'Le rapprochement courant ne reflète pas la modification du registre';
  end if;
  if (select (b->>'register_balance')::bigint
      from asset_reconciliation_snapshots s cross join lateral jsonb_array_elements(s.balances) b
      where s.id = current_setting('recette.asset_snapshot')::uuid and b->>'account' = '2341')
    is distinct from 100000 then
    raise exception 'Le solde archivé du registre a changé ou est inaccessible';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '00994202-0000-4000-8000-000000000012', true);
do $$
begin
  if exists (select from asset_reconciliation_snapshots where id = current_setting('recette.asset_snapshot')::uuid)
    or exists (select from reconcile_fixed_assets() where register_balance <> 0) then
    raise exception 'Un autre établissement peut accéder aux soldes du registre';
  end if;
end $$;

rollback;
