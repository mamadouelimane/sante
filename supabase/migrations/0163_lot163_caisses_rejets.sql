-- Lot 163 : caisse — supervision des caisses (plusieurs caissiers : situation en direct, remises au coffre, écarts) et
-- rejets des organismes payeurs (historique des rejets, classement du motif, traitement : renvoi ou facturation au patient).
-- Rejouable. Aucune colonne ajoutée aux tables existantes.

-- ---------------------------------------------------------------- remises au coffre
create table if not exists cash_drops (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  session_id uuid not null references cash_sessions(id) on delete cascade,
  amount integer not null check (amount > 0),
  note text,
  received_by uuid references profiles(id) on delete set null default auth.uid(),
  dropped_at timestamptz not null default now()
);
create index if not exists cash_drops_session on cash_drops (session_id);
alter table cash_drops enable row level security;
drop policy if exists cash_drops_select on cash_drops;
create policy cash_drops_select on cash_drops for select using (clinic_id = (select current_clinic_id())
  and (has_role('admin','direction') or exists (select 1 from cash_sessions s where s.id = session_id and s.cashier_id = auth.uid())));
grant select on cash_drops to authenticated;
grant all on cash_drops to service_role;

-- Espèces attendues dans le tiroir d'une caisse (même calcul que la clôture, moins les remises au coffre)
create or replace function cash_session_expected(p_session uuid) returns integer
language sql stable security definer set search_path = public as $$
  select s.opening_float
    + coalesce((select sum(amount) from payments where session_id = s.id and method = 'especes'), 0)
    + coalesce((select sum(amount) from patient_deposits where session_id = s.id), 0)
    - coalesce((select sum(amount) from deposit_refunds where session_id = s.id), 0)
    + coalesce((select sum(total) from counter_sales where session_id = s.id and status = 'payee' and method = 'especes'), 0)
    - coalesce((select sum(amount) from cash_drops where session_id = s.id), 0)
  from cash_sessions s where s.id = p_session;
$$;
revoke all on function cash_session_expected(uuid) from public, anon;

