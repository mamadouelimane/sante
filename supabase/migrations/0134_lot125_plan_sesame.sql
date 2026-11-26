-- Lot 125 : Plan Sésame (gratuité des soins des personnes de 60 ans et plus) et autres gratuités de l'État.
--   1. Parcours de soins : un dispositif peut exiger une référence (fiche de référence entrante de moins de 30 jours),
--      sauf passage aux urgences ; sans référence, la facture est bloquée au contrôle avant envoi. Option désactivée par
--      défaut : à activer selon la convention signée avec SEN-CSU.
--   2. Convention : un dispositif peut appliquer la convention de son organisme (taux ou exclusion par type de
--      prestation, lot 123), par exemple pour les médicaments hors liste. Désactivé par défaut (gratuité totale).
--   3. Créances de l'État par ancienneté (à transmettre, transmis non réglés à 0-90, 90-180, 180-365 jours, plus d'un
--      an, rejetés) et relevé détaillé exportable, pour le suivi et la négociation des remboursements avec SEN-CSU.
-- La priorité des couvertures est inchangée : l'organisme propre du patient (IPRES, IPM, mutuelle…) passe avant la
-- gratuité d'âge, appliquée seulement à défaut.

alter table free_care_schemes add column if not exists requires_referral boolean not null default false;
alter table free_care_schemes add column if not exists use_convention boolean not null default false;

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
    if (v_inv.free_care_scheme_id is null or coalesce((select use_convention from free_care_schemes where id = v_inv.free_care_scheme_id), false))
       and v_sub > 0 and exists (select 1 from payer_rules where payer_id = v_inv.payer_id) then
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

-- Contrôle avant envoi : + référence manquante pour une gratuité qui l'exige (parcours de soins), sauf urgences.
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
        case when inv.free_care_scheme_id is not null
              and coalesce((select requires_referral from free_care_schemes where id = inv.free_care_scheme_id), false)
              and not exists (select 1 from referrals r where r.patient_id = inv.patient_id and r.clinic_id = inv.clinic_id and r.direction = 'entrante'
                                and r.status not in ('annulee', 'refusee') and r.referred_at::date between inv.issued_at::date - 30 and inv.issued_at::date)
              and not exists (select 1 from er_visits e where e.patient_id = inv.patient_id and e.clinic_id = inv.clinic_id
                                and e.arrived_at::date between inv.issued_at::date - 1 and inv.issued_at::date)
             then 'reference_manquante' end,
        case when inv.issued_at < now() - make_interval(days => greatest((select delay_days from y), 90)) then 'depot_tardif' end,
        case when exists (select 1 from invoices o where o.patient_id = inv.patient_id and o.payer_id = inv.payer_id and o.payer_status = 'rejetee' and o.id <> inv.id) then 'rejets_anterieurs' end
      ], null) issues
    from inv
  )
  select inv.id, inv.number, inv.issued_at, inv.patient_id, inv.last_name || ' ' || inv.first_name, inv.file_number, inv.payer_amount,
    chk.issues, chk.issues && array['droits_expires', 'organisme_change', 'sans_numero', 'doublon', 'bon_manquant', 'reference_manquante']
  from inv join chk on chk.id = inv.id
  where has_role('admin', 'caisse', 'direction', 'comptable')
  order by cardinality(chk.issues) desc, inv.issued_at;
$$;


create or replace function free_care_receivables()
returns table(scheme_id uuid, code text, name text, a_transmettre bigint, j0_90 bigint, j90_180 bigint, j180_365 bigint, plus_1_an bigint,
              rejete bigint, total_du bigint, factures bigint, plus_ancienne date)
language sql stable security definer set search_path = public as $$
  select f.id, f.code, f.name,
    coalesce(sum(i.payer_amount) filter (where i.payer_status in ('na', 'a_envoyer')), 0),
    coalesce(sum(i.payer_amount) filter (where i.payer_status = 'envoyee' and i.issued_at >= now() - interval '90 days'), 0),
    coalesce(sum(i.payer_amount) filter (where i.payer_status = 'envoyee' and i.issued_at < now() - interval '90 days' and i.issued_at >= now() - interval '180 days'), 0),
    coalesce(sum(i.payer_amount) filter (where i.payer_status = 'envoyee' and i.issued_at < now() - interval '180 days' and i.issued_at >= now() - interval '365 days'), 0),
    coalesce(sum(i.payer_amount) filter (where i.payer_status = 'envoyee' and i.issued_at < now() - interval '365 days'), 0),
    coalesce(sum(i.payer_amount) filter (where i.payer_status = 'rejetee'), 0),
    coalesce(sum(i.payer_amount), 0), count(i.id), min(i.issued_at)::date
  from free_care_schemes f
  left join invoices i on i.free_care_scheme_id = f.id and i.status <> 'annulee' and i.payer_status <> 'payee' and i.payer_amount > 0
  where f.clinic_id = current_clinic_id() and has_role('admin', 'direction', 'comptable', 'caisse')
  group by f.id, f.code, f.name
  order by coalesce(sum(i.payer_amount), 0) desc, f.name
$$;
revoke all on function free_care_receivables() from public, anon;
grant execute on function free_care_receivables() to authenticated;
