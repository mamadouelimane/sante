create view public.current_supplier_qualifications
with (security_invoker = true) as
select distinct on (clinic_id, supplier_id, family)
  clinic_id, supplier_id, family, decision, valid_until, decided_at,
  coalesce(valid_until < (now() at time zone 'Africa/Dakar')::date
    and decision in ('qualifie','conditionnel'), false) as expired
from public.supplier_qualifications
order by clinic_id, supplier_id, family, id desc;

revoke all on public.current_supplier_qualifications from public, anon, authenticated;
grant select on public.current_supplier_qualifications to authenticated;
