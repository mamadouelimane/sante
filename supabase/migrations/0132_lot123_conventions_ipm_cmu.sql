-- Lot 123 : conventions de tiers payant (IPM, mutuelles CMU, assurances).
--   1. Convention par type de prestation : taux propre ou exclusion (consultation, acte, examen, médicament, séjour,
--      service). Sans convention, le taux général de l'organisme s'applique comme avant.
--   2. Plafond annuel par bénéficiaire (année civile) : la part de l'organisme est écrêtée, l'excédent passe au
--      patient ; le montant écrêté est conservé sur la facture.
--   3. Bons de prise en charge (IPM) : numéro, validité, montant maximal ; si l'organisme les exige, une facture sans
--      bon est bloquée au contrôle avant envoi du bordereau.
-- Les gratuités de l'État (Plan Sésame, moins de 5 ans…) ne sont jamais concernées : prise en charge à 100 %.

alter table payers add column if not exists annual_ceiling integer;
alter table payers add column if not exists voucher_required boolean not null default false;
alter table payers drop constraint if exists payers_annual_ceiling_check;
alter table payers add constraint payers_annual_ceiling_check check (annual_ceiling is null or annual_ceiling > 0);

create table if not exists payer_rules (
  payer_id uuid not null references payers(id) on delete cascade,
  clinic_id uuid not null references clinics(id),
  kind text not null check (kind in ('consultation', 'acte', 'examen', 'medicament', 'sejour', 'service')),
  covered boolean not null default true,
  rate integer check (rate is null or rate between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (payer_id, kind)
);
select apply_tenant_policies('payer_rules', array['admin']::staff_role[]);

create table if not exists care_vouchers (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id),
  payer_id uuid not null references payers(id),
  patient_id uuid not null references patients(id),
  number text not null check (length(trim(number)) between 2 and 40),
  issued_on date not null default current_date,
  valid_until date not null,
  max_amount integer check (max_amount is null or max_amount > 0),
  note text,
  status text not null default 'valide' check (status in ('valide', 'utilise', 'annule')),
  invoice_id uuid references invoices(id),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  check (valid_until >= issued_on),
  unique (payer_id, number)
);
create index if not exists care_vouchers_patient on care_vouchers(patient_id, status);
select apply_tenant_policies('care_vouchers', array['admin', 'caisse', 'accueil', 'comptable']::staff_role[]);
drop trigger if exists care_vouchers_audit on care_vouchers;
create trigger care_vouchers_audit after insert or update or delete on care_vouchers for each row execute function trg_audit();

alter table invoices add column if not exists voucher_id uuid references care_vouchers(id);
alter table invoices add column if not exists ceiling_capped integer not null default 0;

