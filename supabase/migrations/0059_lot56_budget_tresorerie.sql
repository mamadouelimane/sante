-- Lot 56 : budget, engagements, trésorerie prévisionnelle et recouvrement des créances patients.
-- Budget voté par nature de charge (préfixe de compte SYSCOHADA) et, si besoin, par service.
-- Engagé = bons de commande approuvés ou envoyés non encore facturés ; réalisé = écritures validées.

create table if not exists budget_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  year integer not null check (year between 2020 and 2100),
  account_prefix text not null check (account_prefix ~ '^6[0-9]{1,5}$'),
  department_id uuid references departments(id) on delete cascade,
  label text not null check (length(label) between 2 and 120),
  amount bigint not null check (amount >= 0),
  created_at timestamptz not null default now()
);
create unique index if not exists budget_lines_unique on budget_lines(clinic_id, year, account_prefix, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists invoice_reminders (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  channel text not null check (channel in ('sms', 'appel', 'courrier', 'visite')),
  note text check (note is null or length(note) <= 500),
  promise_date date,
  sent_by uuid references profiles(id) on delete set null default auth.uid(),
  sent_at timestamptz not null default now()
);
create index if not exists invoice_reminders_invoice on invoice_reminders(invoice_id, sent_at desc);

alter table budget_lines enable row level security;
alter table invoice_reminders enable row level security;
drop policy if exists budget_lines_select on budget_lines;
drop policy if exists budget_lines_write on budget_lines;
drop policy if exists invoice_reminders_select on invoice_reminders;
create policy budget_lines_select on budget_lines for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'comptable'));
create policy budget_lines_write on budget_lines for all using (clinic_id = current_clinic_id() and has_role('admin', 'direction'))
  with check (clinic_id = current_clinic_id() and has_role('admin', 'direction'));
create policy invoice_reminders_select on invoice_reminders for select using (clinic_id = current_clinic_id() and has_role('admin', 'direction', 'comptable', 'caisse'));
grant select, insert, update, delete on budget_lines to authenticated;
grant select on invoice_reminders to authenticated;
revoke all on budget_lines, invoice_reminders from anon;
grant all on budget_lines, invoice_reminders to service_role;
drop trigger if exists budget_lines_audit on budget_lines;
drop trigger if exists invoice_reminders_audit on invoice_reminders;
create trigger budget_lines_audit after insert or update or delete on budget_lines for each row execute function trg_audit();
create trigger invoice_reminders_audit after insert or update or delete on invoice_reminders for each row execute function trg_audit();

alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check
  check (kind in ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance'));

-- exécution budgétaire de l'année : budget, engagé, réalisé par ligne
create or replace function budget_execution(p_year integer)
returns table(line_id uuid, label text, account_prefix text, department_id uuid, budget bigint, engaged bigint, realized bigint)
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); y0 date := make_date(p_year, 1, 1); y1 date := make_date(p_year + 1, 1, 1);
begin
  if not has_role('admin', 'direction', 'comptable') then raise exception 'Réservé à la direction et à la comptabilité'; end if;
  return query
  select b.id, b.label, b.account_prefix, b.department_id, b.amount,
    -- bons de commande approuvés/envoyés/partiels sans dépense rattachée : achats (60…)
    case when '601' like b.account_prefix || '%' or b.account_prefix like '60%' then
      (select coalesce(sum(po.total), 0)::bigint from purchase_orders po
        where po.clinic_id = c and po.status in ('approuve', 'envoye', 'partiel') and po.order_date >= y0 and po.order_date < y1
          and (b.department_id is null or po.department_id = b.department_id)
          and not exists (select 1 from expenses e where e.purchase_order_id = po.id and e.status <> 'annulee'))
    else 0::bigint end,
    (select coalesce(sum(l.debit - l.credit), 0)::bigint from entry_lines l join journal_entries j on j.id = l.entry_id
      where l.clinic_id = c and j.status = 'validee' and j.entry_date >= y0 and j.entry_date < y1
        and l.account like b.account_prefix || '%' and (b.department_id is null or l.department_id = b.department_id))
  from budget_lines b where b.clinic_id = c and b.year = p_year order by b.account_prefix, b.label;
end $$;

