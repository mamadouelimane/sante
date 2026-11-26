-- Lot 132 : contrôle interne, consolidation multi-établissements, prévision de trésorerie.
--   1. Contrôle interne : traçabilité des remises et annulations, règles d'alerte (remises fortes ou répétées,
--      annulation après encaissement, séparation des tâches, écarts de caisse, dépenses saisies et payées par la même
--      personne, écritures manuelles importantes), registre des alertes à justifier.
--   2. Groupes d'établissements : adhésion par code (accord de chaque administrateur), lecteurs désignés, données
--      comptables agrégées par établissement (aucune donnée patient).
--   3. Prévision de trésorerie sur 13 semaines à partir des délais de paiement réellement observés de chaque organisme.

-- 1. Contrôle interne ---------------------------------------------------------------------------------------------
alter table invoices add column if not exists discount_by uuid references profiles(id) on delete set null;
alter table invoices add column if not exists cancelled_by uuid references profiles(id) on delete set null;
alter table invoices add column if not exists cancelled_at timestamptz;

create or replace function invoices_control_trace() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.discount > 0 then new.discount_by := coalesce(auth.uid(), new.created_by); end if;
  else
    if new.discount is distinct from old.discount and new.discount > 0 then new.discount_by := coalesce(auth.uid(), new.discount_by); end if;
    if new.status = 'annulee' and old.status <> 'annulee' then new.cancelled_by := auth.uid(); new.cancelled_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists invoices_control_trace on invoices;
create trigger invoices_control_trace before insert or update on invoices for each row execute function invoices_control_trace();

create table if not exists control_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  enabled boolean not null default true,
  discount_pct integer not null default 20 check (discount_pct between 1 and 100),
  discount_repeat integer not null default 5 check (discount_repeat between 2 and 100),
  cash_gap integer not null default 5000 check (cash_gap >= 0),
  big_amount bigint not null default 500000 check (big_amount >= 0),
  updated_at timestamptz not null default now()
);
select apply_tenant_policies('control_settings', array['admin']::staff_role[]);
grant select, insert, update on control_settings to authenticated;
grant all on control_settings to service_role;

create table if not exists control_alerts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  rule text not null check (rule in ('remise_forte', 'remises_repetees', 'annulation_apres_paiement', 'separation_encaissement',
                                     'avoir_meme_agent', 'ecart_caisse', 'depense_meme_agent', 'ecriture_manuelle')),
  ref_table text not null,
  ref_id uuid not null,
  period date not null default '1970-01-01',
  profile_id uuid references profiles(id) on delete set null,
  amount bigint,
  detail text not null,
  detected_at timestamptz not null default now(),
  status text not null default 'ouverte' check (status in ('ouverte', 'justifiee', 'confirmee')),
  resolution text,
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz,
  unique (rule, ref_id, period)
);
create index if not exists control_alerts_clinic on control_alerts(clinic_id, status, detected_at desc);
alter table control_alerts enable row level security;
drop policy if exists control_alerts_select on control_alerts;
create policy control_alerts_select on control_alerts for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'comptable'));
grant select on control_alerts to authenticated;
grant all on control_alerts to service_role;

