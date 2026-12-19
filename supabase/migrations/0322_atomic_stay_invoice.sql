-- La facture et toutes ses lignes sont enregistrées ensemble, après calcul sous verrou.
create function public.bill_admission_stay(p_admission uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  a admissions%rowtype;
  invoice uuid;
begin
  if c is null or not has_role('admin','accueil','caisse') then raise exception 'Accès facturation requis'; end if;
  select * into a from admissions where id = p_admission and clinic_id = c
    and (staff_scope_wards() is null or ward_id = any(staff_scope_wards()));
  if not found then raise exception 'Séjour introuvable'; end if;
  perform pg_advisory_xact_lock(hashtextextended(c::text || ':' || a.patient_id::text || ':actes-externes', 0));
  select * into a from admissions where id = p_admission and clinic_id = c
    and (staff_scope_wards() is null or ward_id = any(staff_scope_wards())) for update;
  if not found then raise exception 'Séjour introuvable'; end if;

  insert into invoices(clinic_id, patient_id, created_by, admission_id)
  values(c, a.patient_id, auth.uid(), a.id) returning id into invoice;

  insert into invoice_items(clinic_id, invoice_id, kind, ref_id, label, quantity, unit_price, base_price)
  with billed as materialized (
    select l.ref_id, sum(l.quantity) as qty
    from invoice_items l join invoices inv on inv.id = l.invoice_id
    where inv.clinic_id = c and inv.patient_id = a.patient_id and inv.status <> 'annulee' and l.ref_id is not null
    group by l.ref_id
  ), stay as materialized (
    select s.ref, s.kind, s.label, sum(s.days) as qty, s.unit_price
    from stay_charges(a.id) s group by s.ref, s.kind, s.label, s.unit_price
  ), net_stay as (
    select s.*, greatest(s.qty - coalesce(b.qty,0),0) as remaining
    from stay s left join billed b on b.ref_id = s.ref
  ), ranked as (
    select s.*, coalesce(sum(s.remaining) filter (where s.kind = 'sejour')
      over (order by s.ref rows between unbounded preceding and 1 preceding),0) as prior_days
    from net_stay s
  ), charges as (
    select s.kind, s.ref, s.label,
      s.remaining - case when s.kind = 'sejour'
        then greatest(0, coalesce((select qty from billed where ref_id = a.id),0) - s.prior_days)
        else 0 end as qty, s.unit_price, null::integer as base_price
    from ranked s
    where s.unit_price > 0
    union all
    select 'sejour', a.id, 'Journées d''hospitalisation — ' || w.name,
      greatest(1, ceil(extract(epoch from coalesce(a.discharged_at, now()) - a.admitted_at) / 86400)::integer)
        - coalesce(b.qty,0), w.daily_rate, null
    from wards w left join billed b on b.ref_id = a.id
    where w.id = a.ward_id and w.clinic_id = c and not exists(select 1 from stay)
    union all
    select 'medicament', i.id, trim(concat_ws(' ', d.dci, d.form, d.strength)),
      i.dispensed - coalesce(b.qty,0), d.price, null
    from prescriptions r join prescription_items i on i.prescription_id = r.id
    join drugs d on d.id = i.drug_id and d.clinic_id = c
    left join billed b on b.ref_id = i.id
    where r.admission_id = a.id and r.clinic_id = c and i.clinic_id = c
    union all
    select u.kind, u.ref_id, u.label, u.quantity, u.unit_price, u.unit_price
    from unbilled_items(a.patient_id, a.id) u
  )
  select c, invoice, s.kind, s.ref, s.label,
    (case when s.kind = 'forfait' then 1 else s.qty end)::integer, s.unit_price, s.base_price
  from charges s where s.qty > 0
  order by s.kind, s.ref;
  if not found then raise exception 'Tout est déjà facturé pour ce séjour.'; end if;
  return invoice;
end $$;
revoke all on function public.bill_admission_stay(uuid) from public, anon;
grant execute on function public.bill_admission_stay(uuid) to authenticated;

-- Projection financière du séjour. Le contenu du dossier clinique est exclu.
create function public.stay_billing_cases(p_query text)
returns table(id uuid, number integer, patient_name text, file_number text, ward_name text,
  admitted_at timestamptz, discharged_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.id, a.number, concat_ws(' ', p.first_name, p.last_name), p.file_number, w.name,
    a.admitted_at, a.discharged_at
  from admissions a join patients p on p.id = a.patient_id and p.clinic_id = a.clinic_id
  join wards w on w.id = a.ward_id and w.clinic_id = a.clinic_id
  where a.clinic_id = current_clinic_id() and has_role('admin','accueil','caisse')
    and (staff_scope_wards() is null or a.ward_id = any(staff_scope_wards()))
    and (p_query = '' or a.number::text = p_query
      or strpos(lower(concat_ws(' ', p.first_name, p.last_name, p.file_number)), lower(p_query)) > 0)
  order by coalesce(a.discharged_at, a.admitted_at) desc, a.id
  limit 30
$$;
revoke all on function public.stay_billing_cases(text) from public, anon;
grant execute on function public.stay_billing_cases(text) to authenticated;
