create table public.maintenance_release_reviews (
  id uuid not null unique default gen_random_uuid(),
  work_order_id uuid primary key references public.work_orders(id),
  clinic_id uuid not null references public.clinics(id),
  equipment_id uuid not null references public.equipment(id),
  parts_snapshot jsonb not null,
  evidence text not null check (length(trim(evidence)) between 5 and 2000),
  submitted_by uuid not null references public.profiles(id),
  submitted_at timestamptz not null default now(),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  check (approved_by is null or approved_by <> submitted_by)
);
alter table public.maintenance_release_reviews enable row level security;
revoke all on public.maintenance_release_reviews from anon,authenticated;
grant select on public.maintenance_release_reviews to authenticated;
create policy maintenance_release_reviews_read on public.maintenance_release_reviews for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','technique','qualite','direction')
);

create function public.maintenance_parts_snapshot(p_order uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(id order by id),'[]') from work_order_parts where work_order_id = p_order
$$;
revoke all on function public.maintenance_parts_snapshot(uuid) from public,anon,authenticated;

create function public.maintenance_release_review(p_order uuid,p_approve boolean,p_evidence text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); w work_orders%rowtype; snapshot jsonb;
begin
  if c is null or not has_role('admin','technique') then raise exception 'Accès maintenance requis'; end if;
  select * into w from work_orders where id = p_order and clinic_id = c
    and status in ('ouvert','pris_en_charge','attente_piece') for update;
  if not found or w.equipment_id is null then raise exception 'Intervention active sur équipement requise'; end if;
  snapshot := maintenance_parts_snapshot(w.id);
  if p_approve then
    update maintenance_release_reviews set approved_by = auth.uid(), approved_at = now()
    where work_order_id = w.id and clinic_id = c and equipment_id = w.equipment_id and parts_snapshot = snapshot
      and submitted_by <> auth.uid() and approved_at is null;
    if not found then raise exception 'Un contrôle à jour et un second agent sont requis'; end if;
  else
    insert into maintenance_release_reviews(work_order_id,clinic_id,equipment_id,parts_snapshot,evidence,submitted_by)
    values(w.id,c,w.equipment_id,snapshot,trim(p_evidence),auth.uid())
    on conflict(work_order_id) do update set equipment_id = excluded.equipment_id,
      parts_snapshot = excluded.parts_snapshot,evidence = excluded.evidence,submitted_by = excluded.submitted_by,
      submitted_at = now(),approved_by = null,approved_at = null;
  end if;
end $$;
revoke all on function public.maintenance_release_review(uuid,boolean,text) from public,anon;
grant execute on function public.maintenance_release_review(uuid,boolean,text) to authenticated;

create function public.guard_maintenance_release() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'termine' and old.status <> 'termine' and new.equipment_outcome = 'en_service'
    and exists (select 1 from equipment e where e.id = new.equipment_id and e.clinic_id = new.clinic_id and e.criticality = 1)
    and not exists (
      select 1 from maintenance_release_reviews r where r.work_order_id = new.id and r.clinic_id = new.clinic_id
        and r.equipment_id = new.equipment_id and r.approved_at is not null and r.parts_snapshot = maintenance_parts_snapshot(new.id)
    ) then raise exception 'Visa de remise en service requis pour cet équipement vital'; end if;
  return new;
end $$;
create trigger guard_maintenance_release before update of status on public.work_orders
for each row execute function public.guard_maintenance_release();
create trigger maintenance_release_review_audit after insert or update on public.maintenance_release_reviews
for each row execute function public.trg_audit();
-- Apply the same verification to an availability change from the asset screen.
create function public.guard_vital_equipment_availability() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.criticality = 1 and old.status in ('en_panne','en_maintenance') and new.status = 'en_service'
    and not exists (
      select 1 from work_orders w join maintenance_release_reviews r on r.work_order_id = w.id
      where w.clinic_id = old.clinic_id and r.clinic_id = old.clinic_id
        and w.equipment_id = old.id and r.equipment_id = old.id
        and w.status = 'termine' and w.equipment_outcome = 'en_service'
        and w.finished_at >= old.status_since
        and r.approved_at is not null and r.parts_snapshot = maintenance_parts_snapshot(w.id)
    ) then raise exception 'Terminez une intervention avec un visa valide pour remettre cet appareil vital en service'; end if;
  return new;
end $$;
create trigger guard_vital_equipment_availability before update of status on public.equipment
for each row execute function public.guard_vital_equipment_availability();
