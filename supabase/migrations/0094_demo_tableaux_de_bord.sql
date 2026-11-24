-- Démonstration : chefs de service, objectifs et bordereaux d'organismes pour les tableaux de bord (lot 90).
create or replace function seed_demo_dashboards(p_clinic uuid) returns text
language plpgsql security definer set search_path = public as $$
declare r record; m int; b uuid; tot bigint; ok bigint; sent timestamptz; nb int := 0; y int := extract(year from current_date)::int; k jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Établissement de démonstration uniquement'; end if;
  if exists (select 1 from dashboard_targets where clinic_id = p_clinic) then return 'déjà fait'; end if;

  -- chefs de service et majors : les comptes de démonstration encadrent leur propre service
  update departments d set head_id = p.id from profiles p
    where d.clinic_id = p_clinic and p.clinic_id = p_clinic and p.department_id = d.id and p.role = 'medecin' and p.email like 'demo.medecin%' and d.head_id is null;
  update departments d set nurse_manager_id = p.id from profiles p
    where d.clinic_id = p_clinic and p.clinic_id = p_clinic and p.department_id = d.id and p.email = 'demo.infirmier@gravity-sante.sn' and d.nurse_manager_id is null;

  -- objectifs de recettes : 8 % au-dessus des 12 derniers mois, arrondis à 100 000 FCFA
  update departments d set revenue_target = x.t from (
    select ii.department_id, (round(sum(ii.quantity::numeric * ii.unit_price) * 1.08 / 100000) * 100000)::bigint t
    from invoice_items ii join invoices i on i.id = ii.invoice_id
    where i.clinic_id = p_clinic and i.status <> 'annulee' and i.issued_at > now() - interval '12 months' and ii.department_id is not null
    group by 1) x
  where d.id = x.department_id and d.clinic_id = p_clinic and coalesce(d.revenue_target, 0) = 0 and x.t > 0;

  -- objectifs de l'établissement : 5 % au-dessus de la moyenne des trois derniers mois complets
  select jsonb_build_object(
      'consultations', round(avg((kpi_month(p_clinic, (date_trunc('month', current_date) - make_interval(months => g))::date)->>'consultations')::numeric) * 1.05),
      'admissions', round(avg((kpi_month(p_clinic, (date_trunc('month', current_date) - make_interval(months => g))::date)->>'admissions')::numeric) * 1.05),
      'facture', round(avg((kpi_month(p_clinic, (date_trunc('month', current_date) - make_interval(months => g))::date)->>'facture')::numeric) * 1.05 / 100000) * 100000)
    into k from generate_series(1, 3) g;
  insert into dashboard_targets(clinic_id, year, indicator, value) values
    (p_clinic, y, 'consultations', greatest(1, (k->>'consultations')::numeric)), (p_clinic, y, 'admissions', greatest(1, (k->>'admissions')::numeric)),
    (p_clinic, y, 'facture', greatest(100000, (k->>'facture')::numeric)), (p_clinic, y, 'taux_occupation', 75), (p_clinic, y, 'dms', 6),
    (p_clinic, y, 'taux_recouvrement', 85), (p_clinic, y, 'attente_urgences_min', 30), (p_clinic, y, 'mortalite', 4);

  -- bordereaux des organismes : envoyés chaque mois, réglés avec un délai propre à chaque organisme, quelques rejets
  for r in select id, coalesce(delay_days, 60) delay, kind from payers where clinic_id = p_clinic and active loop
    for m in reverse 6 .. 1 loop
      select coalesce(sum(payer_amount), 0) into tot from invoices
        where clinic_id = p_clinic and payer_id = r.id and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0
          and issued_at >= date_trunc('month', current_date) - make_interval(months => m) and issued_at < date_trunc('month', current_date) - make_interval(months => m - 1);
      continue when tot = 0;
      sent := date_trunc('month', current_date) - make_interval(months => m - 1) + interval '6 days 10 hours';
      continue when sent > now();
      insert into claim_batches(clinic_id, payer_id, number, total, status, sent_at, created_at)
        values (p_clinic, r.id, next_counter(p_clinic, 'batch'), tot, 'envoyee', sent, sent) returning id into b;
      update invoices set batch_id = b, payer_status = 'envoyee'
        where clinic_id = p_clinic and payer_id = r.id and payer_status = 'a_envoyer' and status <> 'annulee' and payer_amount > 0
          and issued_at >= date_trunc('month', current_date) - make_interval(months => m) and issued_at < date_trunc('month', current_date) - make_interval(months => m - 1);
      -- réglé si le délai de l'organisme (plus ou moins quelques semaines selon son sérieux) est écoulé
      if sent + make_interval(days => r.delay + case r.kind when 'csu' then 20 when 'etat' then 45 when 'assurance' then 10 else -5 end) < now() then
        update invoices set payer_status = 'rejetee', batch_id = null, rejection_reason = 'Acte hors convention ou pièce justificative manquante'
          where batch_id = b and id in (select id from invoices where batch_id = b order by id limit greatest(1, (select count(*) from invoices where batch_id = b) / 30));
        update invoices set payer_status = 'payee' where batch_id = b;
        select coalesce(sum(payer_amount), 0) into ok from invoices where batch_id = b;
        update claim_batches set paid_amount = ok, settled_at = sent + make_interval(days => r.delay + case r.kind when 'csu' then 20 when 'etat' then 45 when 'assurance' then 10 else -5 end),
          status = case when ok >= tot then 'payee' else 'partielle' end, payment_reference = 'VIR-' || number where id = b;
      end if;
      nb := nb + 1;
    end loop;
  end loop;
  return format('objectifs posés, %s bordereau(x), %s chef(s) de service', nb, (select count(*) from departments where clinic_id = p_clinic and head_id is not null));
end $$;
revoke all on function seed_demo_dashboards(uuid) from public, anon, authenticated;
grant execute on function seed_demo_dashboards(uuid) to service_role;
