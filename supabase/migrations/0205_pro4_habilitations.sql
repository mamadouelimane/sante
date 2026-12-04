-- Lot PRO4 : diplômes, habilitations (l'inscription à l'Ordre reste dans le registre des professionnels), vaccinations et compétences du personnel, avec
-- échéances et alertes avant expiration. Rejouable.
create table if not exists employee_credentials (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  employee_id uuid not null references employees(id) on delete cascade,
  kind text not null check (kind in ('diplome','ordre','habilitation','competence','vaccination','permis','autre')),
  label text not null check (length(trim(label)) >= 2),
  issuer text,
  reference text,
  obtained_on date,
  expires_on date,
  verified_by uuid references profiles(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (expires_on is null or obtained_on is null or expires_on >= obtained_on)
);
create index if not exists employee_credentials_e on employee_credentials (employee_id);
create index if not exists employee_credentials_exp on employee_credentials (clinic_id, expires_on) where expires_on is not null;
alter table employee_credentials enable row level security;
drop policy if exists employee_credentials_select on employee_credentials;
drop policy if exists employee_credentials_write on employee_credentials;
create policy employee_credentials_select on employee_credentials for select using (clinic_id = (select current_clinic_id()) and (has_role('admin','rh','direction','qualite')
  or exists (select 1 from employees e where e.id = employee_id and e.profile_id = auth.uid())));
create policy employee_credentials_write on employee_credentials for all using (clinic_id = (select current_clinic_id()) and has_role('admin','rh')) with check (clinic_id = (select current_clinic_id()) and has_role('admin','rh'));
grant select, insert, update, delete on employee_credentials to authenticated;
grant all on employee_credentials to service_role;

create or replace function seed_demo_credentials(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare e record; n integer := 0;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from employee_credentials where clinic_id = p_clinic) then return 0; end if;
  for e in select id, job_title, category from employees where clinic_id = p_clinic and status = 'actif' order by hire_date limit 40 loop
    if e.job_title ilike '%médecin%' or e.job_title ilike '%chirurg%' or e.job_title ilike 'Dr%' then
      insert into employee_credentials (clinic_id, employee_id, kind, label, issuer, obtained_on, expires_on) values
        (p_clinic, e.id, 'diplome', 'Doctorat d''État en médecine', 'Université Cheikh Anta Diop', current_date - 3000, null),
        (p_clinic, e.id, 'habilitation', 'Réanimation cardio-pulmonaire avancée', 'Centre de formation (fictif)', current_date - 400, current_date + (case when n % 4 = 0 then 20 else 330 end));
    elsif e.job_title ilike '%infirm%' or e.job_title ilike '%sage%' then
      insert into employee_credentials (clinic_id, employee_id, kind, label, issuer, obtained_on, expires_on) values
        (p_clinic, e.id, 'diplome', 'Diplôme d''État', 'École nationale de développement sanitaire et social', current_date - 2500, null),
        (p_clinic, e.id, 'habilitation', 'Gestes et soins d''urgence', 'Centre de formation (fictif)', current_date - 700, current_date + (case when n % 3 = 0 then -15 else 400 end));
    else
      insert into employee_credentials (clinic_id, employee_id, kind, label, issuer, obtained_on, expires_on) values
        (p_clinic, e.id, 'competence', 'Sécurité incendie (équipier de première intervention)', 'Prestataire incendie (fictif)', current_date - 300, current_date + 60 + n * 10);
    end if;
    insert into employee_credentials (clinic_id, employee_id, kind, label, obtained_on, expires_on) values (p_clinic, e.id, 'vaccination', 'Hépatite B (schéma complet)', current_date - 2000, null);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_credentials(uuid) from public, anon, authenticated;
grant execute on function seed_demo_credentials(uuid) to service_role;
select seed_demo_credentials(id) from clinics where is_demo;
