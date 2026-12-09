create table public.pacu_handovers (
  surgery_id uuid primary key references public.surgeries(id) on delete cascade,
  clinic_id uuid not null references public.clinics(id),
  received_by uuid references public.profiles(id) on delete set null,
  received_at timestamptz not null default now(),
  note text not null check (length(trim(note)) between 3 and 1000)
);
alter table public.pacu_handovers enable row level security;
revoke all on public.pacu_handovers from public,anon,authenticated;
grant select on public.pacu_handovers to authenticated;
create policy pacu_handover_read on public.pacu_handovers for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  and exists(select 1 from surgeries s where s.id = surgery_id and s.clinic_id = pacu_handovers.clinic_id)
);
create trigger pacu_handover_audit after insert on public.pacu_handovers
for each row execute function public.trg_audit();

create function public.receive_pacu_handover(p_surgery uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  procedure_row surgeries;
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'), false) then
    raise exception 'Accès à la salle de réveil requis';
  end if;
  if length(trim(coalesce(p_note, ''))) not between 3 and 1000 then
    raise exception 'Documentez la transmission reçue';
  end if;
  select * into procedure_row from surgeries where id = p_surgery and clinic_id = c for update;
  if not found or procedure_row.status = 'annulee' or procedure_row.out_room_at is null
    or procedure_row.pacu_out_at is not null then raise exception 'Intervention indisponible pour la transmission'; end if;
  if staff_scope_wards() is not null and not coalesce(patient_in_scope(procedure_row.patient_id), false) then
    raise exception 'Patient hors de votre périmètre';
  end if;
  insert into pacu_handovers(surgery_id, clinic_id, received_by, note)
  values(p_surgery, c, auth.uid(), trim(p_note))
  on conflict (surgery_id) do nothing;
  if not found then raise exception 'Transmission déjà confirmée'; end if;
  if procedure_row.pacu_in_at is null then
    update surgeries set pacu_in_at = greatest(now(), procedure_row.out_room_at)
    where id = p_surgery and clinic_id = c;
  end if;
end $$;

revoke all on function public.receive_pacu_handover(uuid,text) from public,anon;
grant execute on function public.receive_pacu_handover(uuid,text) to authenticated;
