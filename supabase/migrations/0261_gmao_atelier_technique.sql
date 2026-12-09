create table public.maintenance_tools (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  code text not null check (length(trim(code)) between 2 and 60),
  name text not null check (length(trim(name)) between 2 and 160),
  serial_number text,
  calibration_due date,
  calibration_reference text,
  status text not null default 'disponible' check (status in ('disponible','indisponible','reforme')),
  unique(clinic_id,code),
  check (calibration_due is null or nullif(trim(calibration_reference),'') is not null)
);
create table public.maintenance_documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  equipment_id uuid not null references public.equipment(id),
  title text not null check (length(trim(title)) between 3 and 180),
  revision text not null check (length(trim(revision)) between 1 and 40),
  pdf_base64 text not null check (length(pdf_base64) between 10 and 2800000),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  recorded_at timestamptz not null default now(),
  unique(equipment_id,title,revision)
);
create table public.maintenance_measurements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default current_clinic_id() references public.clinics(id),
  equipment_id uuid not null references public.equipment(id),
  tool_id uuid not null references public.maintenance_tools(id),
  tool_code text not null,
  calibration_reference text not null,
  label text not null check (length(trim(label)) between 2 and 180),
  unit text not null check (length(trim(unit)) between 1 and 24),
  value numeric(16,5) not null,
  lower_limit numeric(16,5),
  upper_limit numeric(16,5),
  out_of_range boolean generated always as (coalesce(value < lower_limit, false) or coalesce(value > upper_limit, false)) stored,
  recorded_by uuid not null default auth.uid() references public.profiles(id),
  recorded_at timestamptz not null default now(),
  check (lower_limit is not null or upper_limit is not null),
  check (lower_limit is null or upper_limit is null or lower_limit <= upper_limit)
);
alter table public.maintenance_tools enable row level security;
alter table public.maintenance_documents enable row level security;
alter table public.maintenance_measurements enable row level security;
revoke all on public.maintenance_tools,public.maintenance_documents,public.maintenance_measurements from anon,authenticated;
grant select,insert on public.maintenance_tools,public.maintenance_documents,public.maintenance_measurements to authenticated;
create policy tools_read on public.maintenance_tools for select to authenticated using (clinic_id = current_clinic_id() and has_role('admin','technique','direction','qualite'));
create policy tools_add on public.maintenance_tools for insert to authenticated with check (clinic_id = current_clinic_id() and has_role('admin','technique'));
grant update (status,calibration_due,calibration_reference) on public.maintenance_tools to authenticated;
create policy tools_update on public.maintenance_tools for update to authenticated
using (clinic_id = current_clinic_id() and has_role('admin','technique'))
with check (clinic_id = current_clinic_id() and has_role('admin','technique'));
create policy equipment_documents_read on public.maintenance_documents for select to authenticated using (clinic_id = current_clinic_id() and has_role('admin','technique','direction','qualite'));
create policy equipment_documents_add on public.maintenance_documents for insert to authenticated with check (
  clinic_id = current_clinic_id() and recorded_by = auth.uid() and has_role('admin','technique')
  and exists (select 1 from equipment e where e.id = equipment_id and e.clinic_id = current_clinic_id())
);
create policy equipment_measurements_read on public.maintenance_measurements for select to authenticated using (clinic_id = current_clinic_id() and has_role('admin','technique','direction','qualite'));
create policy equipment_measurements_add on public.maintenance_measurements for insert to authenticated with check (
  clinic_id = current_clinic_id() and recorded_by = auth.uid() and has_role('admin','technique')
  and exists (select 1 from equipment e where e.id = equipment_id and e.clinic_id = current_clinic_id())
);
create function public.guard_maintenance_measurement() returns trigger
language plpgsql security definer set search_path = public as $$
declare t maintenance_tools%rowtype;
begin
  select * into t from maintenance_tools where id = new.tool_id and clinic_id = new.clinic_id for share;
  if not found or t.status <> 'disponible' or t.calibration_due is null or t.calibration_due < current_date then
    raise exception 'Instrument disponible avec étalonnage à jour requis';
  end if;
  new.tool_code := t.code;
  new.calibration_reference := t.calibration_reference;
  return new;
end $$;
create trigger guard_maintenance_measurement before insert on public.maintenance_measurements
for each row execute function public.guard_maintenance_measurement();
create trigger maintenance_tools_audit after insert or update on public.maintenance_tools
for each row execute function public.trg_audit();