create or replace function run_internal_controls(p_clinic uuid default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer; s record;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then raise exception 'Réservé à la tâche planifiée'; end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin', 'direction', 'comptable')) then raise exception 'Droits insuffisants'; end if;
  for s in select c.id as clinic_id, coalesce(t.enabled, true) as enabled, coalesce(t.discount_pct, 20) as discount_pct, coalesce(t.discount_repeat, 5) as discount_repeat,
                  coalesce(t.cash_gap, 5000) as cash_gap, coalesce(t.big_amount, 500000) as big_amount
           from clinics c left join control_settings t on t.clinic_id = c.id where p_clinic is null or c.id = p_clinic loop
    continue when not s.enabled;
    -- remise forte
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select i.clinic_id, 'remise_forte', 'invoices', i.id, coalesce(i.discount_by, i.created_by), i.discount,
           'Facture n° ' || i.number || ' : remise de ' || round(100.0 * i.discount / i.subtotal) || ' % (' || i.discount || ' FCFA sur ' || i.subtotal || ')'
    from invoices i where i.clinic_id = s.clinic_id and i.issued_at > now() - interval '35 days' and i.subtotal > 0 and i.discount * 100 >= s.discount_pct * i.subtotal
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- remises répétées par le même agent sur 7 jours
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, period, profile_id, amount, detail)
    select s.clinic_id, 'remises_repetees', 'profiles', x.who, date_trunc('week', current_date)::date, x.who, x.total,
           x.cnt || ' factures remisées en 7 jours par le même agent (' || x.total || ' FCFA de remises)'
    from (select coalesce(discount_by, created_by) as who, count(*) as cnt, sum(discount) as total from invoices
          where clinic_id = s.clinic_id and discount > 0 and issued_at > now() - interval '7 days' and coalesce(discount_by, created_by) is not null
          group by 1 having count(*) >= s.discount_repeat) x
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- annulation d'une facture déjà encaissée ; séparation des tâches si l'annulateur est aussi l'encaisseur
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select i.clinic_id, case when exists (select 1 from payments p where p.invoice_id = i.id and p.received_by = i.cancelled_by) then 'separation_encaissement' else 'annulation_apres_paiement' end,
           'invoices', i.id, i.cancelled_by, (select sum(amount) from payments p where p.invoice_id = i.id),
           'Facture n° ' || i.number || ' annulée après encaissement de ' || (select sum(amount) from payments p where p.invoice_id = i.id) || ' FCFA'
           || case when exists (select 1 from payments p where p.invoice_id = i.id and p.received_by = i.cancelled_by) then ', par l''agent qui avait encaissé' else '' end
           || coalesce(' — motif : ' || i.cancel_reason, '')
    from invoices i where i.clinic_id = s.clinic_id and i.status = 'annulee' and i.cancelled_at > now() - interval '35 days'
      and exists (select 1 from payments p where p.invoice_id = i.id)
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- avoir émis par l'agent qui a encaissé la facture
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select cn.clinic_id, 'avoir_meme_agent', 'credit_notes', cn.id, cn.created_by, cn.amount,
           'Avoir n° ' || cn.number || ' (' || cn.amount || ' FCFA) émis par l''agent qui avait encaissé la facture'
    from credit_notes cn where cn.clinic_id = s.clinic_id and cn.created_at > now() - interval '35 days'
      and exists (select 1 from payments p where p.invoice_id = cn.invoice_id and p.received_by = cn.created_by)
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- écart de caisse à la clôture
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select cs.clinic_id, 'ecart_caisse', 'cash_sessions', cs.id, cs.cashier_id, cs.difference,
           case when cs.difference < 0 then 'Manquant de caisse de ' || -cs.difference else 'Excédent de caisse de ' || cs.difference end || ' FCFA à la clôture du ' || to_char(cs.closed_at, 'DD/MM/YYYY HH24:MI')
    from cash_sessions cs where cs.clinic_id = s.clinic_id and cs.closed_at > now() - interval '35 days' and abs(coalesce(cs.difference, 0)) > s.cash_gap
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- dépense saisie et payée par la même personne
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select e.clinic_id, 'depense_meme_agent', 'expenses', e.id, e.created_by, e.amount,
           'Dépense n° ' || e.number || ' (' || e.label || ', ' || e.amount || ' FCFA) saisie et payée par la même personne'
    from expenses e where e.clinic_id = s.clinic_id and e.created_at > now() - interval '35 days' and e.amount >= s.big_amount
      and exists (select 1 from expense_payments x where x.expense_id = e.id and x.created_by = e.created_by)
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
    -- écriture manuelle importante
    insert into control_alerts(clinic_id, rule, ref_table, ref_id, profile_id, amount, detail)
    select j.clinic_id, 'ecriture_manuelle', 'journal_entries', j.id, j.created_by, t.total,
           'Écriture manuelle n° ' || j.number || ' (' || j.label || ') de ' || t.total || ' FCFA'
    from journal_entries j cross join lateral (select sum(debit) as total from entry_lines l where l.entry_id = j.id) t
    where j.clinic_id = s.clinic_id and j.source_type = 'manuel' and j.created_at > now() - interval '35 days' and t.total >= s.big_amount
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  if n > 0 then
    perform notify_staff(a.clinic_id, array['admin', 'direction']::staff_role[], 'warn', 'Contrôle interne : ' || count(*) || ' nouvelle(s) alerte(s)',
      'À examiner et justifier', '/controle-interne', null)
    from control_alerts a where a.detected_at > now() - interval '1 minute' and a.status = 'ouverte' and (p_clinic is null or a.clinic_id = p_clinic)
    group by a.clinic_id;
  end if;
  return n;
