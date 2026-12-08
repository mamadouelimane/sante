create table public.purchase_matching_issues (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics(id) on delete cascade,
  order_id uuid not null references public.purchase_orders(id) on delete cascade,
  supplier_reference text not null check (length(supplier_reference) between 1 and 120),
  claimed_amount bigint not null check (claimed_amount > 0),
  reason text not null check (length(reason) between 5 and 500),
  opened_by uuid references public.profiles(id) on delete set null,
  opened_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution text check (length(resolution) between 5 and 500)
);

create unique index purchase_matching_issues_one_open_idx
  on public.purchase_matching_issues(order_id) where resolved_at is null;

alter table public.purchase_matching_issues enable row level security;
revoke all on public.purchase_matching_issues from anon, authenticated;
grant select on public.purchase_matching_issues to authenticated;
create policy purchase_matching_issues_read on public.purchase_matching_issues for select to authenticated using (
  clinic_id = public.current_clinic_id() and public.has_role('admin','achats','comptable','direction')
);

create function public.report_purchase_matching_issue(p_order uuid, p_reference text, p_amount bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  po public.purchase_orders;
begin
  if not public.has_role('admin','achats','comptable') then raise exception 'Signalement réservé aux achats et à la comptabilité'; end if;
  select * into po from public.purchase_orders
    where id = p_order and clinic_id = public.current_clinic_id() for update;
  if not found or po.status not in ('envoye','partiel','recu') then raise exception 'Commande indisponible pour le rapprochement'; end if;

  insert into public.purchase_matching_issues(clinic_id, order_id, supplier_reference, claimed_amount, reason, opened_by)
  values (po.clinic_id, po.id, trim(p_reference), p_amount, trim(p_reason), auth.uid())
  on conflict (order_id) where resolved_at is null do nothing;
  if not found then raise exception 'Un écart est déjà en cours de traitement pour cette commande'; end if;
end;
$$;

create function public.resolve_purchase_matching_issue(p_order uuid, p_issue uuid, p_resolution text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('admin','comptable') then raise exception 'Résolution réservée à la comptabilité'; end if;
  if coalesce(length(trim(p_resolution)), 0) < 5 then raise exception 'Documentez la résolution'; end if;
  perform 1 from public.purchase_orders where id = p_order and clinic_id = public.current_clinic_id() for update;
  if not found then raise exception 'Commande introuvable'; end if;

  update public.purchase_matching_issues set resolved_at = now(), resolved_by = auth.uid(), resolution = trim(p_resolution)
  where id = p_issue and order_id = p_order and clinic_id = public.current_clinic_id() and resolved_at is null;
  if not found then raise exception 'Écart introuvable ou déjà résolu'; end if;
end;
$$;

create function public.check_purchase_matching_issue() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.purchase_order_id is null or new.status = 'annulee' then return new; end if;
  perform 1 from public.purchase_orders where id = new.purchase_order_id and clinic_id = new.clinic_id for update;
  if exists (select 1 from public.purchase_matching_issues where order_id = new.purchase_order_id and resolved_at is null) then
    raise exception 'Rapprochement suspendu : résolvez l’écart de cette commande avant d’enregistrer la facture';
  end if;
  return new;
end;
$$;

create trigger expenses_purchase_matching_issue
  before insert or update of purchase_order_id on public.expenses
  for each row execute function public.check_purchase_matching_issue();

revoke all on function public.report_purchase_matching_issue(uuid,text,bigint,text),
  public.resolve_purchase_matching_issue(uuid,uuid,text),
  public.check_purchase_matching_issue() from public, anon;
grant execute on function public.report_purchase_matching_issue(uuid,text,bigint,text),
  public.resolve_purchase_matching_issue(uuid,uuid,text) to authenticated;
