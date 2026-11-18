-- Établissement de démonstration : un seul compte suffit, l'utilisateur change de rôle pour visiter l'application.
-- Réservé aux établissements marqués « démonstration » (jamais un établissement réel).
alter table clinics add column if not exists is_demo boolean not null default false;

create or replace function demo_switch_role(p_role staff_role) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if not coalesce((select is_demo from clinics where id = current_clinic_id()), false) then
    raise exception 'Changement de rôle réservé à l''établissement de démonstration';
  end if;
  update profiles set role = p_role where id = auth.uid() and clinic_id = current_clinic_id();
end $$;
revoke execute on function demo_switch_role(staff_role) from public, anon;
grant execute on function demo_switch_role(staff_role) to authenticated;

-- le marquage « démonstration » ne se pose pas depuis l'application
create or replace function clinics_demo_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_demo is distinct from old.is_demo and coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'Le marquage « démonstration » ne se modifie pas depuis l''application';
  end if;
  return new;
end $$;
revoke execute on function clinics_demo_guard() from public, anon, authenticated;
drop trigger if exists clinics_demo_guard on clinics;
create trigger clinics_demo_guard before update of is_demo on clinics for each row execute function clinics_demo_guard();