-- Situation en direct de toutes les caisses ouvertes (superviseur)
create or replace function cash_sessions_live() returns table (id uuid, cashier text, opened_at timestamptz, opening_float integer,
  by_method jsonb, drops integer, expected_cash integer, operations integer, last_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la supervision des caisses'; end if;
  return query
  select s.id, p.full_name, s.opened_at, s.opening_float,
    coalesce((select jsonb_object_agg(method, t) from (select method, sum(amount)::int t from payments where session_id = s.id group by method) x), '{}'::jsonb),
    coalesce((select sum(amount) from cash_drops where session_id = s.id), 0)::int,
    cash_session_expected(s.id),
    ((select count(*) from payments where session_id = s.id) + (select count(*) from counter_sales where session_id = s.id and status = 'payee'))::int,
    greatest((select max(paid_at) from payments where session_id = s.id), (select max(sold_at) from counter_sales where session_id = s.id))
  from cash_sessions s join profiles p on p.id = s.cashier_id
  where s.clinic_id = (select current_clinic_id()) and s.closed_at is null
  order by s.opened_at;
end $$;
revoke all on function cash_sessions_live() from public, anon;
grant execute on function cash_sessions_live() to authenticated;

-- Remise au coffre enregistrée par le superviseur, dans la limite des espèces du tiroir
create or replace function cash_drop(p_session uuid, p_amount integer, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare s cash_sessions; v integer;
begin
  if not has_role('admin','direction') then raise exception 'Réservé à la supervision des caisses'; end if;
  select * into s from cash_sessions where id = p_session and clinic_id = (select current_clinic_id()) for update;
  if s.id is null or s.closed_at is not null then raise exception 'Caisse fermée ou introuvable'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Montant de la remise invalide'; end if;
  v := cash_session_expected(s.id);
  if p_amount > v then raise exception 'Remise supérieure aux espèces attendues dans la caisse (% FCFA)', v; end if;
  insert into cash_drops (clinic_id, session_id, amount, note, received_by) values (s.clinic_id, s.id, p_amount, nullif(trim(p_note), ''), auth.uid());
end $$;
revoke all on function cash_drop(uuid, integer, text) from public, anon;
grant execute on function cash_drop(uuid, integer, text) to authenticated;

-- Clôture : les remises au coffre sont déduites des espèces attendues
create or replace function close_cash_session(p_counted integer, p_notes text) returns uuid
language plpgsql security definer set search_path = public as $$
declare s cash_sessions; v_cash integer; v_totals jsonb; v_dep integer; v_ref integer; v_sales integer; v_drops integer;
begin
  select * into s from cash_sessions where cashier_id = auth.uid() and closed_at is null for update;
  if s.id is null then raise exception 'Aucune caisse ouverte'; end if;
  if p_counted is null or p_counted < 0 then raise exception 'Indiquez le montant compté'; end if;
  select coalesce(sum(amount) filter (where method = 'especes'), 0),
         coalesce(jsonb_object_agg(method, total), '{}'::jsonb)
    into v_cash, v_totals
    from (select method, sum(amount) total, sum(amount) amount from payments where session_id = s.id group by method) t;
  select coalesce(sum(amount), 0) into v_dep from patient_deposits where session_id = s.id;
  select coalesce(sum(amount), 0) into v_ref from deposit_refunds where session_id = s.id;
  select coalesce(sum(total), 0) into v_sales from counter_sales where session_id = s.id and status = 'payee' and method = 'especes';
  select coalesce(sum(amount), 0) into v_drops from cash_drops where session_id = s.id;
  v_cash := v_cash + v_dep - v_ref + v_sales - v_drops;
  v_totals := v_totals || jsonb_build_object('avances_especes', v_dep, 'remboursements_especes', v_ref, 'ventes_comptoir_especes', v_sales, 'remises_coffre', v_drops);
  if abs(s.opening_float + v_cash - p_counted) > 0 and coalesce(trim(p_notes), '') = '' then
    raise exception 'Écart de % FCFA : une explication est obligatoire', p_counted - (s.opening_float + v_cash);
  end if;
  update cash_sessions set closed_at = now(), expected_cash = s.opening_float + v_cash, counted_cash = p_counted,
    difference = p_counted - (s.opening_float + v_cash), totals = v_totals, notes = p_notes
  where id = s.id;
  return s.id;
end $$;

-- ---------------------------------------------------------------- rejets des organismes payeurs
create table if not exists claim_rejections (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  payer_id uuid references payers(id) on delete set null,
  amount integer not null default 0,
  reason text,
  category text not null default 'autre' check (category in ('identification', 'droits', 'convention', 'justificatif', 'tarif', 'doublon', 'delai', 'autre')),
  rejected_at timestamptz not null default now(),
  outcome text check (outcome in ('renvoyee', 'patient', 'autre')),
  resolution_note text,
  resolved_by uuid references profiles(id) on delete set null,
  resolved_at timestamptz
);
create index if not exists claim_rejections_open on claim_rejections (clinic_id, rejected_at) where resolved_at is null;
create index if not exists claim_rejections_invoice on claim_rejections (invoice_id);
alter table claim_rejections enable row level security;
drop policy if exists claim_rejections_select on claim_rejections;
create policy claim_rejections_select on claim_rejections for select using (clinic_id = (select current_clinic_id()) and has_role('admin','caisse','direction'));
grant select on claim_rejections to authenticated;
grant all on claim_rejections to service_role;

-- Classement du motif de rejet (mots-clés usuels ; « autre » sinon)
create or replace function claim_reject_category(p_reason text) returns text language sql immutable as $$
  select case
    when p_reason is null then 'autre'
    when p_reason ~* 'doublon|déjà (factur|pay|présent)' then 'doublon'
    when p_reason ~* 'adh[ée]rent|matricule|identit|immatricul|num[ée]ro|carte' then 'identification'
    when p_reason ~* 'droit|couverture|suspendu|radi|expir|ferm[ée]' then 'droits'
    when p_reason ~* 'convention|nomenclature|non couvert|hors (convention|panier|nomenclature)|exclu' then 'convention'
    when p_reason ~* 'pi[èe]ce|justificatif|ordonnance|bon de prise|accord pr[ée]alable|signature|compte rendu' then 'justificatif'
    when p_reason ~* 'tarif|plafond|montant|prix|d[ée]passement' then 'tarif'
    when p_reason ~* 'd[ée]lai|tardi|forclo' then 'delai'
    else 'autre' end;
$$;

create or replace function invoices_rejection_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.payer_status = 'rejetee' and old.payer_status is distinct from 'rejetee' then
    insert into claim_rejections (clinic_id, invoice_id, payer_id, amount, reason, category)
    values (new.clinic_id, new.id, coalesce(new.payer_id, old.payer_id), coalesce(old.payer_amount, new.payer_amount, 0), new.rejection_reason, claim_reject_category(new.rejection_reason));
  elsif old.payer_status = 'rejetee' and new.payer_status is distinct from 'rejetee' then
    update claim_rejections set resolved_at = now(), resolved_by = auth.uid(),
      outcome = case new.payer_status when 'a_envoyer' then 'renvoyee' when 'na' then 'patient' else 'autre' end
    where invoice_id = new.id and resolved_at is null;
  end if;
  return null;
end $$;
drop trigger if exists invoices_rejection_log on invoices;
create trigger invoices_rejection_log after update of payer_status on invoices for each row execute function invoices_rejection_log();

-- Rejets déjà présents : repris une fois dans l'historique
insert into claim_rejections (clinic_id, invoice_id, payer_id, amount, reason, category, rejected_at)
select i.clinic_id, i.id, i.payer_id, coalesce(i.payer_amount, 0), i.rejection_reason, claim_reject_category(i.rejection_reason), i.updated_at
from invoices i where i.payer_status = 'rejetee' and i.status <> 'annulee'
  and not exists (select 1 from claim_rejections r where r.invoice_id = i.id);

-- Traitement d'un rejet : renvoi après correction (ou contestation) ou facturation de la part de l'organisme au patient
create or replace function claim_rejection_resolve(p_invoice uuid, p_outcome text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la facturation'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = (select current_clinic_id()) for update;
  if i.id is null or i.payer_status <> 'rejetee' then raise exception 'Cette facture n''est plus en rejet'; end if;
  if p_outcome = 'renvoyee' then
    update invoices set payer_status = 'a_envoyer', rejection_reason = null where id = i.id;
  elsif p_outcome = 'patient' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Indiquez pourquoi la part de l''organisme est facturée au patient'; end if;
    update invoices set payer_id = null, coverage_rate = 0, payer_status = 'na', no_coverage = true where id = i.id;
  else raise exception 'Traitement inconnu'; end if;
  update claim_rejections set resolution_note = nullif(trim(p_note), '') where invoice_id = i.id and resolved_at is not null
    and id = (select id from claim_rejections where invoice_id = i.id order by resolved_at desc nulls last limit 1);
end $$;
revoke all on function claim_rejection_resolve(uuid, text, text) from public, anon;
grant execute on function claim_rejection_resolve(uuid, text, text) to authenticated;
