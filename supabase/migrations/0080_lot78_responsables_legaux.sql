-- Lot 78 : lien mère-enfant et responsables légaux.
-- Un mineur peut avoir un ou plusieurs responsables légaux (mère, père, tuteur), patients de l'établissement ou non.
-- La mère enregistrée à la naissance devient automatiquement responsable légale. Les rappels de rendez-vous d'un
-- enfant sans téléphone partent vers son responsable légal ; l'espace « Ma santé » d'un parent montre ses enfants.

create table if not exists patient_guardians (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  child_id uuid not null references patients(id) on delete cascade,
  guardian_patient_id uuid references patients(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  relation text not null check (relation in ('mere', 'pere', 'tuteur', 'grand_parent', 'autre')),
  phone text,
  nin text check (nin is null or nin ~ '^[0-9]{13,14}$'),
  legal boolean not null default true,
  priority int not null default 1 check (priority between 1 and 9),       -- 1 : premier contact
  notes text,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (guardian_patient_id is null or guardian_patient_id <> child_id)
);
create unique index if not exists patient_guardians_link on patient_guardians(child_id, guardian_patient_id) where guardian_patient_id is not null;
create index if not exists patient_guardians_guardian on patient_guardians(guardian_patient_id);
alter table patient_guardians enable row level security;
drop policy if exists patient_guardians_select on patient_guardians;
create policy patient_guardians_select on patient_guardians for select using (clinic_id = current_clinic_id());
revoke all on patient_guardians from anon;
grant select on patient_guardians to authenticated;
grant all on patient_guardians to service_role;
drop trigger if exists patient_guardians_audit on patient_guardians;
create trigger patient_guardians_audit after insert or update or delete on patient_guardians for each row execute function trg_audit();

-- La mère enregistrée (naissance à la maternité) devient responsable légale.
create or replace function trg_mother_guardian() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.mother_id is not null and (tg_op = 'INSERT' or new.mother_id is distinct from old.mother_id) then
    insert into patient_guardians(clinic_id, child_id, guardian_patient_id, full_name, relation, phone, legal, priority, created_by)
    select new.clinic_id, new.id, m.id, m.first_name || ' ' || m.last_name, 'mere', m.phone, true, 1, auth.uid()
      from patients m where m.id = new.mother_id
    on conflict (child_id, guardian_patient_id) where guardian_patient_id is not null do nothing;
  end if;
  return new;
end $$;
drop trigger if exists patients_mother_guardian on patients;
create trigger patients_mother_guardian after insert or update of mother_id on patients for each row execute function trg_mother_guardian();

-- reprise de l'existant
insert into patient_guardians(clinic_id, child_id, guardian_patient_id, full_name, relation, phone, legal, priority)
select c.clinic_id, c.id, m.id, m.first_name || ' ' || m.last_name, 'mere', m.phone, true, 1
  from patients c join patients m on m.id = c.mother_id
on conflict (child_id, guardian_patient_id) where guardian_patient_id is not null do nothing;

create or replace function is_minor(p_birth date) returns boolean language sql immutable as $$
  select p_birth is not null and p_birth > (current_date - interval '18 years')::date
$$;

-- Téléphone à joindre : celui du patient, sinon (mineur) celui du premier responsable légal.
create or replace function contact_phone(p_patient uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(normalize_phone_sn(p.phone),
           case when is_minor(p.birth_date) then (
             select normalize_phone_sn(coalesce(g.phone, gp.phone)) from patient_guardians g left join patients gp on gp.id = g.guardian_patient_id
              where g.child_id = p.id and g.legal and normalize_phone_sn(coalesce(g.phone, gp.phone)) is not null order by g.priority, g.created_at limit 1) end)
    from patients p where p.id = p_patient
$$;

create or replace function save_guardian(p_child uuid, p_guardian_patient uuid, p_name text, p_relation text, p_phone text, p_nin text, p_legal boolean, p_priority int, p_notes text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid; c patients; g patients;
begin
  if not has_role('admin', 'accueil', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into c from patients where id = p_child and clinic_id = current_clinic_id();
  if c.id is null then raise exception 'Patient introuvable'; end if;
  if p_guardian_patient is not null then
    select * into g from patients where id = p_guardian_patient and clinic_id = current_clinic_id();
    if g.id is null then raise exception 'Responsable introuvable'; end if;
    if g.id = c.id then raise exception 'Un patient ne peut pas être son propre responsable'; end if;
    if is_minor(g.birth_date) then raise exception 'Le responsable légal doit être majeur'; end if;
  end if;
  insert into patient_guardians(clinic_id, child_id, guardian_patient_id, full_name, relation, phone, nin, legal, priority, notes)
  values (c.clinic_id, c.id, g.id, coalesce(nullif(trim(p_name), ''), g.first_name || ' ' || g.last_name), p_relation,
          coalesce(nullif(trim(p_phone), ''), g.phone), nullif(regexp_replace(coalesce(p_nin, ''), '\s', '', 'g'), ''), coalesce(p_legal, true), coalesce(p_priority, 1), nullif(trim(p_notes), ''))
  returning id into v;
  if p_relation = 'mere' and g.id is not null and c.mother_id is null then update patients set mother_id = g.id where id = c.id; end if;
  return v;
exception when unique_violation then raise exception 'Ce responsable est déjà enregistré pour ce patient';
end $$;

create or replace function remove_guardian(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'accueil', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  delete from patient_guardians where id = p_id and clinic_id = current_clinic_id();
  if not found then raise exception 'Responsable introuvable'; end if;
end $$;

-- Rappels : vers le responsable légal si l'enfant n'a pas de téléphone.
create or replace function queue_appointment_reminders(p_clinic uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  -- (dans une fonction security definer, current_user est le propriétaire : seul le rôle du jeton compte ;
  --  sans jeton, l'appel vient d'une console d'administration de la base)
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then
    raise exception 'Réservé à la tâche planifiée';
  end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin','accueil')) then
    raise exception 'Droits insuffisants';
  end if;
  insert into outbound_messages(clinic_id, patient_id, appointment_id, kind, channel, to_phone, body, created_by)
  select a.clinic_id, a.patient_id, a.id, 'rappel_rdv', s.channel, contact_phone(p.id),
    left(replace(replace(replace(replace(replace(replace(s.template,
      '{prenom}', p.first_name),
      '{date}', to_char(a.start_at at time zone 'Africa/Dakar', 'DD/MM/YYYY')),
      '{heure}', to_char(a.start_at at time zone 'Africa/Dakar', 'HH24"h"MI')),
      '{medecin}', coalesce(d.full_name, 'votre médecin')),
      '{etablissement}', c.name),
      '{telephone}', coalesce(c.phone, '')), 640),
    auth.uid()
  from appointments a
  join messaging_settings s on s.clinic_id = a.clinic_id and s.mode <> 'desactive'
  join patients p on p.id = a.patient_id
  join clinics c on c.id = a.clinic_id
  left join profiles d on d.id = a.doctor_id
  where (p_clinic is null or a.clinic_id = p_clinic)
    and a.status = 'prevu' and a.start_at > now() and a.start_at <= now() + make_interval(hours => s.hours_before)
    and not p.reminders_opt_out and p.deceased_at is null and contact_phone(p.id) is not null
  on conflict (appointment_id, kind) where appointment_id is not null do nothing;
  get diagnostics n = row_count;
  -- rendez-vous annulés entre-temps : les rappels pas encore partis sont annulés
  update outbound_messages m set status = 'annule', error = 'Rendez-vous annulé ou déplacé'
    from appointments a where m.appointment_id = a.id and m.status = 'a_envoyer'
      and (a.status <> 'prevu' or a.start_at <= now()) and (p_clinic is null or m.clinic_id = p_clinic);
  return n;
end $$;

revoke all on function save_guardian(uuid, uuid, text, text, text, text, boolean, int, text), remove_guardian(uuid), contact_phone(uuid) from public, anon;
grant execute on function save_guardian(uuid, uuid, text, text, text, text, boolean, int, text), remove_guardian(uuid), contact_phone(uuid) to authenticated, service_role;
