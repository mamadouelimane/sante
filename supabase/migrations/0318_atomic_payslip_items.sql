create function public.save_payslip_item(
  p_slip uuid, p_item uuid, p_kind text, p_label text, p_amount bigint
) returns void
language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  run_status text;
begin
  if c is null or not coalesce(has_role('admin','rh'), false) then
    raise exception 'Réservé aux ressources humaines';
  end if;

  -- Sérialise la modification et le recalcul avec la validation de cette paie.
  select r.status into run_status
  from payslips s join pay_runs r on r.id = s.run_id
  where s.id = p_slip and s.clinic_id = c and r.clinic_id = c
  for update of r;
  if not found then raise exception 'Bulletin introuvable'; end if;
  if run_status <> 'brouillon' then raise exception 'Paie validée : modification impossible'; end if;

  if p_item is null then
    if p_kind is null or p_kind not in ('gain', 'gain_exonere', 'retenue')
      or nullif(trim(p_label), '') is null or p_amount is null or p_amount <= 0 then
      raise exception 'Nature, libellé et montant positif obligatoires';
    end if;
    insert into payslip_items(clinic_id, payslip_id, kind, label, amount)
    values (c, p_slip, p_kind, trim(p_label), p_amount);
  else
    delete from payslip_items where id = p_item and payslip_id = p_slip and clinic_id = c;
    if not found then raise exception 'Élément introuvable sur ce bulletin'; end if;
  end if;

  perform recompute_payslip(p_slip);
end $$;

revoke all on function public.save_payslip_item(uuid, uuid, text, text, bigint) from public, anon;
grant execute on function public.save_payslip_item(uuid, uuid, text, text, bigint) to authenticated;
