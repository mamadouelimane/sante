-- Rattachement ponctuel d'un compte Auth préexistant au seul établissement de démonstration.
-- L'empreinte désigne l'adresse contrôlée, sans publier celle-ci dans le dépôt.
do $migration$
declare
  demo_clinic uuid;
  account_id uuid;
  account_email text;
  previous public.profiles%rowtype;
  changed public.profiles%rowtype;
begin
  begin
    select id into strict demo_clinic
    from public.clinics
    where is_demo and name = 'Hôpital de démonstration Gravity Santé'
    for update;
  exception when no_data_found then
    -- Une installation vierge ne contient pas l'établissement de démonstration.
    return;
  end;

  begin
    select id, email into strict account_id, account_email
    from auth.users
    where encode(sha256(convert_to(lower(email), 'UTF8')), 'hex') = 'd97458f7b87db02081e5d21e4ae47af9fee95ffc603da8e75991255901cfd110'
      and email_confirmed_at is not null
      and (banned_until is null or banned_until <= now())
    for update;
  exception when no_data_found then
    raise exception 'Compte Auth confirmé pour la démonstration introuvable';
  end;

  select * into previous from public.profiles where id = account_id for update;
  if found and (previous.clinic_id <> demo_clinic or not previous.active or previous.suspended_at is not null) then
    raise exception 'Le profil existe hors de la démonstration ou son accès est suspendu';
  end if;

  if previous.id is null then
    insert into public.profiles (id, clinic_id, full_name, email, role)
    values (account_id, demo_clinic, 'Administrateur de démonstration', account_email, 'admin')
    returning * into changed;
  elsif previous.role <> 'admin' then
    update public.profiles
    set role = 'admin', extra_roles = array_remove(extra_roles, 'admin'::public.staff_role), updated_at = now()
    where id = account_id and clinic_id = demo_clinic
    returning * into changed;
  end if;

  if changed.id is not null then
    insert into public.admin_actions (clinic_id, action, target_type, target_id, target_label, details)
    values (
      demo_clinic, 'droits_modifies', 'compte', account_id::text, changed.full_name,
      jsonb_build_object('source', 'migration 0300', 'role_avant', previous.role, 'role_apres', changed.role)
    );
  end if;
end
$migration$;
