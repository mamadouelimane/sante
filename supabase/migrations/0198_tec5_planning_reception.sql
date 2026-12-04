-- Lot TEC5 : réception des travaux par le service demandeur (visa, satisfaction, commentaire). Une réception
-- « non satisfaisante » ouvre un ordre de travail de reprise. Rejouable.
create table if not exists work_order_acceptances (
  work_order_id uuid primary key references work_orders(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  accepted_by uuid references profiles(id) on delete set null default auth.uid(),
  signer_name text not null check (length(trim(signer_name)) >= 2),
  satisfied boolean not null,
  comment text,
  rework_order_id uuid references work_orders(id) on delete set null,
  accepted_at timestamptz not null default now(),
  check (satisfied or length(trim(coalesce(comment, ''))) >= 3)
);
alter table work_order_acceptances enable row level security;
drop policy if exists work_order_acceptances_select on work_order_acceptances;
drop policy if exists work_order_acceptances_insert on work_order_acceptances;
create policy work_order_acceptances_select on work_order_acceptances for select using (clinic_id = (select current_clinic_id()));
create policy work_order_acceptances_insert on work_order_acceptances for insert with check (clinic_id = (select current_clinic_id()) and (has_role('admin','technique')
  or exists (select 1 from work_orders w where w.id = work_order_id and w.reported_by = auth.uid())));
grant select, insert on work_order_acceptances to authenticated;
grant all on work_order_acceptances to service_role;

create or replace function work_order_acceptances_check() returns trigger language plpgsql security definer set search_path = public as $$
declare w work_orders; r uuid;
begin
  select * into w from work_orders where id = new.work_order_id;
  if w.status not in ('termine','cloture') then raise exception 'L''intervention n''est pas terminée'; end if;
  if not new.satisfied then
    insert into work_orders (clinic_id, equipment_id, kind, priority, title, description, equipment_down, location, reported_by)
    values (w.clinic_id, w.equipment_id, 'corrective', 'haute', 'Reprise de ' || w.number || ' : ' || w.title, 'Réception non satisfaisante (' || new.signer_name || ') : ' || new.comment, false, w.location, auth.uid())
    returning id into r;
    new.rework_order_id := r;
  end if;
  return new;
end $$;
drop trigger if exists work_order_acceptances_check on work_order_acceptances;
create trigger work_order_acceptances_check before insert on work_order_acceptances for each row execute function work_order_acceptances_check();
