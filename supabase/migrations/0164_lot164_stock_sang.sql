-- Lot 164 : banque de sang — seuils d'alerte du stock par produit et par groupe (fixés par l'établissement, aucun par défaut),
-- retrait groupé des poches périmées. Rejouable.
create table if not exists blood_stock_thresholds (
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  product text not null check (product in ('ST', 'CGR', 'PFC', 'CP')),
  blood_group text not null check (blood_group in ('O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-')),
  min_units integer not null check (min_units between 0 and 500),
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (clinic_id, product, blood_group)
);
alter table blood_stock_thresholds enable row level security;
drop policy if exists blood_thresholds_select on blood_stock_thresholds;
drop policy if exists blood_thresholds_write on blood_stock_thresholds;
create policy blood_thresholds_select on blood_stock_thresholds for select using (clinic_id = (select current_clinic_id()));
create policy blood_thresholds_write on blood_stock_thresholds for all using (clinic_id = (select current_clinic_id()) and has_role('admin','labo'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','labo'));
grant select, insert, update, delete on blood_stock_thresholds to authenticated;
grant all on blood_stock_thresholds to service_role;

-- Toutes les poches disponibles dont la date de péremption est passée passent « périmées » (motif tracé)
create or replace function expire_blood_units() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  update blood_units set status = 'perime', destruction_reason = 'Péremption', status_at = now()
   where clinic_id = (select current_clinic_id()) and status = 'disponible' and expiry < current_date;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function expire_blood_units() from public, anon;
grant execute on function expire_blood_units() to authenticated;
