create or replace function public.guard_external_transfer_receiver() returns trigger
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
    if old.receiving_clinic_id is not null and new.status in ('accepte','refuse','recu')
      and (current_clinic_id() is distinct from old.receiving_clinic_id or not has_role('admin','medecin','infirmier')) then
      raise exception 'Cette étape relève de l’établissement receveur.';
    end if;
  end if;
  return new;
end $$;

drop function public.respond_to_er_transfer(uuid,text);
create function public.respond_to_er_transfer(p_id uuid, p_step text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare actor text;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Accès réservé au personnel clinique.'; end if;
  select full_name into actor from profiles where id = auth.uid() and active and clinic_id = current_clinic_id();
  if coalesce(char_length(btrim(actor)),0) < 3 then raise exception 'Nom du compte incomplet.'; end if;
  if p_step = 'refuse' and coalesce(char_length(btrim(p_reason)),0) not between 3 and 500 then
    raise exception 'Indiquez le motif du refus (3 à 500 caractères).';
  end if;
  update external_transfers set
    status = p_step,
    contacted_name = case when p_step in ('accepte','refuse') then actor else contacted_name end,
    contacted_at = case when p_step = 'refuse' then now() else contacted_at end,
    refusal_reason = case when p_step = 'refuse' then btrim(p_reason) else refusal_reason end,
    received_by = case when p_step = 'recu' then actor else received_by end
  where id = p_id and receiving_clinic_id = current_clinic_id()
    and ((status = 'recherche' and p_step in ('accepte','refuse')) or (status = 'parti' and p_step = 'recu'));
  if not found then raise exception 'Cette étape n’est plus disponible.'; end if;
end $$;
revoke all on function public.respond_to_er_transfer(uuid,text,text) from public, anon;
grant execute on function public.respond_to_er_transfer(uuid,text,text) to authenticated;