-- trésorerie : soldes des comptes de trésorerie et échéancier à 90 jours
create or replace function treasury_forecast() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c uuid := current_clinic_id(); r jsonb;
begin
  if not has_role('admin', 'direction', 'comptable') then raise exception 'Réservé à la direction et à la comptabilité'; end if;
  select jsonb_build_object(
    'soldes', (select coalesce(jsonb_object_agg(account, solde), '{}'::jsonb) from (
        select l.account, sum(l.debit - l.credit)::bigint solde from entry_lines l join journal_entries j on j.id = l.entry_id
         where l.clinic_id = c and j.status = 'validee' and (l.account like '57%' or l.account like '52%') group by l.account) s),
    'encaissements', jsonb_build_object(
      'patients', (select coalesce(sum(greatest(0, total - payer_amount - paid)), 0) from invoices where clinic_id = c and status in ('impayee', 'partielle')),
      'organismes', (select coalesce(sum(payer_amount), 0) from invoices where clinic_id = c and status <> 'annulee' and payer_amount > 0 and coalesce(payer_status, '') not in ('payee', 'rejetee'))),
    'decaissements', (select jsonb_build_object(
        'j30', coalesce(sum(amount - paid) filter (where coalesce(due_date, expense_date) < current_date + 30), 0),
        'j60', coalesce(sum(amount - paid) filter (where coalesce(due_date, expense_date) >= current_date + 30 and coalesce(due_date, expense_date) < current_date + 60), 0),
        'j90', coalesce(sum(amount - paid) filter (where coalesce(due_date, expense_date) >= current_date + 60 and coalesce(due_date, expense_date) < current_date + 90), 0),
        'en_retard', coalesce(sum(amount - paid) filter (where due_date < current_date), 0))
       from expenses where clinic_id = c and status in ('a_payer', 'partielle')),
    'commandes_engagees', (select coalesce(sum(total), 0) from purchase_orders po where clinic_id = c and status in ('approuve', 'envoye', 'partiel')
                            and not exists (select 1 from expenses e where e.purchase_order_id = po.id and e.status <> 'annulee')),
    'masse_salariale_mensuelle', (select coalesce(round(avg(employer_cost)), 0) from (select month, sum(employer_cost) employer_cost from pay_runs where clinic_id = c and status <> 'brouillon' group by month order by month desc limit 3) p)
  ) into r;
  return r;
end $$;

-- relance d'une facture patient impayée (SMS mis en file ou trace d'un appel, d'un courrier, d'une visite)
create or replace function remind_invoice(p_invoice uuid, p_channel text, p_note text, p_promise date, p_sms text)
returns uuid language plpgsql security definer set search_path = public as $$
declare i invoices; p patients; v uuid; v_phone text;
begin
  if not has_role('admin', 'direction', 'comptable', 'caisse') then raise exception 'Droits insuffisants'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = current_clinic_id();
  if i.id is null then raise exception 'Facture introuvable'; end if;
  if i.status not in ('impayee', 'partielle') then raise exception 'Facture réglée ou annulée'; end if;
  select * into p from patients where id = i.patient_id;
  if p_channel = 'sms' then
    v_phone := regexp_replace(coalesce(p.phone, ''), '[^0-9+]', '', 'g');
    if v_phone ~ '^(7|3)[0-9]{8}$' then v_phone := '+221' || v_phone; elsif v_phone ~ '^221[0-9]{9}$' then v_phone := '+' || v_phone; end if;
    if v_phone !~ '^\+[0-9]{8,15}$' then raise exception 'Numéro de téléphone du patient absent ou invalide'; end if;
    if length(trim(coalesce(p_sms, ''))) < 10 then raise exception 'Texte du SMS trop court'; end if;
    insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, created_by)
    values (i.clinic_id, i.patient_id, 'relance', 'sms', v_phone, left(trim(p_sms), 640), auth.uid());
  end if;
  insert into invoice_reminders(clinic_id, invoice_id, channel, note, promise_date) values (i.clinic_id, i.id, p_channel, nullif(trim(p_note), ''), p_promise)
  returning id into v;
  return v;
end $$;

revoke all on function budget_execution(integer), treasury_forecast(), remind_invoice(uuid, text, text, date, text) from public, anon;
grant execute on function budget_execution(integer), treasury_forecast(), remind_invoice(uuid, text, text, date, text) to authenticated;
