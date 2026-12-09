create table public.hotel_safety_reviews (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id),
  kitchen_reading_id uuid unique references public.haccp_readings(id),
  wash_cycle_id uuid unique references public.wash_cycles(id),
  action text not null check (length(trim(action)) between 3 and 1000),
  recorded_by uuid not null references public.profiles(id),
  recorded_at timestamptz not null default now(),
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  evidence text check (length(trim(evidence)) between 3 and 1000),
  check ((kitchen_reading_id is not null) <> (wash_cycle_id is not null)),
  check (verified_by is null or verified_by <> recorded_by)
);
alter table public.hotel_safety_reviews enable row level security;
revoke all on public.hotel_safety_reviews from anon,authenticated;
grant select on public.hotel_safety_reviews to authenticated;
create policy hotel_safety_reviews_read on public.hotel_safety_reviews for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','direction','qualite','technique','achats')
);
revoke update, delete on public.haccp_readings, public.wash_cycles from authenticated;

create or replace function public.haccp_readings_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare p haccp_points;
begin
  select * into p from haccp_points where id = new.point_id and clinic_id = new.clinic_id and active;
  if not found then raise exception 'Point de contrôle actif introuvable dans cet établissement'; end if;
  new.compliant := (p.min_c is null or new.value_c >= p.min_c) and (p.max_c is null or new.value_c <= p.max_c);
  if not new.compliant and length(trim(coalesce(new.corrective_action, ''))) < 3 then
    raise exception 'Température hors limites (%) : indiquez l''action corrective', new.value_c;
  end if;
  return new;
end $$;

create function public.record_hotel_safety_review(p_source text,p_id uuid,p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not has_role('admin','technique','qualite') then raise exception 'Accès réservé'; end if;
  if p_source = 'cuisine' and exists (
    select 1 from haccp_readings where id = p_id and clinic_id = c and not compliant
  ) then
    insert into hotel_safety_reviews(clinic_id,kitchen_reading_id,action,recorded_by) values(c,p_id,trim(p_action),auth.uid());
  elsif p_source = 'linge' and exists (
    select 1 from wash_cycles where id = p_id and clinic_id = c and compliant is distinct from true
  ) then
    insert into hotel_safety_reviews(clinic_id,wash_cycle_id,action,recorded_by) values(c,p_id,trim(p_action),auth.uid());
  else raise exception 'Contrôle à traiter introuvable';
  end if;
end $$;

create function public.verify_hotel_safety_review(p_id uuid,p_evidence text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id();
begin
  if c is null or not has_role('admin','qualite') then raise exception 'Accès qualité requis'; end if;
  if p_evidence is null or length(trim(p_evidence)) not between 3 and 1000 then raise exception 'Justificatif requis'; end if;
  update hotel_safety_reviews set verified_by = auth.uid(), verified_at = now(), evidence = trim(p_evidence)
  where id = p_id and clinic_id = c and verified_at is null and recorded_by <> auth.uid();
  if not found then raise exception 'Une action en attente et un second agent sont requis'; end if;
end $$;
revoke all on function public.record_hotel_safety_review(text,uuid,text), public.verify_hotel_safety_review(uuid,text) from public,anon;
grant execute on function public.record_hotel_safety_review(text,uuid,text), public.verify_hotel_safety_review(uuid,text) to authenticated;
