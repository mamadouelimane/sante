alter table public.uhcd_expected_exams
  add column lab_order_id uuid references public.lab_orders(id),
  add column imaging_order_id uuid references public.imaging_orders(id),
  add constraint uhcd_one_diagnostic_order check(num_nonnulls(lab_order_id,imaging_order_id)<=1);
create index uhcd_expected_exams_lab_order on public.uhcd_expected_exams(lab_order_id) where lab_order_id is not null;
create index uhcd_expected_exams_image_order on public.uhcd_expected_exams(imaging_order_id) where imaging_order_id is not null;

create function public.list_uhcd_diagnostic_orders(p_observations uuid[])
returns table(observation_id uuid, channel text, order_id uuid, label text, status text)
language sql stable security invoker set search_path=public as $$
  with scope as (
    select o.id,o.clinic_id,o.started_at,e.patient_id from er_observations o join er_visits e on e.id=o.er_visit_id
    join er_observation_plans p on p.observation_id=o.id
    where o.id=any(p_observations) and o.ended_at is null and o.clinic_id=current_clinic_id()
  )
  select s.id,'labo',l.id,coalesce((select string_agg(i.test_name,', ' order by i.test_name)
    from lab_order_items i where i.order_id=l.id),'Analyses de laboratoire'),l.status
    from scope s join lab_orders l on l.clinic_id=s.clinic_id and l.patient_id=s.patient_id and l.created_at>=s.started_at
    where l.status<>'annulee'
  union all
  select s.id,'imagerie',m.id,m.exam_name,m.status
    from scope s join imaging_orders m on m.clinic_id=s.clinic_id and m.patient_id=s.patient_id and m.created_at>=s.started_at
    where m.status<>'annulee';
$$;

create function public.link_uhcd_diagnostic_exam(p_observation uuid,p_exam uuid,p_channel text,p_order uuid)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id(); patient uuid; since timestamptz; diagnostic_status text;
begin
  if scope is null or not has_role('admin','medecin','infirmier') then raise exception 'Accès soins requis.'; end if;
  select v.patient_id,o.started_at into patient,since from er_observations o join er_visits v on v.id=o.er_visit_id
    where o.id=p_observation and o.clinic_id=scope and v.clinic_id=scope and o.ended_at is null and v.status='observation'
      and (staff_scope_wards() is null or patient_in_scope(v.patient_id)) for update of o;
  if not found then raise exception 'Observation inaccessible ou terminée.'; end if;
  if p_channel='labo' then
    select status into diagnostic_status from lab_orders where id=p_order and clinic_id=scope and patient_id=patient and created_at>=since for update;
  elsif p_channel='imagerie' then
    select status into diagnostic_status from imaging_orders where id=p_order and clinic_id=scope and patient_id=patient and created_at>=since for update;
  end if;
  if diagnostic_status is null or diagnostic_status='annulee' then raise exception 'Prescription indisponible pour cette observation.'; end if;
  update uhcd_expected_exams set
    lab_order_id=case when p_channel='labo' then p_order end,
    imaging_order_id=case when p_channel='imagerie' then p_order end,
    status=case when diagnostic_status='validee' then 'resultat_recu' else 'attendu' end,
    completed_at=case when diagnostic_status='validee' then now() end
    where observation_id=p_observation and id=p_exam and status='attendu' and lab_order_id is null and imaging_order_id is null;
  if not found then raise exception 'Examen déjà traité ou déjà relié.'; end if;
end $$;

create function public.sync_uhcd_diagnostic_result() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  update uhcd_expected_exams x
    set status=case when new.status='validee' then 'resultat_recu' else 'annule' end,
      completed_at=now(),completed_by=auth.uid(),
      note=case when new.status='annulee' then 'Prescription annulée par le service diagnostique.' end
    from er_observations o join er_visits v on v.id=o.er_visit_id
    where o.id=x.observation_id and o.clinic_id=new.clinic_id and v.patient_id=new.patient_id
      and x.status='attendu'
      and ((tg_table_name='lab_orders' and x.lab_order_id=new.id)
        or (tg_table_name='imaging_orders' and x.imaging_order_id=new.id));
  return new;
end $$;
create trigger uhcd_lab_result after update of status on public.lab_orders
  for each row when (new.status is distinct from old.status and new.status in ('validee','annulee'))
  execute function public.sync_uhcd_diagnostic_result();
create trigger uhcd_imaging_result after update of status on public.imaging_orders
  for each row when (new.status is distinct from old.status and new.status in ('validee','annulee'))
  execute function public.sync_uhcd_diagnostic_result();

revoke all on function public.sync_uhcd_diagnostic_result() from public,anon,authenticated;
revoke all on function public.list_uhcd_diagnostic_orders(uuid[]), public.link_uhcd_diagnostic_exam(uuid,uuid,text,uuid) from public,anon;
grant execute on function public.list_uhcd_diagnostic_orders(uuid[]), public.link_uhcd_diagnostic_exam(uuid,uuid,text,uuid) to authenticated;

create or replace function public.manage_uhcd_expected_exam(p_observation uuid,p_exam uuid,p_value text,p_note text)
returns void language plpgsql security definer set search_path=public as $$
declare scope uuid := current_clinic_id(); value text := btrim(p_value); detail text := nullif(btrim(p_note),'');
begin
  if scope is null or not has_role('admin','medecin','infirmier') then raise exception 'Accès soins requis.'; end if;
  perform 1 from er_observations o join er_visits e on e.id=o.er_visit_id
    join er_observation_plans p on p.observation_id=o.id
    where o.id=p_observation and o.clinic_id=scope and o.ended_at is null and e.status='observation'
      and (staff_scope_wards() is null or patient_in_scope(e.patient_id)) for update of o;
  if not found then raise exception 'Plan d’observation actif introuvable.'; end if;
  if p_exam is null then
    if coalesce(char_length(value),0) not between 3 and 200 then raise exception 'Indiquez le nom de l’examen.'; end if;
    if exists(select 1 from uhcd_expected_exams where observation_id=p_observation and status='attendu' and lower(label)=lower(value)) then
      raise exception 'Cet examen est déjà attendu.';
    end if;
    insert into uhcd_expected_exams(observation_id,label,created_by) values(p_observation,value,auth.uid());
  else
    if value is null or value not in ('resultat_recu','annule') or char_length(detail)>500
      or (value='annule' and coalesce(char_length(detail),0)<3) then
      raise exception 'Sélectionnez un état et motivez toute annulation.';
    end if;
    update uhcd_expected_exams set status=value,note=detail,completed_by=auth.uid(),completed_at=now()
      where observation_id=p_observation and id=p_exam and status='attendu' and lab_order_id is null and imaging_order_id is null;
    if not found then raise exception 'Cet examen a déjà été traité ou est introuvable.'; end if;
  end if;
end $$;
