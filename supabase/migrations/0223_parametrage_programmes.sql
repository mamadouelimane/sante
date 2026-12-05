-- Paramétrage des programmes de soins : chaque service crée ses propres programmes, modifie ceux qui sont fournis,
-- les retire de son espace ou les rétablit. Une ligne remplace, pour l'établissement, le programme fourni de même clé.

create table if not exists care_program_defs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  key text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  kind text not null check (kind in ('suivi', 'parcours', 'depistage')),
  title text not null check (length(trim(title)) between 3 and 120),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  services text[] not null default '{}',
  active boolean not null default true,
  builtin boolean not null default false,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_by uuid references profiles(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (clinic_id, key)
);

-- le type d'un programme ne change pas une fois des patients inscrits
create or replace function care_program_defs_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' and new.kind <> old.kind then raise exception 'Le type d''un programme ne se change pas'; end if;
  if tg_op = 'UPDATE' and new.key <> old.key then raise exception 'La clé d''un programme ne se change pas'; end if;
  return new;
end $$;
drop trigger if exists care_program_defs_before on care_program_defs;
create trigger care_program_defs_before before insert or update on care_program_defs for each row execute function care_program_defs_before();

alter table care_program_defs enable row level security;
drop policy if exists care_program_defs_select on care_program_defs;
drop policy if exists care_program_defs_write on care_program_defs;
create policy care_program_defs_select on care_program_defs for select using (clinic_id = (select current_clinic_id()));
create policy care_program_defs_write on care_program_defs for all using (clinic_id = (select current_clinic_id()) and has_role('admin', 'medecin'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin', 'medecin'));
grant select, insert, update, delete on care_program_defs to authenticated;
grant all on care_program_defs to service_role;
