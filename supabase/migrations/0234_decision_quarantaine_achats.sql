alter table public.purchase_receipt_exceptions
  add column resolution text check (resolution in ('libere','retourne')),
  add column resolution_note text check (length(resolution_note) between 5 and 500),
  add column resolved_at timestamptz,
  add column resolved_by uuid references public.profiles(id) on delete set null,
  add constraint purchase_receipt_exception_resolution_check check (
    (resolution is null and resolution_note is null and resolved_at is null and resolved_by is null)
    or (disposition = 'quarantaine' and resolution is not null and resolution_note is not null and resolved_at is not null)
  );

create function public.resolve_purchase_receipt_quarantine(p_order uuid, p_entry uuid, p_resolution text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare tenant uuid := public.current_clinic_id();
begin
  if not public.has_role('admin','pharmacie','technique') then
    raise exception 'Décision réservée à l’administration, à la pharmacie ou au service technique';
  end if;
  if p_resolution is null or p_resolution not in ('libere','retourne') then raise exception 'Décision inconnue'; end if;
  if coalesce(length(trim(p_note)),0) not between 5 and 500 then raise exception 'Documentez la décision'; end if;

  update public.purchase_receipt_exceptions
    set resolution = p_resolution, resolution_note = trim(p_note), resolved_at = now(), resolved_by = auth.uid()
  where id = p_entry and clinic_id = tenant and order_id = p_order
    and disposition = 'quarantaine' and resolved_at is null;
  if not found then raise exception 'Quarantaine indisponible ou déjà clôturée'; end if;
end;
$$;
revoke all on function public.resolve_purchase_receipt_quarantine(uuid,uuid,text,text) from public, anon;
grant execute on function public.resolve_purchase_receipt_quarantine(uuid,uuid,text,text) to authenticated;
