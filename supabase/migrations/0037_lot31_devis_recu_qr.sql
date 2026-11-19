-- Lot 31 : devis (estimation avant soins, transformable en facture) et reçu vérifiable par QR code (anti-fraude).

create table if not exists quotes (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  number integer not null default 0,
  patient_id uuid not null references patients(id) on delete restrict,
  title text not null check (length(trim(title)) between 3 and 200),
  valid_until date not null default (current_date + 30),
  payer_id uuid references payers(id) on delete set null,
  coverage_rate integer not null default 0 check (coverage_rate between 0 and 100),
  discount integer not null default 0 check (discount >= 0),
  notes text,
  status text not null default 'brouillon' check (status in ('brouillon', 'remis', 'accepte', 'refuse', 'facture')),
  invoice_id uuid references invoices(id) on delete set null,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists quote_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  quote_id uuid not null references quotes(id) on delete cascade,
  kind text not null default 'acte' check (kind in ('consultation', 'service', 'forfait', 'examen', 'autre', 'medicament', 'sejour', 'acte')),
  ref_id uuid,
  label text not null check (length(trim(label)) >= 2),
  quantity integer not null default 1 check (quantity > 0),
  unit_price integer not null check (unit_price >= 0)
);
create index if not exists quote_items_quote on quote_items(quote_id);
create index if not exists quotes_clinic on quotes(clinic_id, created_at desc);

create or replace function quotes_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.number := next_counter(new.clinic_id, 'devis'); end if;
  -- un devis transformé en facture est figé
  if tg_op = 'UPDATE' and old.status = 'facture' and row(new.*) is distinct from row(old.*) and new.patient_id = old.patient_id then
    raise exception 'Devis déjà facturé : il ne se modifie plus';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists quotes_before_trg on quotes;
create trigger quotes_before_trg before insert or update on quotes for each row execute function quotes_before();
revoke execute on function quotes_before() from public, anon, authenticated;

alter table quotes enable row level security;
alter table quote_items enable row level security;
drop policy if exists quotes_select on quotes;
drop policy if exists quotes_write on quotes;
drop policy if exists quote_items_select on quote_items;
drop policy if exists quote_items_write on quote_items;
create policy quotes_select on quotes for select using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','direction','medecin','comptable'));
create policy quotes_write on quotes for all using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','medecin'))
  with check (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','medecin'));
create policy quote_items_select on quote_items for select using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','direction','medecin','comptable'));
-- lignes modifiables tant que le devis n'est pas facturé
create policy quote_items_write on quote_items for all using (clinic_id = current_clinic_id() and has_role('admin','caisse','accueil','medecin')
    and exists (select 1 from quotes q where q.id = quote_id and q.status in ('brouillon', 'remis')))
  with check (clinic_id = current_clinic_id() and exists (select 1 from quotes q where q.id = quote_id and q.status in ('brouillon', 'remis')));
grant select, insert, update, delete on quotes, quote_items to authenticated;
revoke all on quotes, quote_items from anon;
grant all on quotes, quote_items to service_role;
do $$ declare t text; begin
  foreach t in array array['quotes','quote_items'] loop
    execute format('drop trigger if exists %1$s_audit on %1$s', t);
    execute format('create trigger %1$s_audit after insert or update or delete on %1$s for each row execute function trg_audit()', t);
  end loop;
end $$;

-- transformation en facture : mêmes lignes et même remise ; la facture applique ensuite les règles habituelles (tiers payant, gratuités)
create or replace function quote_to_invoice(p_quote uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare q quotes; v uuid;
begin
  if not has_role('admin', 'caisse') then raise exception 'Facturation réservée à la caisse'; end if;
  select * into q from quotes where id = p_quote and clinic_id = current_clinic_id() for update;
  if q.id is null then raise exception 'Devis introuvable'; end if;
  if q.status = 'facture' then raise exception 'Devis déjà facturé'; end if;
  if q.status = 'refuse' then raise exception 'Devis refusé par le patient'; end if;
  if not exists (select 1 from quote_items where quote_id = p_quote) then raise exception 'Devis sans ligne'; end if;
  insert into invoices(clinic_id, patient_id, discount, created_by) values (q.clinic_id, q.patient_id, q.discount, auth.uid()) returning id into v;
  insert into invoice_items(invoice_id, clinic_id, kind, ref_id, label, quantity, unit_price)
    select v, q.clinic_id, kind, ref_id, label, quantity, unit_price from quote_items where quote_id = p_quote;
  perform recompute_invoice(v);
  update quotes set status = 'facture', invoice_id = v where id = p_quote;
  return v;
end $$;
revoke execute on function quote_to_invoice(uuid) from public, anon;
grant execute on function quote_to_invoice(uuid) to authenticated;

-- ---------------------------------------------------------------- reçu vérifiable
alter table invoices add column if not exists verification_code text unique default upper(substr(md5(gen_random_uuid()::text), 1, 10));
update invoices set verification_code = upper(substr(md5(gen_random_uuid()::text), 1, 10)) where verification_code is null;
alter table invoices alter column verification_code set not null;

-- vérification publique d'une facture ou d'un reçu (organismes payeurs, patients) : montants et paiements, sans les actes
create or replace function verify_invoice(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('number', i.number, 'clinic', c.name, 'issued_at', i.issued_at, 'total', i.total, 'payer_amount', i.payer_amount,
    'patient_amount', i.patient_amount, 'paid', i.paid, 'status', i.status,
    'patient_initials', upper(left(p.first_name, 1)) || '. ' || upper(left(p.last_name, 1)) || '.',
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('at', pm.paid_at, 'amount', pm.amount, 'method', pm.method) order by pm.paid_at), '[]') from payments pm where pm.invoice_id = i.id))
  from invoices i join clinics c on c.id = i.clinic_id join patients p on p.id = i.patient_id
  where i.verification_code = upper(trim(p_code)) and length(trim(p_code)) = 10;
$$;
revoke execute on function verify_invoice(text) from public;
grant execute on function verify_invoice(text) to anon, authenticated;
