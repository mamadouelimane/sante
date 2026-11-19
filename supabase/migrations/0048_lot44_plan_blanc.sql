-- Lot 44 : plan blanc (afflux massif de victimes).
-- Déclenchement par la direction ou l'astreinte, enregistrement rapide des victimes sous identité
-- provisoire (n° de fiche médicale de l'avant), tri START (rouge, jaune, vert, noir) relié au
-- tri des urgences, rappel du personnel, capacité en lits en temps réel, levée et bilan.

create table if not exists mci_events (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null,
  title text not null check (length(trim(title)) between 3 and 160),
  kind text not null default 'accident' check (kind in ('accident', 'incendie', 'effondrement', 'intoxication', 'epidemie', 'autre')),
  location text,
  expected_victims integer check (expected_victims between 1 and 5000),
  declared_at timestamptz not null default now(),
  declared_by uuid references profiles(id) on delete set null default auth.uid(),
  ended_at timestamptz,
  ended_by uuid references profiles(id) on delete set null,
  summary text
);
create unique index if not exists mci_events_one_active on mci_events(clinic_id) where ended_at is null;

create table if not exists mci_victims (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  event_id uuid not null references mci_events(id) on delete cascade,
  tag text not null,
  patient_id uuid not null references patients(id) on delete cascade,
  er_visit_id uuid references er_visits(id) on delete set null,
  category text not null check (category in ('rouge', 'jaune', 'vert', 'noir')),
  description text,
  registered_at timestamptz not null default now(),
  registered_by uuid references profiles(id) on delete set null default auth.uid(),
  unique (event_id, tag)
);

create table if not exists mci_staff_recall (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  event_id uuid not null references mci_events(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  called_at timestamptz not null default now(),
  called_by uuid references profiles(id) on delete set null default auth.uid(),
  arrived_at timestamptz,
  unique (event_id, profile_id)
);

alter table mci_events enable row level security;
alter table mci_victims enable row level security;
alter table mci_staff_recall enable row level security;
drop policy if exists mci_events_select on mci_events;
drop policy if exists mci_victims_select on mci_victims;
drop policy if exists mci_staff_recall_select on mci_staff_recall;
-- tout le personnel voit qu'un plan blanc est déclenché
create policy mci_events_select on mci_events for select using (clinic_id = current_clinic_id());
create policy mci_victims_select on mci_victims for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','accueil','direction'));
create policy mci_staff_recall_select on mci_staff_recall for select using (clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier','direction'));
grant select on mci_events, mci_victims, mci_staff_recall to authenticated;
revoke all on mci_events, mci_victims, mci_staff_recall from anon;
grant all on mci_events, mci_victims, mci_staff_recall to service_role;
drop trigger if exists mci_events_audit on mci_events;
create trigger mci_events_audit after insert or update or delete on mci_events for each row execute function trg_audit();
drop trigger if exists mci_victims_audit on mci_victims;
create trigger mci_victims_audit after insert or update or delete on mci_victims for each row execute function trg_audit();

create or replace function declare_mci(p_title text, p_kind text, p_location text, p_expected integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'direction', 'medecin') then raise exception 'Seuls la direction, l''administrateur ou un médecin déclenchent le plan blanc'; end if;
  if exists (select 1 from mci_events where clinic_id = current_clinic_id() and ended_at is null) then raise exception 'Un plan blanc est déjà en cours'; end if;
  insert into mci_events(clinic_id, code, title, kind, location, expected_victims)
    values (current_clinic_id(), 'PB-' || to_char(now() at time zone 'Africa/Dakar', 'YYMMDD-HH24MI'), trim(p_title), coalesce(p_kind, 'accident'), nullif(trim(p_location), ''), p_expected)
    returning id into v;
  return v;
end $$;

-- victime enregistrée sous identité provisoire ; tri START → niveau de tri des urgences
create or replace function register_mci_victim(p_event uuid, p_category text, p_sex text, p_age integer, p_description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare e mci_events; v_tag text; v_patient uuid; v_er uuid; v_id uuid; n integer;
begin
  if not has_role('admin', 'medecin', 'infirmier', 'accueil') then raise exception 'Droits insuffisants'; end if;
  select * into e from mci_events where id = p_event and clinic_id = current_clinic_id() for update;
  if e.id is null or e.ended_at is not null then raise exception 'Aucun plan blanc en cours'; end if;
  if p_category not in ('rouge', 'jaune', 'vert', 'noir') then raise exception 'Catégorie de tri inconnue'; end if;
  select count(*) + 1 into n from mci_victims where event_id = e.id;
  v_tag := e.code || '-' || lpad(n::text, 3, '0');
  insert into patients(clinic_id, first_name, last_name, sex, birth_date, created_by)
    values (e.clinic_id, 'Victime ' || lpad(n::text, 3, '0'), 'INCONNU ' || e.code,
            case when p_sex in ('F', 'M') then p_sex end,
            case when p_age between 0 and 120 then make_date(extract(year from now())::int - p_age, 1, 1) end, auth.uid())
    returning id into v_patient;
  if p_category <> 'noir' then
    insert into er_visits(clinic_id, patient_id, triage, complaint, status, triaged_by)
      values (e.clinic_id, v_patient, case p_category when 'rouge' then 1 when 'jaune' then 3 else 4 end,
              'Plan blanc ' || e.code || coalesce(' — ' || nullif(trim(p_description), ''), ''), 'attente', auth.uid())
      returning id into v_er;
  end if;
  insert into mci_victims(clinic_id, event_id, tag, patient_id, er_visit_id, category, description)
    values (e.clinic_id, e.id, v_tag, v_patient, v_er, p_category, nullif(trim(p_description), '')) returning id into v_id;
  return v_id;
end $$;

create or replace function retriage_mci_victim(p_victim uuid, p_category text)
returns void language plpgsql security definer set search_path = public as $$
declare v mci_victims;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  if p_category not in ('rouge', 'jaune', 'vert', 'noir') then raise exception 'Catégorie de tri inconnue'; end if;
  select * into v from mci_victims where id = p_victim and clinic_id = current_clinic_id() for update;
  if v.id is null then raise exception 'Victime introuvable'; end if;
  update mci_victims set category = p_category where id = v.id;
  if v.er_visit_id is not null and p_category <> 'noir' then
    update er_visits set triage = case p_category when 'rouge' then 1 when 'jaune' then 3 else 4 end, reevaluated_at = now() where id = v.er_visit_id and status <> 'sorti';
  end if;
end $$;

create or replace function recall_staff(p_event uuid, p_profile uuid, p_arrived boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from mci_events where id = p_event and clinic_id = current_clinic_id() and ended_at is null) then raise exception 'Aucun plan blanc en cours'; end if;
  if not exists (select 1 from profiles where id = p_profile and clinic_id = current_clinic_id()) then raise exception 'Agent introuvable'; end if;
  insert into mci_staff_recall(clinic_id, event_id, profile_id) values (current_clinic_id(), p_event, p_profile)
    on conflict (event_id, profile_id) do nothing;
  if p_arrived then update mci_staff_recall set arrived_at = coalesce(arrived_at, now()) where event_id = p_event and profile_id = p_profile; end if;
end $$;

create or replace function end_mci(p_event uuid, p_summary text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction', 'medecin') then raise exception 'Droits insuffisants'; end if;
  if length(trim(coalesce(p_summary, ''))) < 10 then raise exception 'Rédigez un bilan de quelques lignes pour lever le plan blanc'; end if;
  update mci_events set ended_at = now(), ended_by = auth.uid(), summary = trim(p_summary)
    where id = p_event and clinic_id = current_clinic_id() and ended_at is null;
  if not found then raise exception 'Plan blanc introuvable ou déjà levé'; end if;
end $$;

revoke execute on function declare_mci(text, text, text, integer) from public, anon;
revoke execute on function register_mci_victim(uuid, text, text, integer, text) from public, anon;
revoke execute on function retriage_mci_victim(uuid, text) from public, anon;
revoke execute on function recall_staff(uuid, uuid, boolean) from public, anon;
revoke execute on function end_mci(uuid, text) from public, anon;
grant execute on function declare_mci(text, text, text, integer) to authenticated;
grant execute on function register_mci_victim(uuid, text, text, integer, text) to authenticated;
grant execute on function retriage_mci_victim(uuid, text) to authenticated;
grant execute on function recall_staff(uuid, uuid, boolean) to authenticated;
grant execute on function end_mci(uuid, text) to authenticated;
