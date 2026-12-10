create table public.service_publications (
  id uuid not null unique default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  slug text not null check (length(slug) <= 150 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(btrim(name)) between 2 and 140),
  description text not null check (length(btrim(description)) between 3 and 1200),
  services text[] not null default '{}' check (cardinality(services) <= 20),
  diagnostics text[] not null default '{}' check (cardinality(diagnostics) <= 20),
  hours text check (length(hours) <= 1000),
  head text check (length(head) <= 160),
  location text check (length(location) <= 200),
  contact text check (length(contact) <= 180),
  professional_mission text check (length(professional_mission) <= 1200),
  department_code text check (length(department_code) <= 40),
  published boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, slug)
);

alter table public.service_publications enable row level security;
revoke all on public.service_publications from public, anon, authenticated;
grant select, insert, update on public.service_publications to authenticated;

create policy service_publications_manage on public.service_publications
  for all to authenticated
  using (clinic_id = (select public.current_clinic_id()) and public.has_role('admin','direction'))
  with check (clinic_id = (select public.current_clinic_id()) and public.has_role('admin','direction'));

create trigger service_publications_audit
after insert or update on public.service_publications
for each row execute function public.trg_audit();

create function public.hospital_service_catalog(p_slug text default null)
returns table (
  slug text, name text, description text, services text[], diagnostics text[],
  hours text, head text, location text, contact text, updated_at timestamptz
)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select s.slug, s.name, s.description, s.services, s.diagnostics, s.hours,
         s.head, s.location, s.contact, s.updated_at
  from public.service_publications s
  join public.clinics c on c.id = s.clinic_id
  where c.is_demo and c.name = 'Hôpital de démonstration Gravity Santé'
    and c.suspended_at is null
    and s.published and (p_slug is null or s.slug = p_slug)
  order by s.name, s.slug
$$;

create function public.hospital_service_landing(p_slug text)
returns table (mission text, department_code text)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select s.professional_mission, s.department_code
  from public.service_publications s
  join public.clinics c on c.id = s.clinic_id
  where c.is_demo and c.name = 'Hôpital de démonstration Gravity Santé'
    and c.suspended_at is null
    and s.published and s.slug = p_slug
$$;

revoke all on function public.hospital_service_catalog(text), public.hospital_service_landing(text) from public;
grant execute on function public.hospital_service_catalog(text), public.hospital_service_landing(text) to anon, authenticated;
