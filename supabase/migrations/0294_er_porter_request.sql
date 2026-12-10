alter table public.porter_requests add column er_visit_id uuid references public.er_visits(id) on delete set null;
create unique index porter_requests_er_visit_active_idx on public.porter_requests(er_visit_id)
where er_visit_id is not null and status <> 'annulee';

create function public.guard_er_porter_link()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then
      if new.er_visit_id is not null then raise exception 'Utilisez la demande de brancardage des urgences'; end if;
    elsif (new.er_visit_id is distinct from old.er_visit_id)
      or (old.er_visit_id is not null and (old.clinic_id,old.patient_id) is distinct from (new.clinic_id,new.patient_id)) then
      raise exception 'Lien avec le passage protégé';
    end if;
  end if;
  return new;
end $$;
create trigger guard_er_porter_link before insert or update on public.porter_requests
for each row execute function public.guard_er_porter_link();

create function public.request_er_porter(p_visit uuid,p_mode text,p_priority text,p_isolation boolean,p_oxygen boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  e er_visits;
  a admissions;
  destination text;
  result uuid;
begin
  if c is null or not coalesce(has_role('admin','medecin','infirmier'),false) then raise exception 'Accès soins requis'; end if;
  select * into e from er_visits where id=p_visit and clinic_id=c
    and ward_handoff_started_at is not null and ward_handoff_received_at is null for update;
  if not found then raise exception 'Transfert vers une unité indisponible'; end if;
  if staff_scope_wards() is not null and not coalesce(patient_in_scope(e.patient_id), false)
    and e.doctor_id is distinct from auth.uid() then raise exception 'Passage hors de votre périmètre'; end if;
  select * into a from admissions where id=e.admission_id and clinic_id=c
    and patient_id=e.patient_id and status='en_cours' and bed_id is not null;
  if not found then raise exception 'Attribuez un lit avant de demander le transport'; end if;
  select concat(w.name,' · lit ',concat_ws('-',b.room,b.number)) into destination
    from wards w join beds b on b.ward_id=w.id and b.clinic_id=w.clinic_id
    where w.id=a.ward_id and w.clinic_id=c and b.id=a.bed_id;
  if destination is null then raise exception 'Destination de transport introuvable'; end if;
  insert into porter_requests(clinic_id,patient_id,er_visit_id,from_location,to_location,mode,priority,isolation,oxygen,requested_by)
  values(c,e.patient_id,e.id,concat_ws(' · ','Urgences',nullif(trim(e.box),'')),destination,
    p_mode,p_priority,coalesce(p_isolation,false),coalesce(p_oxygen,false),auth.uid())
  returning id into result;
  return result;
exception when unique_violation then raise exception 'Un transport existe déjà pour ce passage';
end $$;
revoke all on function public.request_er_porter(uuid,text,text,boolean,boolean) from public,anon;
grant execute on function public.request_er_porter(uuid,text,text,boolean,boolean) to authenticated;
