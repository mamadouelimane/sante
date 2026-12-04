-- PRO16 : contrats d'objectifs et de moyens par service (annuels) : objectifs pondérés par axe, cibles,
-- relevés trimestriels (saisis ou calculés depuis l'activité du service), moyens accordés, double signature
-- (chef de service, direction), revue à mi-parcours et évaluation finale. Cibles de la démo indicatives.

create table if not exists service_contracts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  department_id uuid not null references departments(id) on delete cascade,
  year integer not null check (year between 2020 and 2100),
  status text not null default 'brouillon' check (status in ('brouillon', 'signe', 'evalue')),
  means text,
  head_signed_by uuid references profiles(id), head_signed_at timestamptz,
  director_signed_by uuid references profiles(id), director_signed_at timestamptz,
  midyear_review text, midyear_at timestamptz,
  final_comment text, final_score integer check (final_score between 0 and 200), evaluated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (department_id, year)
);
create table if not exists service_contract_objectives (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  contract_id uuid not null references service_contracts(id) on delete cascade,
  axis text not null check (axis in ('activite', 'qualite', 'finances', 'ressources_humaines', 'patient')),
  label text not null check (length(trim(label)) > 0),
  indicator_key text,
  unit text,
  target numeric not null,
  lower_is_better boolean not null default false,
  cumulative boolean not null default false,
  weight integer not null default 1 check (weight between 1 and 10),
  q1 numeric, q2 numeric, q3 numeric, q4 numeric,
  comment text,
  sort integer not null default 0
);

-- signé, le contrat ne change plus que par ses relevés, la revue et l'évaluation
create or replace function service_contract_objectives_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare st text;
begin
  select status into st from service_contracts where id = coalesce(new.contract_id, old.contract_id);
  if st = 'evalue' then raise exception 'Contrat évalué : il ne peut plus être modifié.'; end if;
  if st = 'signe' and (tg_op <> 'UPDATE' or new.label <> old.label or new.target <> old.target or new.weight <> old.weight or new.cumulative <> old.cumulative or new.axis <> old.axis or new.lower_is_better <> old.lower_is_better) then
    raise exception 'Contrat signé : les objectifs et leurs cibles ne peuvent plus être modifiés.';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists service_contract_objectives_guard on service_contract_objectives;
create trigger service_contract_objectives_guard before insert or update or delete on service_contract_objectives for each row execute function service_contract_objectives_guard();

create or replace function service_contracts_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'evalue' then raise exception 'Contrat évalué : il ne peut plus être modifié.'; end if;
  if old.status = 'signe' and new.means is distinct from old.means then raise exception 'Contrat signé : les moyens accordés ne peuvent plus être modifiés.'; end if;
  if new.head_signed_at is not null and new.director_signed_at is not null and new.status = 'brouillon' then new.status := 'signe'; end if;
  if new.status = 'evalue' and old.status <> 'evalue' then
    if old.status <> 'signe' then raise exception 'Seul un contrat signé peut être évalué.'; end if;
    new.evaluated_at := now();
  end if;
  return new;
end $$;
drop trigger if exists service_contracts_guard on service_contracts;
create trigger service_contracts_guard before update on service_contracts for each row execute function service_contracts_guard();

alter table service_contracts enable row level security;
alter table service_contract_objectives enable row level security;
drop policy if exists service_contracts_read on service_contracts;
create policy service_contracts_read on service_contracts for select to authenticated using (clinic_id = (select current_clinic_id()) and (has_role('admin', 'direction', 'comptable')
  or exists (select 1 from departments d where d.id = department_id and auth.uid() in (d.head_id, d.nurse_manager_id))));