end $$;

create or replace function resolve_control_alert(p_id uuid, p_status text, p_resolution text) returns void
language plpgsql security definer set search_path = public as $$
declare a control_alerts%rowtype;
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à la direction'; end if;
  if p_status not in ('justifiee', 'confirmee') then raise exception 'Décision invalide'; end if;
  if length(trim(coalesce(p_resolution, ''))) < 5 then raise exception 'Indiquez la justification ou la suite donnée'; end if;
  select * into a from control_alerts where id = p_id and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Alerte introuvable'; end if;
  if a.profile_id = auth.uid() then raise exception 'Une alerte vous concernant doit être traitée par une autre personne'; end if;
  update control_alerts set status = p_status, resolution = trim(p_resolution), resolved_by = auth.uid(), resolved_at = now() where id = p_id;
end $$;

-- 2. Groupes d'établissements -------------------------------------------------------------------------------------
create table if not exists clinic_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  join_code text not null unique,
  created_by_clinic uuid references clinics(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists clinic_group_members (
  group_id uuid not null references clinic_groups(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade,
  joined_by uuid references profiles(id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (group_id, clinic_id)
);
create table if not exists clinic_group_viewers (
  group_id uuid not null references clinic_groups(id) on delete cascade,
  profile_id uuid not null references profiles(id) on delete cascade,
  granted_by uuid references profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (group_id, profile_id)
);
alter table clinic_groups enable row level security;
alter table clinic_group_members enable row level security;
alter table clinic_group_viewers enable row level security;
drop policy if exists clinic_groups_select on clinic_groups;
drop policy if exists clinic_group_members_select on clinic_group_members;
drop policy if exists clinic_group_viewers_select on clinic_group_viewers;
create policy clinic_groups_select on clinic_groups for select using (
  exists (select 1 from clinic_group_members m where m.group_id = id and m.clinic_id = current_clinic_id()));
create policy clinic_group_members_select on clinic_group_members for select using (
  exists (select 1 from clinic_group_members m where m.group_id = clinic_group_members.group_id and m.clinic_id = current_clinic_id()));
create policy clinic_group_viewers_select on clinic_group_viewers for select using (
  exists (select 1 from clinic_group_members m where m.group_id = clinic_group_viewers.group_id and m.clinic_id = current_clinic_id()));
grant select on clinic_groups, clinic_group_members, clinic_group_viewers to authenticated;
grant all on clinic_groups, clinic_group_members, clinic_group_viewers to service_role;

-- Les politiques de membres se référencent elles-mêmes : la visibilité passe par une fonction sans RLS.
create or replace function my_group_ids() returns setof uuid
language sql stable security definer set search_path = public as $$
  select group_id from clinic_group_members where clinic_id = current_clinic_id()
$$;
drop policy if exists clinic_group_members_select on clinic_group_members;
create policy clinic_group_members_select on clinic_group_members for select using (group_id in (select my_group_ids()));
drop policy if exists clinic_group_viewers_select on clinic_group_viewers;
create policy clinic_group_viewers_select on clinic_group_viewers for select using (group_id in (select my_group_ids()));
drop policy if exists clinic_groups_select on clinic_groups;
create policy clinic_groups_select on clinic_groups for select using (id in (select my_group_ids()));

create or replace function create_clinic_group(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare g uuid; code text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  insert into clinic_groups(name, join_code, created_by_clinic) values (trim(p_name), code, current_clinic_id()) returning id into g;
  insert into clinic_group_members(group_id, clinic_id, joined_by) values (g, current_clinic_id(), auth.uid());
  insert into clinic_group_viewers(group_id, profile_id, granted_by) values (g, auth.uid(), auth.uid());
  return code;
end $$;

create or replace function join_clinic_group(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  select id into g from clinic_groups where join_code = upper(trim(p_code));
  if g is null then raise exception 'Code de groupe inconnu'; end if;
  insert into clinic_group_members(group_id, clinic_id, joined_by) values (g, current_clinic_id(), auth.uid()) on conflict do nothing;
  return g;
end $$;

create or replace function leave_clinic_group(p_group uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  delete from clinic_group_viewers v using profiles p where v.group_id = p_group and p.id = v.profile_id and p.clinic_id = current_clinic_id();
  delete from clinic_group_members where group_id = p_group and clinic_id = current_clinic_id();
end $$;

create or replace function set_group_viewer(p_group uuid, p_profile uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if not exists (select 1 from clinic_group_members where group_id = p_group and clinic_id = current_clinic_id()) then raise exception 'Établissement non membre du groupe'; end if;
  if not exists (select 1 from profiles where id = p_profile and clinic_id = current_clinic_id() and role in ('admin', 'direction', 'comptable')) then
    raise exception 'Seuls l''administration, la direction et la comptabilité de votre établissement peuvent être lecteurs';
  end if;
  if p_on then insert into clinic_group_viewers(group_id, profile_id, granted_by) values (p_group, p_profile, auth.uid()) on conflict do nothing;
  else delete from clinic_group_viewers where group_id = p_group and profile_id = p_profile; end if;
end $$;

-- Balance agrégée par établissement membre (lecteurs désignés uniquement). Comptes de gestion sur la période,
-- comptes de bilan cumulés jusqu'à la fin de période, écritures de clôture exclues pour les comptes de gestion.
drop function if exists group_balance(uuid, date, date);
create or replace function group_balance(p_group uuid, p_from date, p_to date)
returns table(scope text, clinic_id uuid, clinic text, account text, label text, solde bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from clinic_group_viewers v join profiles p on p.id = v.profile_id
                 join clinic_group_members m on m.group_id = v.group_id and m.clinic_id = p.clinic_id
                 where v.group_id = p_group and v.profile_id = auth.uid()) then
    raise exception 'Vous n''êtes pas lecteur de ce groupe';
  end if;
  return query
  -- bilan : tous les comptes cumulés jusqu'à la date d'arrêté (écritures de clôture comprises)
  select 'bs'::text, c.id, c.name, l.account, max(a.label), sum(l.debit - l.credit)::bigint
  from clinic_group_members m join clinics c on c.id = m.clinic_id
  join entry_lines l on l.clinic_id = m.clinic_id join journal_entries j on j.id = l.entry_id
  left join accounts a on a.clinic_id = l.clinic_id and a.number = l.account
  where m.group_id = p_group and j.status = 'validee' and j.entry_date <= p_to
  group by c.id, c.name, l.account having sum(l.debit - l.credit) <> 0
  union all
  -- résultat : comptes de gestion de la période, hors écriture de clôture
  select 'pl', c.id, c.name, l.account, max(a.label), sum(l.debit - l.credit)::bigint
  from clinic_group_members m join clinics c on c.id = m.clinic_id
  join entry_lines l on l.clinic_id = m.clinic_id join journal_entries j on j.id = l.entry_id
  left join accounts a on a.clinic_id = l.clinic_id and a.number = l.account
  where m.group_id = p_group and j.status = 'validee' and j.entry_date between p_from and p_to and j.source_type <> 'cloture'
    and left(l.account, 1) in ('6', '7', '8')
  group by c.id, c.name, l.account having sum(l.debit - l.credit) <> 0;
end $$;

-- 3. Prévision de trésorerie ------------------------------------------------------------------------------------
-- Délai de règlement observé par organisme (12 derniers mois) et taux de recouvrement des bordereaux réglés.
create or replace function payer_delays()
returns table(payer_id uuid, payer text, kind text, contract_days integer, observed_days integer, samples bigint, recovery numeric, outstanding bigint)
language sql stable security definer set search_path = public as $$
  select y.id, y.name, y.kind, y.delay_days,
         round(avg(extract(epoch from b.settled_at - coalesce(b.sent_at, b.created_at)) / 86400) filter (where b.settled_at is not null))::integer,
         count(b.id) filter (where b.settled_at is not null),
         round(sum(b.paid_amount) filter (where b.settled_at is not null)::numeric / nullif(sum(b.total) filter (where b.settled_at is not null), 0), 3),
         (select coalesce(sum(i.payer_amount), 0) from invoices i where i.payer_id = y.id and i.status <> 'annulee' and i.payer_amount > 0
            and coalesce(i.payer_status, '') not in ('payee', 'rejetee'))::bigint
  from payers y left join claim_batches b on b.payer_id = y.id and b.created_at > now() - interval '12 months'
  where y.clinic_id = current_clinic_id() and has_role('admin', 'direction', 'comptable')
  group by y.id, y.name, y.kind, y.delay_days
$$;

create or replace function cash_forecast(p_weeks integer default 13)
returns table(week_start date, payers bigint, patients bigint, expenses bigint, payroll bigint, orders bigint)
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); w0 date := date_trunc('week', current_date)::date; pay bigint;
begin
  if not has_role('admin', 'direction', 'comptable') then raise exception 'Réservé à la direction et à la comptabilité'; end if;
  select coalesce(round(avg(t)), 0) into pay from (select sum(employer_cost) t from pay_runs where clinic_id = c and status <> 'brouillon' group by month order by month desc limit 3) x;
  return query
  with weeks as (select (w0 + 7 * g)::date as ws from generate_series(0, p_weeks - 1) g),
  d as (select * from payer_delays()),
  pin as (  -- créances organismes : date attendue = transmission (ou facture) + délai observé (à défaut, contractuel), pondérée par le recouvrement
    select greatest(w0, date_trunc('week', coalesce(b.sent_at, i.issued_at)::date + coalesce(d.observed_days, d.contract_days, 60))::date) as ws,
           round(i.payer_amount * coalesce(d.recovery, 1))::bigint as amt
    from invoices i join d on d.payer_id = i.payer_id left join claim_batches b on b.id = i.batch_id
    where i.clinic_id = c and i.status <> 'annulee' and i.payer_amount > 0 and coalesce(i.payer_status, '') not in ('payee', 'rejetee')),
  patin as (  -- échéanciers en cours aux dates convenues
    select greatest(w0, date_trunc('week', e.due_date)::date) as ws, (e.amount - e.covered)::bigint as amt
    from payment_plans pl cross join lateral payment_plan_schedule(pl.id) e where pl.clinic_id = c and pl.status = 'actif' and e.state <> 'payee'),
  exo as (
    select greatest(w0, date_trunc('week', coalesce(due_date, expense_date))::date) as ws, (amount - paid)::bigint as amt
    from expenses where clinic_id = c and status in ('a_payer', 'partielle')),
  po as (
    select greatest(w0, date_trunc('week', current_date + 30)::date) as ws, total::bigint as amt from purchase_orders x
    where clinic_id = c and status in ('approuve', 'envoye', 'partiel') and not exists (select 1 from expenses e where e.purchase_order_id = x.id and e.status <> 'annulee'))
  select w.ws,
    coalesce((select sum(amt) from pin where pin.ws = w.ws), 0)::bigint,
    coalesce((select sum(amt) from patin where patin.ws = w.ws), 0)::bigint,
    coalesce((select sum(amt) from exo where exo.ws = w.ws), 0)::bigint,
    case when extract(month from w.ws + 6) <> extract(month from w.ws) or (w.ws + 6) = (date_trunc('month', w.ws) + interval '1 month - 1 day')::date then pay else 0 end,
    coalesce((select sum(amt) from po where po.ws = w.ws), 0)::bigint
  from weeks w order by w.ws;
end $$;

revoke all on function run_internal_controls(uuid), resolve_control_alert(uuid, text, text), my_group_ids(), create_clinic_group(text), join_clinic_group(text),
  leave_clinic_group(uuid), set_group_viewer(uuid, uuid, boolean), group_balance(uuid, date, date), payer_delays(), cash_forecast(integer) from public, anon;
grant execute on function run_internal_controls(uuid), resolve_control_alert(uuid, text, text), my_group_ids(), create_clinic_group(text), join_clinic_group(text),
  leave_clinic_group(uuid), set_group_viewer(uuid, uuid, boolean), group_balance(uuid, date, date), payer_delays(), cash_forecast(integer) to authenticated;
grant execute on function run_internal_controls(uuid) to service_role;
