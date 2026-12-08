-- Les décisions défavorables explicites s'appliquent à la transition d'envoi.
create function public.guard_purchase_supplier_qualification()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  affected_family text;
begin
  if new.status <> 'envoye' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'envoye' then return new; end if;

  perform 1 from public.suppliers where id = new.supplier_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Fournisseur indisponible pour cet établissement'; end if;

  select q.family into affected_family
  from public.current_supplier_qualifications q
  where q.clinic_id = new.clinic_id and q.supplier_id = new.supplier_id
    and (q.decision in ('suspendu','refuse') or q.expired)
    and exists (
      select 1 from public.purchase_order_items item
      where item.order_id = new.id and item.clinic_id = new.clinic_id
        and ((item.kind = 'medicament' and q.family = 'medicaments')
          or (item.kind = 'equipement' and q.family = 'equipements'))
    )
  order by q.family limit 1;

  if affected_family is not null then
    raise exception 'Envoi bloqué : qualification suspendue, refusée ou expirée pour les %. Consultez le dossier fournisseur.',
      case affected_family when 'medicaments' then 'médicaments' else 'équipements' end;
  end if;
  return new;
end;
$$;

create trigger guard_purchase_supplier_qualification
  before update of status on public.purchase_orders
  for each row execute function public.guard_purchase_supplier_qualification();

-- Une qualification et un envoi simultanés utilisent le même verrou fournisseur.
create function public.lock_supplier_for_qualification()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.suppliers where id = new.supplier_id and clinic_id = new.clinic_id for update;
  if not found then raise exception 'Fournisseur indisponible pour cet établissement'; end if;
  return new;
end;
$$;
create trigger lock_supplier_for_qualification
  before insert on public.supplier_qualifications
  for each row execute function public.lock_supplier_for_qualification();

revoke all on function public.guard_purchase_supplier_qualification(),
  public.lock_supplier_for_qualification() from public, anon, authenticated;