drop policy if exists service_contracts_write on service_contracts;
create policy service_contracts_write on service_contracts for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction')) with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
drop policy if exists service_contract_objectives_read on service_contract_objectives;
create policy service_contract_objectives_read on service_contract_objectives for select to authenticated using (exists (select 1 from service_contracts c where c.id = contract_id));
drop policy if exists service_contract_objectives_write on service_contract_objectives;
create policy service_contract_objectives_write on service_contract_objectives for all to authenticated using (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction')) with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'direction'));
grant select, insert, update, delete on service_contracts, service_contract_objectives to authenticated, service_role;

-- le chef de service signe son contrat ; il renseigne aussi les relevés trimestriels de ses objectifs
create or replace function sign_service_contract(p_id uuid) returns text language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select sc.*, d.head_id into c from service_contracts sc join departments d on d.id = sc.department_id where sc.id = p_id and sc.clinic_id = current_clinic_id();
  if not found then raise exception 'Contrat introuvable'; end if;
  if c.status <> 'brouillon' then raise exception 'Ce contrat est déjà signé.'; end if;
  if not exists (select 1 from service_contract_objectives where contract_id = p_id) then raise exception 'Le contrat ne contient aucun objectif.'; end if;
  if (select sum(weight) from service_contract_objectives where contract_id = p_id) is null then raise exception 'Objectifs incomplets.'; end if;
  if auth.uid() = c.head_id and c.head_signed_at is null then
    update service_contracts set head_signed_by = auth.uid(), head_signed_at = now() where id = p_id; return 'chef';
  elsif has_role('admin', 'direction') and c.director_signed_at is null and auth.uid() is distinct from c.head_id then
    update service_contracts set director_signed_by = auth.uid(), director_signed_at = now() where id = p_id; return 'direction';
  end if;
  raise exception 'Vous n''êtes pas signataire de ce contrat, ou vous l''avez déjà signé.';
end $$;
revoke execute on function sign_service_contract(uuid) from public, anon;
grant execute on function sign_service_contract(uuid) to authenticated;

create or replace function record_objective_quarter(p_objective uuid, p_quarter integer, p_value numeric) returns void language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select sc.status, sc.clinic_id, d.head_id, d.nurse_manager_id into c from service_contract_objectives o join service_contracts sc on sc.id = o.contract_id join departments d on d.id = sc.department_id where o.id = p_objective;
  if not found or c.clinic_id <> current_clinic_id() then raise exception 'Objectif introuvable'; end if;
  if not (has_role('admin', 'direction') or auth.uid() in (c.head_id, c.nurse_manager_id)) then raise exception 'Droits insuffisants'; end if;
  if c.status <> 'signe' then raise exception 'Les relevés se font sur un contrat signé et non encore évalué.'; end if;
  if p_quarter not between 1 and 4 then raise exception 'Trimestre invalide'; end if;
  execute format('update service_contract_objectives set q%s = $1 where id = $2', p_quarter) using p_value, p_objective;
end $$;
revoke execute on function record_objective_quarter(uuid, integer, numeric) from public, anon;
grant execute on function record_objective_quarter(uuid, integer, numeric) to authenticated;

create or replace function seed_demo_contracts(p_clinic uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare d record; c uuid; n integer := 0; y integer := extract(year from current_date)::int; v_dir uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then return 0; end if;
  if exists (select 1 from service_contracts where clinic_id = p_clinic) then return 0; end if;
  select id into v_dir from profiles where clinic_id = p_clinic and role = 'direction' limit 1;
  for d in select id, name, head_id from departments where clinic_id = p_clinic and active and kind <> 'administration' order by sort, name limit 3 loop
    n := n + 1;
    insert into service_contracts(clinic_id, department_id, year, means, head_signed_by, head_signed_at, director_signed_by, director_signed_at, midyear_review, midyear_at)
      values (p_clinic, d.id, y, 'Recrutement d''un(e) infirmier(e) ; renouvellement d''un moniteur multiparamétrique (moyens indicatifs de démonstration)',
        case when n < 3 then d.head_id end, case when n < 3 then now() - interval '300 days' end, case when n < 3 then v_dir end, case when n < 3 then now() - interval '299 days' end,
        case when n = 1 then 'Activité conforme ; délai d''attente à améliorer (démonstration)' end, case when n = 1 then now() - interval '150 days' end)
      returning id into c;
    insert into service_contract_objectives(clinic_id, contract_id, axis, label, indicator_key, unit, target, lower_is_better, cumulative, weight, q1, q2, q3, sort) values
      (p_clinic, c, 'activite', 'Nombre de consultations dans l''année', 'consultations', 'consultations', 4000 + n * 500, false, true, 3, case when n < 3 then 950 end, case when n < 3 then 1020 end, case when n < 3 then 990 end, 1),
      (p_clinic, c, 'activite', 'Durée moyenne de séjour', 'dms', 'jours', 5, true, false, 2, case when n < 3 then 5.4 end, case when n < 3 then 5.1 end, case when n < 3 then 4.8 end, 2),
      (p_clinic, c, 'qualite', 'Taux de dossiers de sortie complets', null, '%', 90, false, false, 2, case when n < 3 then 78 end, case when n < 3 then 84 end, case when n < 3 then 88 end, 3),
      (p_clinic, c, 'patient', 'Satisfaction des patients (note sur 5)', null, '/5', 4, false, false, 1, case when n < 3 then 3.8 end, case when n < 3 then 4.0 end, case when n < 3 then 4.1 end, 4),
      (p_clinic, c, 'finances', 'Chiffre d''affaires facturé', 'facture', 'FCFA', 60000000 + n * 10000000, false, true, 2, case when n < 3 then 14000000 end, case when n < 3 then 15500000 end, case when n < 3 then 16000000 end, 5);
    if n < 3 then update service_contracts set status = 'signe' where id = c; end if;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_contracts(uuid) from public, anon, authenticated;
grant execute on function seed_demo_contracts(uuid) to service_role;
select seed_demo_contracts(id) from clinics where is_demo;
