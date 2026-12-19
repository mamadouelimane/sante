alter table public.external_transfers add column receiving_clinic_id uuid references public.clinics(id);
create index external_transfers_receiving on public.external_transfers(receiving_clinic_id, created_at desc)
  where receiving_clinic_id is not null;

create function public.guard_external_transfer_receiver() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.receiving_clinic_id := null;
    if new.er_visit_id is not null and new.facility_id is not null then
      select f.linked_clinic_id, f.name into new.receiving_clinic_id, new.facility_name
        from partner_facilities f where f.id = new.facility_id and f.active and f.clinic_id = new.clinic_id;
      if new.receiving_clinic_id is null then raise exception 'Partenaire receveur non raccordé.'; end if;
    end if;
  else
    if new.receiving_clinic_id is distinct from old.receiving_clinic_id
      or (old.receiving_clinic_id is not null and new.facility_id is distinct from old.facility_id) then
      raise exception 'Le receveur du transfert est fixe.';
    end if;
    if old.receiving_clinic_id is not null and new.status in ('accepte','recu')
      and (current_clinic_id() is distinct from old.receiving_clinic_id or not has_role('admin','medecin','infirmier')) then
      raise exception 'Cette étape relève de l’établissement receveur.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_external_transfer_receiver() from public, anon, authenticated;
create trigger external_transfer_receiver before insert or update on public.external_transfers
  for each row execute function public.guard_external_transfer_receiver();

create function public.incoming_er_transfers()
returns table(id uuid, number text, origin text, status text, created_at timestamptz, departure_at timestamptz, received_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.number, c.name, t.status, t.created_at, t.departure_at, t.received_at
  from external_transfers t join clinics c on c.id = t.clinic_id
  where t.receiving_clinic_id = current_clinic_id() and has_role('admin','medecin','infirmier')
  order by (t.status in ('recherche','parti')) desc, t.created_at desc limit 100;
$$;

create function public.respond_to_er_transfer(p_id uuid, p_step text) returns void
language plpgsql security definer set search_path = public as $$
declare actor text;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  select full_name into actor from profiles where id = auth.uid() and active and clinic_id = current_clinic_id();
  if coalesce(char_length(btrim(actor)),0) < 3 then raise exception 'Nom du compte incomplet.'; end if;
  update external_transfers set
    status = p_step,
    contacted_name = case when p_step = 'accepte' then actor else contacted_name end,
    received_by = case when p_step = 'recu' then actor else received_by end
  where id = p_id and receiving_clinic_id = current_clinic_id()
    and ((status = 'recherche' and p_step = 'accepte') or (status = 'parti' and p_step = 'recu'));
  if not found then raise exception 'Cette étape n’est plus disponible.'; end if;
end $$;
revoke all on function public.incoming_er_transfers(), public.respond_to_er_transfer(uuid,text) from public, anon;
grant execute on function public.incoming_er_transfers(), public.respond_to_er_transfer(uuid,text) to authenticated;
