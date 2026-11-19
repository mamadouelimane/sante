-- Lot 45 : borne de tickets et écran d'appel en salle d'attente.
-- La borne délivre un ticket par service (sans nom) ; l'accueil appelle le ticket suivant à son
-- guichet ; le médecin appelle le patient en consultation vers sa salle. L'écran n'affiche que
-- des numéros (jamais de nom) et annonce les appels à voix haute.

alter table profiles add column if not exists room text check (room is null or length(room) <= 40);

create table if not exists queue_tickets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  day date not null default (now() at time zone 'Africa/Dakar')::date,
  number integer not null,
  prefix text not null default 'A' check (prefix ~ '^[A-Z]$'),
  department_id uuid references departments(id) on delete set null,
  status text not null default 'attente' check (status in ('attente', 'appele', 'servi', 'absent')),
  created_at timestamptz not null default now(),
  called_at timestamptz,
  called_by uuid references profiles(id) on delete set null,
  counter text,
  calls integer not null default 0,
  closed_at timestamptz,
  unique (clinic_id, day, prefix, number)
);
create index if not exists queue_tickets_waiting on queue_tickets(clinic_id, day, status, created_at);

create table if not exists waiting_calls (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references clinics(id) on delete cascade,
  kind text not null check (kind in ('ticket', 'consultation')),
  label text not null,
  destination text not null,
  ticket_id uuid references queue_tickets(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete cascade,
  called_by uuid references profiles(id) on delete set null,
  called_at timestamptz not null default now()
);
create index if not exists waiting_calls_recent on waiting_calls(clinic_id, called_at desc);

alter table queue_tickets enable row level security;
alter table waiting_calls enable row level security;
drop policy if exists queue_tickets_select on queue_tickets;
drop policy if exists waiting_calls_select on waiting_calls;
create policy queue_tickets_select on queue_tickets for select using (clinic_id = current_clinic_id());
create policy waiting_calls_select on waiting_calls for select using (clinic_id = current_clinic_id());
grant select on queue_tickets, waiting_calls to authenticated;
revoke all on queue_tickets, waiting_calls from anon;
grant all on queue_tickets, waiting_calls to service_role;

-- lettre du ticket : première lettre du code du service, sinon A
create or replace function take_ticket(p_department uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Africa/Dakar')::date; v_prefix text := 'A'; v_num integer; v_before integer; v_id uuid; v_name text;
begin
  if not has_role('admin', 'accueil') then raise exception 'La borne doit être ouverte avec un compte d''accueil'; end if;
  if p_department is not null then
    select upper(left(regexp_replace(coalesce(code, name), '[^A-Za-z]', '', 'g'), 1)), name into v_prefix, v_name
      from departments where id = p_department and clinic_id = current_clinic_id() and active;
    if v_name is null then raise exception 'Service introuvable'; end if;
    v_prefix := coalesce(nullif(v_prefix, ''), 'A');
  end if;
  perform pg_advisory_xact_lock(hashtext(current_clinic_id()::text || v_day::text || v_prefix));
  select coalesce(max(number), 0) + 1 into v_num from queue_tickets where clinic_id = current_clinic_id() and day = v_day and prefix = v_prefix;
  select count(*) into v_before from queue_tickets where clinic_id = current_clinic_id() and day = v_day and status = 'attente'
    and department_id is not distinct from p_department;
  insert into queue_tickets(clinic_id, day, number, prefix, department_id) values (current_clinic_id(), v_day, v_num, v_prefix, p_department) returning id into v_id;
  return jsonb_build_object('id', v_id, 'label', v_prefix || lpad(v_num::text, 3, '0'), 'service', coalesce(v_name, 'Accueil'), 'avant', v_before);
end $$;

create or replace function call_next_ticket(p_counter text, p_department uuid)
returns text language plpgsql security definer set search_path = public as $$
declare t queue_tickets; v_day date := (now() at time zone 'Africa/Dakar')::date;
begin
  if not has_role('admin', 'accueil', 'caisse') then raise exception 'Droits insuffisants'; end if;
  if length(trim(coalesce(p_counter, ''))) = 0 then raise exception 'Indiquez votre guichet'; end if;
  select * into t from queue_tickets where clinic_id = current_clinic_id() and day = v_day and status = 'attente'
    and (p_department is null or department_id = p_department) order by created_at limit 1 for update skip locked;
  if t.id is null then return null; end if;
  update queue_tickets set status = 'appele', called_at = now(), called_by = auth.uid(), counter = trim(p_counter), calls = calls + 1 where id = t.id;
  insert into waiting_calls(clinic_id, kind, label, destination, ticket_id, called_by)
    values (t.clinic_id, 'ticket', t.prefix || lpad(t.number::text, 3, '0'), trim(p_counter), t.id, auth.uid());
  return t.prefix || lpad(t.number::text, 3, '0');
end $$;

-- rappel d'un ticket déjà appelé, ou clôture (servi / absent)
create or replace function ticket_action(p_ticket uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare t queue_tickets;
begin
  if not has_role('admin', 'accueil', 'caisse') then raise exception 'Droits insuffisants'; end if;
  select * into t from queue_tickets where id = p_ticket and clinic_id = current_clinic_id() for update;
  if t.id is null then raise exception 'Ticket introuvable'; end if;
  if p_action = 'rappeler' then
    if t.status <> 'appele' then raise exception 'Ce ticket n''est pas en cours d''appel'; end if;
    update queue_tickets set calls = calls + 1, called_at = now() where id = t.id;
    insert into waiting_calls(clinic_id, kind, label, destination, ticket_id, called_by)
      values (t.clinic_id, 'ticket', t.prefix || lpad(t.number::text, 3, '0'), t.counter, t.id, auth.uid());
  elsif p_action in ('servi', 'absent') then
    update queue_tickets set status = p_action, closed_at = now() where id = t.id and status in ('attente', 'appele');
  else raise exception 'Action inconnue';
  end if;
end $$;

-- appel d'un patient en consultation vers la salle du soignant (numéro de passage, pas de nom)
create or replace function announce_visit(p_visit uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v opd_visits; v_room text;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Droits insuffisants'; end if;
  select * into v from opd_visits where id = p_visit and clinic_id = current_clinic_id();
  if v.id is null then raise exception 'Consultation introuvable'; end if;
  select room into v_room from profiles where id = auth.uid();
  insert into waiting_calls(clinic_id, kind, label, destination, visit_id, called_by)
    values (v.clinic_id, 'consultation', v.queue_number::text, coalesce(nullif(trim(v_room), ''), 'Consultation'), v.id, auth.uid());
end $$;

create or replace function set_my_room(p_room text)
returns void language sql security definer set search_path = public as $$
  update profiles set room = nullif(left(trim(p_room), 40), '') where id = auth.uid();
$$;

revoke execute on function take_ticket(uuid) from public, anon;
revoke execute on function call_next_ticket(text, uuid) from public, anon;
revoke execute on function ticket_action(uuid, text) from public, anon;
revoke execute on function announce_visit(uuid) from public, anon;
revoke execute on function set_my_room(text) from public, anon;
grant execute on function take_ticket(uuid) to authenticated;
grant execute on function call_next_ticket(text, uuid) to authenticated;
grant execute on function ticket_action(uuid, text) to authenticated;
grant execute on function announce_visit(uuid) to authenticated;
grant execute on function set_my_room(text) to authenticated;
