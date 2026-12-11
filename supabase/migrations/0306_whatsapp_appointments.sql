create table public.whatsapp_first_visits (
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  department_id uuid references public.departments(id) on delete set null,
  state text not null check (state in ('select','consent','complete','stop')),
  last_message text not null,
  request_id uuid references public.first_visit_requests(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (clinic_id, phone)
);
alter table public.whatsapp_first_visits enable row level security;
revoke all on public.whatsapp_first_visits from public, anon, authenticated;
grant select, insert, update on public.whatsapp_first_visits to service_role;

alter table public.first_visit_requests add column whatsapp_consent_at timestamptz;

create function public.whatsapp_first_visit_step(
  p_clinic uuid, p_phone text, p_message text, p_action text, p_department uuid
) returns text language plpgsql security definer set search_path = public as $$
declare
  w whatsapp_first_visits%rowtype;
  d departments%rowtype;
  chosen text;
  r uuid;
begin
  if not exists (select 1 from clinics where id = p_clinic and suspended_at is null and whatsapp_phone_id is not null)
     or p_phone is null or p_phone !~ '^\+[1-9][0-9]{7,14}$' or p_message is null or length(p_message) not between 1 and 255 then
    raise exception 'Canal non valide';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_clinic::text || p_phone, 0));
  select * into w from whatsapp_first_visits where clinic_id = p_clinic and phone = p_phone;
  if w.last_message = p_message then return 'duplicate'; end if;
  if p_action = 'stop' then
    insert into whatsapp_first_visits(clinic_id, phone, state, last_message) values(p_clinic,p_phone,'stop',p_message)
    on conflict (clinic_id,phone) do update set state='stop', last_message=p_message, updated_at=now();
    update first_visit_requests set whatsapp_consent_at = null where clinic_id=p_clinic and phone=p_phone and whatsapp_consent_at is not null;
    return 'stopped';
  end if;
  if p_action = 'confirm' then
    if w.state is distinct from 'consent' or w.updated_at < now() - interval '24 hours' then return 'expired'; end if;
    select * into d from departments where id = w.department_id and clinic_id = p_clinic and active;
    chosen := coalesce(d.name,'Accueil central');
    select id into r from first_visit_requests where clinic_id=p_clinic and phone=p_phone
      and department_id is not distinct from d.id and status in ('pending','retry','reached')
      and (d.id is not null or service_label = chosen) order by created_at desc limit 1;
    if r is null then
      if (select count(*) from first_visit_requests where clinic_id=p_clinic and phone=p_phone and created_at > now()-interval '24 hours') >= 4 then
        return 'limit';
      end if;
      insert into first_visit_requests(clinic_id, department_id, service_label, phone, availability, whatsapp_consent_at)
        values(p_clinic,d.id,chosen,p_phone,'any',now()) returning id into r;
    else
      update first_visit_requests set whatsapp_consent_at=now() where id=r;
    end if;
    update whatsapp_first_visits set state='complete', last_message=p_message, request_id=r, updated_at=now()
      where clinic_id=p_clinic and phone=p_phone;
    return 'received';
  end if;
  if p_action not in ('select','consent') or p_action is null then raise exception 'Étape inconnue'; end if;
  if p_department is not null then
    select * into strict d from departments where id=p_department and clinic_id=p_clinic and active;
  end if;
  insert into whatsapp_first_visits(clinic_id,phone,department_id,state,last_message)
    values(p_clinic,p_phone,d.id,p_action,p_message)
    on conflict (clinic_id,phone) do update set department_id=d.id,state=p_action,last_message=p_message,updated_at=now();
  return p_action;
end $$;
revoke all on function public.whatsapp_first_visit_step(uuid,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.whatsapp_first_visit_step(uuid,text,text,text,uuid) to service_role;

alter table public.outbound_messages drop constraint outbound_messages_kind_check;
alter table public.outbound_messages add constraint outbound_messages_kind_check check (kind in
  ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance', 'messagerie',
   'rappel_vaccin', 'rappel_cpn', 'rappel_suivi', 'resultat', 'reclamation', 'echeance', 'releve', 'tour', 'confirmation_rdv'));

create function public.queue_whatsapp_confirmation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.appointment_id is not null and old.appointment_id is null and new.whatsapp_consent_at is not null then
    insert into outbound_messages(clinic_id,patient_id,appointment_id,kind,channel,to_phone,body)
    select new.clinic_id,a.patient_id,a.id,'confirmation_rdv','whatsapp',new.phone,'Confirmation de rendez-vous'
    from appointments a where a.id=new.appointment_id
    on conflict (appointment_id,kind) where appointment_id is not null do update
      set to_phone = excluded.to_phone, channel = 'whatsapp'
      where outbound_messages.status = 'a_envoyer' and outbound_messages.attempts = 0;
  end if;
  return new;
end $$;
create trigger queue_whatsapp_first_visit_confirmation after update of appointment_id on public.first_visit_requests
for each row execute function public.queue_whatsapp_confirmation();

create function public.whatsapp_reminder_contact() returns trigger
language plpgsql security definer set search_path = public as $$
declare w first_visit_requests%rowtype;
begin
  if new.kind <> 'rappel_rdv' or new.appointment_id is null then return new; end if;
  select * into w from first_visit_requests where appointment_id = new.appointment_id and clinic_id = new.clinic_id;
  if w.whatsapp_consent_at is not null then new.to_phone := w.phone; end if;
  return new;
end $$;
create trigger whatsapp_reminder_contact before insert on public.outbound_messages
for each row execute function public.whatsapp_reminder_contact();

create function public.queue_known_patient_whatsapp_confirmation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'prevu' or new.start_at <= now() then return new; end if;
  insert into outbound_messages(clinic_id,patient_id,appointment_id,kind,channel,to_phone,body)
  select new.clinic_id,p.id,new.id,'confirmation_rdv','whatsapp',normalize_phone_sn(p.phone),'Confirmation de rendez-vous'
  from patients p join patient_contact_prefs prefs on prefs.patient_id = p.id and prefs.clinic_id = p.clinic_id
  join clinics c on c.id = p.clinic_id
  where p.id = new.patient_id and p.clinic_id = new.clinic_id and c.whatsapp_phone_id is not null
    and prefs.channel = 'whatsapp' and p.deceased_at is null and not p.reminders_opt_out
    and normalize_phone_sn(p.phone) is not null
  on conflict (appointment_id,kind) where appointment_id is not null do nothing;
  return new;
end $$;
create trigger queue_known_patient_whatsapp_confirmation after insert on public.appointments
for each row execute function public.queue_known_patient_whatsapp_confirmation();
