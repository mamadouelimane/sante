-- Lot SUP5 : brancardage (transport interne des patients). Demande par le service, prise en charge et arrivée
-- tracées, délais d'attente et de transport. Rejouable.
create table if not exists porter_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  from_location text not null check (length(trim(from_location)) >= 2),
  to_location text not null check (length(trim(to_location)) >= 2),
  mode text not null default 'fauteuil' check (mode in ('lit','brancard','fauteuil','a_pied')),
  priority text not null default 'normale' check (priority in ('urgente','normale','programmee')),
  scheduled_for timestamptz,
  isolation boolean not null default false,
  oxygen boolean not null default false,
  notes text,
  status text not null default 'demande' check (status in ('demande','prise_en_charge','arrivee','annulee')),
  requested_by uuid references profiles(id) on delete set null default auth.uid(),
  requested_at timestamptz not null default now(),
  porter_id uuid references profiles(id) on delete set null,
  taken_at timestamptz, arrived_at timestamptz,
  cancel_reason text,
  check (priority <> 'programmee' or scheduled_for is not null),
  check (status <> 'annulee' or length(trim(coalesce(cancel_reason, ''))) >= 3)
);
create index if not exists porter_requests_open on porter_requests (clinic_id, status, requested_at);
alter table porter_requests enable row level security;
drop policy if exists porter_requests_rw on porter_requests;
create policy porter_requests_rw on porter_requests for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil','imagerie','labo','technique','direction'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil','imagerie','labo','technique'));
grant select, insert, update on porter_requests to authenticated;
grant all on porter_requests to service_role;

create or replace function porter_requests_flow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if old.status in ('arrivee','annulee') then raise exception 'Transport terminé : il ne peut plus être modifié'; end if;
    if new.status = 'prise_en_charge' and old.status = 'demande' then new.taken_at := now(); new.porter_id := coalesce(new.porter_id, auth.uid()); end if;
    if new.status = 'arrivee' then
      if old.status <> 'prise_en_charge' then raise exception 'Le transport doit d''abord être pris en charge'; end if;
      new.arrived_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists porter_requests_flow on porter_requests;
create trigger porter_requests_flow before update on porter_requests for each row execute function porter_requests_flow();

create or replace function seed_demo_porter(p_clinic uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare p uuid; i integer; t timestamptz; por uuid; n integer := 0;
begin
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Réservé à l''établissement de démonstration'; end if;
  if exists (select 1 from porter_requests where clinic_id = p_clinic) then return 0; end if;
  select id into por from profiles where clinic_id = p_clinic and role = 'infirmier' and active limit 1;
  for i in 1..40 loop
    select patient_id into p from admissions where clinic_id = p_clinic and status = 'en_cours' order by md5(id::text || i) limit 1;
    exit when p is null;
    t := now() - make_interval(days => i / 4, hours => (i * 5) % 9);
    insert into porter_requests (clinic_id, patient_id, from_location, to_location, mode, priority, status, requested_at, porter_id, taken_at, arrived_at, isolation, oxygen)
    values (p_clinic, p, (array['Médecine interne','Chirurgie générale','Pédiatrie','Urgences'])[1 + i % 4], (array['Imagerie','Bloc opératoire','Explorations fonctionnelles','Laboratoire (prélèvement)'])[1 + (i * 3) % 4],
      (array['fauteuil','brancard','lit','a_pied'])[1 + i % 4], case when i % 6 = 0 then 'urgente' else 'normale' end,
      case when i <= 2 then 'demande' else 'arrivee' end, t, case when i > 2 then por end,
      case when i > 2 then t + make_interval(mins => 4 + (i * 7) % 20) end, case when i > 2 then t + make_interval(mins => 12 + (i * 7) % 20 + (i % 5) * 3) end, i % 9 = 0, i % 7 = 0);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function seed_demo_porter(uuid) from public, anon, authenticated;
grant execute on function seed_demo_porter(uuid) to service_role;
select seed_demo_porter(id) from clinics where is_demo;
