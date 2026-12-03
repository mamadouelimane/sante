-- Lot 158 : urgences — plan des box en temps réel (box par zone, affectation, motif d'attente) et circuit court.
-- Rejouable. er_visits n'est pas protégée par le registre d'intégrité.

create table if not exists er_boxes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) between 1 and 40),
  zone text not null default 'box' check (zone in ('dechocage', 'box', 'brancard', 'circuit_court', 'observation', 'autre')),
  sort integer not null default 0,
  active boolean not null default true,
  unique (clinic_id, name)
);
alter table er_boxes enable row level security;
drop policy if exists er_boxes_select on er_boxes;
drop policy if exists er_boxes_write on er_boxes;
create policy er_boxes_select on er_boxes for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','accueil','direction'));
create policy er_boxes_write on er_boxes for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'));
grant select, insert, update on er_boxes to authenticated;
revoke all on er_boxes from anon;
grant all on er_boxes to service_role;

alter table er_visits add column if not exists box_id uuid references er_boxes(id) on delete set null;
alter table er_visits add column if not exists waiting_for text check (waiting_for in ('examen', 'resultat', 'avis', 'lit', 'transport'));
alter table er_visits add column if not exists waiting_since timestamptz;
alter table er_visits add column if not exists fast_track boolean not null default false;
create unique index if not exists er_visits_box_busy on er_visits (box_id) where box_id is not null and status <> 'sorti';

-- un patient sorti libère son box ; le motif d'attente est daté
create or replace function er_visits_box() returns trigger language plpgsql as $$
begin
  if new.status = 'sorti' then new.box_id := null; new.waiting_for := null; new.waiting_since := null; end if;
  if new.waiting_for is distinct from old.waiting_for then new.waiting_since := case when new.waiting_for is null then null else now() end; end if;
  if new.box_id is not null and new.box_id is distinct from old.box_id then
    new.box := (select name from er_boxes where id = new.box_id);
  end if;
  return new;
end $$;
drop trigger if exists er_visits_box on er_visits;
create trigger er_visits_box before update on er_visits for each row execute function er_visits_box();

-- établissements de démonstration : box repris des noms déjà utilisés, plus deux places de circuit court
insert into er_boxes (clinic_id, name, zone, sort)
select distinct v.clinic_id, trim(v.box), case when v.box ilike '%choc%' then 'dechocage' else 'box' end, 0
from er_visits v join clinics c on c.id = v.clinic_id where c.is_demo and coalesce(trim(v.box), '') <> ''
on conflict (clinic_id, name) do nothing;
insert into er_boxes (clinic_id, name, zone, sort)
select c.id, x.n, 'circuit_court', 50 from clinics c, (values ('Circuit court 1'), ('Circuit court 2')) x(n) where c.is_demo
on conflict (clinic_id, name) do nothing;
