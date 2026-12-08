create table public.supplier_qualifications (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  family text not null check (family in ('medicaments','dispositifs','equipements','services','autres')),
  decision text not null check (decision in ('qualifie','conditionnel','suspendu','refuse')),
  valid_until date,
  evidence text not null check (length(evidence) between 5 and 500),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz not null default now(),
  check (decision not in ('qualifie','conditionnel') or valid_until is not null)
);
create index supplier_qualifications_history_idx
  on public.supplier_qualifications(clinic_id, supplier_id, id desc);
alter table public.supplier_qualifications enable row level security;
revoke all on public.supplier_qualifications from public, anon, authenticated;
grant select on public.supplier_qualifications to authenticated;
create policy supplier_qualifications_read on public.supplier_qualifications for select to authenticated using (
  clinic_id = public.current_clinic_id()
  and public.has_role('admin','achats','direction','comptable','pharmacie','technique')
);

create function public.record_supplier_qualification(p_supplier uuid, p_family text, p_decision text, p_until date, p_evidence text)
returns void language plpgsql security definer set search_path = public as $$
declare tenant uuid := public.current_clinic_id();
begin
  if not public.has_role('admin','direction') then raise exception 'Décision réservée à la direction'; end if;
  if not exists (select 1 from public.suppliers where id = p_supplier and clinic_id = tenant) then
    raise exception 'Fournisseur indisponible';
  end if;
  if p_decision in ('qualifie','conditionnel') and (p_until is null or p_until < (now() at time zone 'Africa/Dakar')::date) then
    raise exception 'Indiquez une date de validité en cours ou future';
  end if;
  if coalesce(length(trim(p_evidence)), 0) not between 5 and 500 then
    raise exception 'Documentez les justificatifs et le motif de la décision';
  end if;
  insert into public.supplier_qualifications(clinic_id,supplier_id,family,decision,valid_until,evidence,decided_by)
  values (tenant,p_supplier,p_family,p_decision,p_until,trim(p_evidence),auth.uid());
end;
$$;
revoke all on function public.record_supplier_qualification(uuid,text,text,date,text) from public, anon;
grant execute on function public.record_supplier_qualification(uuid,text,text,date,text) to authenticated;