-- Montant pris en charge par l'organisme d'une facture, selon la convention, le plafond annuel et le bon.
create or replace function recompute_invoice(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sub integer; v_paid integer; v_inv invoices%rowtype; v_total integer; v_payer integer; v_patient integer;
        y payers%rowtype; v_cov numeric; v_used integer; v_capped integer := 0; v_max integer;
begin
  select * into v_inv from invoices where id = p_invoice for update;
  if not found then return; end if;
  select coalesce(sum(quantity * unit_price),0) into v_sub from invoice_items where invoice_id = p_invoice;
  select coalesce(sum(amount),0) into v_paid from payments where invoice_id = p_invoice;
  v_total := greatest(v_sub - v_inv.discount, 0);
  if v_inv.payer_id is null then
    v_payer := 0;
  else
    select * into y from payers where id = v_inv.payer_id;
    if v_inv.free_care_scheme_id is null and v_sub > 0 and exists (select 1 from payer_rules where payer_id = v_inv.payer_id) then
      -- convention : taux par type de prestation (remise répartie au prorata)
      select sum(it.quantity * it.unit_price * case when r.kind is null then v_inv.coverage_rate when r.covered then coalesce(r.rate, v_inv.coverage_rate) else 0 end / 100.0)
        into v_cov
      from invoice_items it left join payer_rules r on r.payer_id = v_inv.payer_id and r.kind = it.kind
      where it.invoice_id = p_invoice;
      v_payer := round(coalesce(v_cov, 0) * v_total / v_sub)::integer;
    else
      v_payer := round(v_total * v_inv.coverage_rate / 100.0)::integer;
    end if;
    if v_inv.free_care_scheme_id is null then
      if y.annual_ceiling is not null then
        select coalesce(sum(payer_amount), 0) into v_used from invoices
         where patient_id = v_inv.patient_id and payer_id = v_inv.payer_id and id <> p_invoice and status <> 'annulee'
           and free_care_scheme_id is null and extract(year from issued_at) = extract(year from v_inv.issued_at);
        if v_payer > greatest(y.annual_ceiling - v_used, 0) then
          v_capped := v_payer - greatest(y.annual_ceiling - v_used, 0);
          v_payer := greatest(y.annual_ceiling - v_used, 0);
        end if;
      end if;
      if v_inv.voucher_id is not null then
        select max_amount into v_max from care_vouchers where id = v_inv.voucher_id;
        if v_max is not null and v_payer > v_max then v_capped := v_capped + (v_payer - v_max); v_payer := v_max; end if;
      end if;
    end if;
  end if;
  v_patient := v_total - v_payer;
  update invoices set
    subtotal = v_sub, total = v_total, payer_amount = v_payer, patient_amount = v_patient, paid = v_paid, ceiling_capped = v_capped,
    status = case
      when v_inv.status = 'annulee' then 'annulee'
      when v_paid >= v_patient and exists (select 1 from invoice_items where invoice_id = p_invoice) then 'payee'
      when v_paid > 0 then 'partielle'
      else 'impayee' end,
    updated_at = now()
  where id = p_invoice;
end $$;

-- Rattacher un bon de prise en charge à une facture (même patient, même organisme, bon valide à la date des soins).
create or replace function attach_voucher(p_invoice uuid, p_voucher uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i invoices%rowtype; v care_vouchers%rowtype;
begin
  if not has_role('admin', 'caisse', 'accueil', 'comptable') then raise exception 'Accès refusé'; end if;
  select * into i from invoices where id = p_invoice and clinic_id = current_clinic_id() for update;
  if not found then raise exception 'Facture introuvable'; end if;
  if i.status = 'annulee' or i.batch_id is not null then raise exception 'Facture annulée ou déjà dans un bordereau'; end if;
  if i.voucher_id is not null then
    update care_vouchers set status = 'valide', invoice_id = null where id = i.voucher_id and invoice_id = p_invoice;
  end if;
  if p_voucher is null then
    update invoices set voucher_id = null where id = p_invoice;
  else
    select * into v from care_vouchers where id = p_voucher and clinic_id = i.clinic_id for update;
    if not found then raise exception 'Bon introuvable'; end if;
    if v.patient_id <> i.patient_id or v.payer_id is distinct from i.payer_id then raise exception 'Ce bon concerne un autre patient ou un autre organisme'; end if;
    if v.status <> 'valide' then raise exception 'Bon déjà utilisé ou annulé'; end if;
    if i.issued_at::date not between v.issued_on and v.valid_until then raise exception 'Bon non valable à la date des soins (du % au %)', to_char(v.issued_on, 'DD/MM/YYYY'), to_char(v.valid_until, 'DD/MM/YYYY'); end if;
    update care_vouchers set status = 'utilise', invoice_id = p_invoice where id = p_voucher;
    update invoices set voucher_id = p_voucher where id = p_invoice;
  end if;
  perform recompute_invoice(p_invoice);
end $$;
revoke all on function attach_voucher(uuid, uuid) from public, anon;
grant execute on function attach_voucher(uuid, uuid) to authenticated;

-- Changement de convention, de plafond ou de bon requis : recalcul des factures encore modifiables de l'organisme.
create or replace function payer_recompute_open(p_payer uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; r record;
begin
  if not has_role('admin') then raise exception 'Accès refusé'; end if;
  for r in select id from invoices where payer_id = p_payer and clinic_id = current_clinic_id() and status <> 'annulee'
            and batch_id is null and payer_status in ('na', 'a_envoyer') order by issued_at loop
    perform recompute_invoice(r.id); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function payer_recompute_open(uuid) from public, anon;
grant execute on function payer_recompute_open(uuid) to authenticated;

-- Consommation annuelle d'un bénéficiaire auprès de son organisme.
create or replace function payer_consumption(p_patient uuid, p_payer uuid, p_year integer default extract(year from current_date)::int)
returns table(used bigint, ceiling integer, remaining bigint, capped bigint, invoices bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(i.payer_amount), 0), y.annual_ceiling,
         case when y.annual_ceiling is null then null else greatest(y.annual_ceiling - coalesce(sum(i.payer_amount), 0), 0) end,
         coalesce(sum(i.ceiling_capped), 0), count(i.id)
  from payers y left join invoices i on i.payer_id = y.id and i.patient_id = p_patient and i.status <> 'annulee'
       and i.free_care_scheme_id is null and extract(year from i.issued_at) = p_year
  where y.id = p_payer and y.clinic_id = current_clinic_id()
    and has_role('admin', 'caisse', 'accueil', 'comptable', 'direction', 'medecin')
  group by y.annual_ceiling
$$;
revoke all on function payer_consumption(uuid, uuid, integer) from public, anon;
grant execute on function payer_consumption(uuid, uuid, integer) to authenticated;

-- Contrôle avant envoi : bon manquant (bloquant), plafond atteint (information).
create or replace function invoice_claim_risks(p_payer uuid)
returns table(invoice_id uuid, number integer, issued_at timestamptz, patient_id uuid, patient_name text, file_number text, payer_amount integer, issues text[], blocking boolean)
language sql stable security definer set search_path = public as $$
  with y as (select * from payers where id = p_payer and clinic_id = current_clinic_id()),
  inv as (
    select i.*, p.first_name, p.last_name, p.file_number, p.member_number, p.rights_until, p.payer_id as patient_payer
    from invoices i join patients p on p.id = i.patient_id
    where i.clinic_id = current_clinic_id() and i.payer_id = p_payer and i.payer_status = 'a_envoyer' and i.status <> 'annulee' and i.payer_amount > 0
  ), chk as (
    select inv.id,
      array_remove(array[
        case when inv.rights_until is not null and inv.rights_until < inv.issued_at::date then 'droits_expires' end,
        case when inv.patient_payer is distinct from inv.payer_id and inv.free_care_scheme_id is null then 'organisme_change' end,
        case when (select kind from y) in ('csu', 'ipm', 'assurance') and inv.free_care_scheme_id is null and coalesce(trim(inv.member_number), '') = '' then 'sans_numero' end,
        case when (select voucher_required from y) and inv.free_care_scheme_id is null and inv.voucher_id is null then 'bon_manquant' end,
        case when (select kind from y) = 'csu' and inv.free_care_scheme_id is null and not exists (
          select 1 from coverage_checks k where k.patient_id = inv.patient_id and k.result = 'ouverts'
            and k.checked_at between inv.issued_at - interval '30 days' and inv.issued_at + interval '1 day') then 'droits_non_verifies' end,
        case when not exists (
          select 1 from diagnoses d where d.patient_id = inv.patient_id and d.status <> 'errone'
            and ((inv.visit_id is not null and d.visit_id = inv.visit_id) or (inv.admission_id is not null and d.admission_id = inv.admission_id)
                 or d.created_at::date between inv.issued_at::date - 1 and inv.issued_at::date + 1)) then 'sans_diagnostic' end,
        case when exists (
          select 1 from invoices o where o.id <> inv.id and o.patient_id = inv.patient_id and o.payer_id = inv.payer_id and o.status <> 'annulee'
            and o.issued_at::date = inv.issued_at::date and o.total = inv.total) then 'doublon' end,
        case when inv.free_care_scheme_id is null and inv.coverage_rate <> (select rate from y) and inv.coverage_rate <> 100 then 'taux_different' end,
        case when inv.ceiling_capped > 0 then 'plafond_atteint' end,
        case when inv.issued_at < now() - make_interval(days => greatest((select delay_days from y), 90)) then 'depot_tardif' end,
        case when exists (select 1 from invoices o where o.patient_id = inv.patient_id and o.payer_id = inv.payer_id and o.payer_status = 'rejetee' and o.id <> inv.id) then 'rejets_anterieurs' end
      ], null) issues
    from inv
  )
  select inv.id, inv.number, inv.issued_at, inv.patient_id, inv.last_name || ' ' || inv.first_name, inv.file_number, inv.payer_amount,
    chk.issues, chk.issues && array['droits_expires', 'organisme_change', 'sans_numero', 'doublon', 'bon_manquant']
  from inv join chk on chk.id = inv.id
  where has_role('admin', 'caisse', 'direction', 'comptable')
  order by cardinality(chk.issues) desc, inv.issued_at;
$$;

grant select, insert, update, delete on payer_rules, care_vouchers to authenticated;
grant all on payer_rules, care_vouchers to service_role;
grant select on specialty_followup_rules to authenticated;
