-- Lot 131 : entreprises conventionnées et temps d'attente.
--   1. Entreprises clientes : organisme de type « entreprise » (contact, NINEA, facturation au fil de l'eau ou mensuelle),
--      bordereau récapitulatif mensuel préparé automatiquement, espace employeur par lien sécurisé (consommation et
--      factures de ses agents, sans aucune donnée médicale).
--   2. Temps d'attente : mesure par étape (borne → guichet, arrivée → consultation, durée de consultation), message
--      « votre tour approche », indicateurs par service.

alter table payers drop constraint if exists payers_kind_check;
alter table payers add constraint payers_kind_check check (kind in ('csu', 'ipm', 'assurance', 'etat', 'entreprise'));
alter table payers add column if not exists billing_cycle text not null default 'fil_eau' check (billing_cycle in ('fil_eau', 'mensuel'));
alter table payers add column if not exists contact_name text;
alter table payers add column if not exists contact_phone text;
alter table payers add column if not exists contact_email text check (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table payers add column if not exists ninea text;
alter table payers add column if not exists address text;
alter table claim_batches add column if not exists period date;
create unique index if not exists claim_batches_period on claim_batches(payer_id, period) where period is not null;

-- Bordereau mensuel : factures du mois écoulé non encore transmises (une fois par organisme et par mois).
create or replace function monthly_batches(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; v uuid; m date := (date_trunc('month', current_date) - interval '1 month')::date; n integer := 0; v_total integer;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé à la tâche planifiée'; end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin', 'caisse', 'comptable')) then raise exception 'Droits insuffisants'; end if;
  for r in select y.* from payers y where y.active and y.billing_cycle = 'mensuel' and (p_clinic is null or y.clinic_id = p_clinic)
           and not exists (select 1 from claim_batches b where b.payer_id = y.id and b.period = m) loop
    select coalesce(sum(payer_amount), 0) into v_total from invoices
     where payer_id = r.id and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0 and issued_at < (m + interval '1 month');
    if v_total = 0 then continue; end if;
    insert into claim_batches(clinic_id, payer_id, number, total, period)
    values (r.clinic_id, r.id, next_counter(r.clinic_id, 'batch'), v_total, m) returning id into v;
    update invoices set batch_id = v, payer_status = 'envoyee'
     where payer_id = r.id and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0 and issued_at < (m + interval '1 month');
    perform notify_staff(r.clinic_id, array['caisse', 'comptable']::staff_role[], 'info', 'Bordereau mensuel ' || r.name,
      'Récapitulatif de ' || to_char(m, 'MM/YYYY') || ' prêt à transmettre : ' || to_char(v_total, 'FM999G999G999') || ' FCFA', '/tiers-payant/' || v, null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Espace employeur : lien secret (seule son empreinte est conservée), à durée limitée et révocable.
create table if not exists payer_portal_links (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  payer_id uuid not null references payers(id) on delete cascade,
  label text not null check (length(trim(label)) between 2 and 80),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
alter table payer_portal_links enable row level security;
drop policy if exists payer_portal_links_select on payer_portal_links;
create policy payer_portal_links_select on payer_portal_links for select using (clinic_id = current_clinic_id() and has_role('admin', 'caisse', 'comptable', 'direction'));
grant select on payer_portal_links to authenticated;
grant all on payer_portal_links to service_role;

create or replace function payer_portal_create(p_payer uuid, p_label text, p_days integer) returns text
language plpgsql security definer set search_path = public as $$
declare t text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à l''administration et à la comptabilité'; end if;
  if not exists (select 1 from payers where id = p_payer and clinic_id = current_clinic_id()) then raise exception 'Organisme introuvable'; end if;
  if p_days not between 1 and 366 then raise exception 'Durée de 1 à 366 jours'; end if;
  insert into payer_portal_links(clinic_id, payer_id, label, token_hash, expires_at)
  values (current_clinic_id(), p_payer, trim(p_label), encode(sha256(convert_to(t, 'UTF8')), 'hex'), now() + make_interval(days => p_days));
  return t;
end $$;

create or replace function payer_portal_revoke(p_link uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'comptable') then raise exception 'Réservé à l''administration et à la comptabilité'; end if;
  update payer_portal_links set revoked_at = now() where id = p_link and clinic_id = current_clinic_id() and revoked_at is null;
end $$;

-- Données de l'espace employeur : uniquement des montants, des dates et l'identité des ayants droit.
create or replace function payer_portal_data(p_token text, p_month date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare l payer_portal_links%rowtype; y payers%rowtype; c clinics%rowtype; m date := coalesce(date_trunc('month', p_month)::date, date_trunc('month', current_date)::date);
begin
  select * into l from payer_portal_links where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and revoked_at is null and expires_at > now();
  if not found then return null; end if;
  update payer_portal_links set last_used_at = now() where id = l.id;
  select * into y from payers where id = l.payer_id;
  select * into c from clinics where id = l.clinic_id;
  return jsonb_build_object(
    'payer', y.name, 'clinic', c.name, 'clinic_phone', c.phone, 'month', m, 'expires_at', l.expires_at, 'ceiling', y.annual_ceiling,
    'months', coalesce((select jsonb_agg(x order by x.month desc) from (
        select date_trunc('month', i.issued_at)::date as month, count(*) as invoices, count(distinct i.patient_id) as beneficiaries,
               sum(i.payer_amount) as payer_amount, sum(i.patient_amount) as patient_amount
        from invoices i where i.payer_id = y.id and i.status <> 'annulee' and i.issued_at >= (m - interval '11 months')
        group by 1) x), '[]'::jsonb),
    'batches', coalesce((select jsonb_agg(jsonb_build_object('number', b.number, 'period', b.period, 'created_at', b.created_at, 'total', b.total,
        'paid', b.paid_amount, 'status', b.status) order by b.created_at desc)
      from (select * from claim_batches where payer_id = y.id order by created_at desc limit 24) b), '[]'::jsonb),
    'consumption', coalesce((select jsonb_agg(x order by x.payer_amount desc) from (
        select p.member_number, p.last_name || ' ' || p.first_name as name, count(*) as invoices, sum(i.payer_amount) as payer_amount,
               (select coalesce(sum(j.payer_amount), 0) from invoices j where j.patient_id = p.id and j.payer_id = y.id and j.status <> 'annulee'
                  and extract(year from j.issued_at) = extract(year from m)) as year_amount
        from invoices i join patients p on p.id = i.patient_id
        where i.payer_id = y.id and i.status <> 'annulee' and i.issued_at >= m and i.issued_at < m + interval '1 month'
        group by p.id, p.member_number, p.last_name, p.first_name) x), '[]'::jsonb),
    'beneficiaries', coalesce((select jsonb_agg(jsonb_build_object('member_number', p.member_number, 'name', p.last_name || ' ' || p.first_name,
        'rights_until', p.rights_until, 'rate', p.coverage_rate) order by p.last_name, p.first_name)
      from patients p where p.payer_id = y.id and p.deceased_at is null), '[]'::jsonb));
end $$;

-- 2. Temps d'attente --------------------------------------------------------------------------------------------
alter table messaging_settings add column if not exists turn_notice boolean not null default false;
alter table messaging_settings add column if not exists turn_rank integer not null default 2 check (turn_rank between 1 and 10);
alter table messaging_settings add column if not exists template_tour text not null default
  'Bonjour {prenom}, votre tour approche à {etablissement} : merci de vous présenter en salle d''attente.'
  check (length(template_tour) between 20 and 480);
alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check check (kind in
  ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance', 'messagerie', 'rappel_vaccin', 'rappel_cpn', 'rappel_suivi', 'resultat',
   'reclamation', 'echeance', 'releve', 'tour'));
create index if not exists opd_visits_queue on opd_visits(clinic_id, visit_date, status, queue_number);

-- Quand un patient entre en consultation, ceux qui sont désormais à moins de N places sont prévenus (une fois).
create or replace function opd_turn_notice() returns trigger
language plpgsql security definer set search_path = public as $$
declare s messaging_settings%rowtype; c clinics%rowtype;
begin
  if not (new.status = 'en_cours' and old.status = 'attente') then return null; end if;
  select * into s from messaging_settings where clinic_id = new.clinic_id;
  if not found or not s.turn_notice or s.mode = 'desactive' then return null; end if;
  select * into c from clinics where id = new.clinic_id;
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  select w.clinic_id, w.patient_id, 'tour', s.channel, contact_phone(p.id), care_fill(s.template_tour, p.first_name, current_date, c), 'tour:' || w.id
  from (select v.*, row_number() over (order by v.queue_number, v.created_at) as rk from opd_visits v
        where v.clinic_id = new.clinic_id and v.visit_date = new.visit_date and v.status = 'attente'
          and (case when new.doctor_id is not null then v.doctor_id = new.doctor_id else v.department_id is not distinct from new.department_id end)) w
  join patients p on p.id = w.patient_id
  where w.rk <= s.turn_rank and not p.reminders_opt_out and contact_phone(p.id) is not null
  on conflict (dedupe_key) do nothing;
  return null;
end $$;
drop trigger if exists opd_turn_notice on opd_visits;
create trigger opd_turn_notice after update of status on opd_visits for each row execute function opd_turn_notice();

-- Indicateurs : minutes médianes et 90e centile par service (étapes guichet et consultation).
drop function if exists waiting_stats(date, date);
create or replace function waiting_stats(p_from date, p_to date)
returns table(step text, is_total boolean, department_id uuid, department text, n bigint, median_min numeric, p90_min numeric, over_60 bigint)
language sql stable security definer set search_path = public as $$
  with t as (
    select 'guichet'::text as step, q.department_id, extract(epoch from q.called_at - q.created_at) / 60 as mins
    from queue_tickets q where q.clinic_id = current_clinic_id() and q.day between p_from and p_to and q.called_at is not null
    union all
    select 'consultation', v.department_id, extract(epoch from v.started_at - v.created_at) / 60
    from opd_visits v where v.clinic_id = current_clinic_id() and v.visit_date between p_from and p_to and v.started_at is not null and v.started_at >= v.created_at
    union all
    select 'duree', v.department_id, extract(epoch from v.ended_at - v.started_at) / 60
    from opd_visits v where v.clinic_id = current_clinic_id() and v.visit_date between p_from and p_to and v.ended_at is not null and v.started_at is not null and v.ended_at >= v.started_at)
  select t.step, grouping(t.department_id) = 1, t.department_id,
         case when grouping(t.department_id) = 1 then 'Tous services' else coalesce(d.name, 'Sans service') end, count(*),
         round((percentile_cont(0.5) within group (order by t.mins))::numeric, 1), round((percentile_cont(0.9) within group (order by t.mins))::numeric, 1),
         count(*) filter (where t.mins > 60)
  from t left join departments d on d.id = t.department_id
  where has_role('admin', 'direction', 'qualite', 'accueil', 'medecin')
  group by grouping sets ((t.step, t.department_id, d.name), (t.step))
  order by t.step, 2 desc, 4
$$;

revoke all on function monthly_batches(uuid), payer_portal_create(uuid, text, integer), payer_portal_revoke(uuid), payer_portal_data(text, date), waiting_stats(date, date) from public, anon;
grant execute on function monthly_batches(uuid), payer_portal_create(uuid, text, integer), payer_portal_revoke(uuid), waiting_stats(date, date) to authenticated;
grant execute on function monthly_batches(uuid), payer_portal_data(text, date) to service_role;
