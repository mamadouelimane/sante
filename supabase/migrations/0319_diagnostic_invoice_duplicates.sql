-- Une facture peut porter la demande sur l'en-tête ou ses actes sur les lignes.
create function public.existing_diagnostic_invoice(p_patient uuid, p_lab uuid, p_imaging uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select i.id
  from invoices i
  where i.clinic_id = current_clinic_id() and i.patient_id = p_patient and i.status <> 'annulee'
    and has_role('admin','accueil','caisse')
    and (
      i.lab_order_id = p_lab or i.imaging_order_id = p_imaging or exists (
        select 1 from invoice_items l
        where l.invoice_id = i.id and l.clinic_id = i.clinic_id
          and (l.ref_id = p_imaging or exists (
            select 1 from lab_order_items a where a.id = l.ref_id and a.order_id = p_lab and a.clinic_id = i.clinic_id
          ))
      )
    )
  order by i.issued_at desc, i.id
  limit 1;
$$;
revoke all on function public.existing_diagnostic_invoice(uuid, uuid, uuid) from public, anon;
grant execute on function public.existing_diagnostic_invoice(uuid, uuid, uuid) to authenticated;

create function public.guard_diagnostic_invoice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.lab_order_id is not null and not exists (
      select 1 from lab_orders where id = new.lab_order_id and patient_id = new.patient_id
        and clinic_id = new.clinic_id and status <> 'annulee'
    )) or (new.imaging_order_id is not null and not exists (
      select 1 from imaging_orders where id = new.imaging_order_id and patient_id = new.patient_id
        and clinic_id = new.clinic_id and status <> 'annulee'
    )) then
    raise exception 'Demande d’examen introuvable, annulée ou rattachée à un autre dossier';
  end if;

  -- Même verrou que bill_external_acts pour la facture groupée.
  perform pg_advisory_xact_lock(hashtextextended(new.clinic_id::text || ':' || new.patient_id::text || ':actes-externes', 0));
  if existing_diagnostic_invoice(new.patient_id, new.lab_order_id, new.imaging_order_id) is not null then
    raise exception 'Cette demande contient un examen déjà facturé. Consultez la facture existante ou les actes restant à facturer.';
  end if;
  return new;
end $$;
revoke all on function public.guard_diagnostic_invoice() from public, anon, authenticated;
create trigger invoices_guard_diagnostic before insert on public.invoices
for each row when (new.lab_order_id is not null or new.imaging_order_id is not null)
execute function public.guard_diagnostic_invoice();

create or replace function public.imaging_unbilled(p_patient uuid)
returns table(id uuid, number text, exam_name text, price integer, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select o.id, o.number, o.exam_name, o.price, o.created_at from imaging_orders o
  where o.patient_id = p_patient and o.clinic_id = current_clinic_id() and o.status <> 'annulee'
    and has_role('admin','accueil','caisse')
    and existing_diagnostic_invoice(p_patient, null, o.id) is null
  order by o.created_at
$$;
