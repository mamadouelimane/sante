-- Lot 41 : détection des factures à risque de rejet avant l'envoi du bordereau à l'organisme.
-- Règles : droits expirés à la date des soins, droits CSU non vérifiés, numéro d'adhérent manquant,
-- diagnostic (CIM-10) absent, doublon, taux différent de celui de l'organisme, dépôt tardif,
-- rejets antérieurs du même organisme pour ce patient. Les factures bloquantes peuvent être
-- écartées du bordereau et corrigées avant le suivant.

create or replace function invoice_claim_risks(p_payer uuid)
returns table (invoice_id uuid, number integer, issued_at timestamptz, patient_id uuid, patient_name text, file_number text,
               payer_amount integer, issues text[], blocking boolean)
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
        case when inv.issued_at < now() - make_interval(days => greatest((select delay_days from y), 90)) then 'depot_tardif' end,
        case when exists (select 1 from invoices o where o.patient_id = inv.patient_id and o.payer_id = inv.payer_id and o.payer_status = 'rejetee' and o.id <> inv.id) then 'rejets_anterieurs' end
      ], null) issues
    from inv
  )
  select inv.id, inv.number, inv.issued_at, inv.patient_id, inv.last_name || ' ' || inv.first_name, inv.file_number, inv.payer_amount,
    chk.issues, chk.issues && array['droits_expires', 'organisme_change', 'sans_numero', 'doublon']
  from inv join chk on chk.id = inv.id
  where has_role('admin', 'caisse', 'direction', 'comptable')
  order by cardinality(chk.issues) desc, inv.issued_at;
$$;
revoke execute on function invoice_claim_risks(uuid) from public, anon;
grant execute on function invoice_claim_risks(uuid) to authenticated;

-- bordereau en écartant les factures choisies (elles restent « à transmettre » pour le suivant)
create or replace function create_claim_batch(p_payer uuid, p_exclude uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; v_total integer;
begin
  if not has_role('admin','caisse') then raise exception 'Réservé à la facturation'; end if;
  select coalesce(sum(payer_amount), 0) into v_total from invoices
    where clinic_id = current_clinic_id() and payer_id = p_payer and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0
      and not (id = any(coalesce(p_exclude, '{}')));
  if v_total = 0 then raise exception 'Aucune facture à transmettre pour cet organisme'; end if;
  insert into claim_batches(clinic_id, payer_id, number, total, created_by)
    values (current_clinic_id(), p_payer, next_counter(current_clinic_id(), 'batch'), v_total, auth.uid()) returning id into v;
  update invoices set batch_id = v, payer_status = 'envoyee'
    where clinic_id = current_clinic_id() and payer_id = p_payer and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0
      and not (id = any(coalesce(p_exclude, '{}')));
  return v;
end $$;
revoke execute on function create_claim_batch(uuid, uuid[]) from public, anon;
grant execute on function create_claim_batch(uuid, uuid[]) to authenticated;
