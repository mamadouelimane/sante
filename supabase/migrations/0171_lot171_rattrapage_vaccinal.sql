-- Lot 171 : pédiatrie — rattrapage vaccinal (PEV) : relance SMS des parents d'un enfant en retard (une par jour et par enfant).
-- Rejouable.
create or replace function vaccine_remind(p_patient uuid, p_doses text) returns void
language plpgsql security definer set search_path = public as $$
declare p patients; c clinics; ph text;
begin
  if not has_role('admin','medecin','infirmier','accueil') then raise exception 'Réservé aux soignants et à l''accueil'; end if;
  select * into p from patients where id = p_patient and clinic_id = (select current_clinic_id());
  if p.id is null then raise exception 'Enfant introuvable'; end if;
  select * into c from clinics where id = p.clinic_id;
  ph := normalize_phone_sn(p.phone);
  if ph is null then raise exception 'Pas de numéro de téléphone valide pour cet enfant'; end if;
  insert into outbound_messages (clinic_id, patient_id, kind, channel, to_phone, body, created_by, dedupe_key)
  values (p.clinic_id, p.id, 'rappel_vaccin', 'sms', ph,
    left('Bonjour, ' || p.first_name || ' a des vaccins en retard (' || coalesce(nullif(trim(p_doses), ''), 'voir le carnet') || '). Venez avec le carnet à ' || c.name
      || coalesce(' ou appelez le ' || c.phone, '') || ' pour les rattraper.', 640), auth.uid(), 'vaccin:' || p.id || ':' || current_date)
  on conflict (dedupe_key) do nothing;
  if not found then raise exception 'Relance déjà envoyée aujourd''hui'; end if;
end $$;
revoke all on function vaccine_remind(uuid, text) from public, anon;
grant execute on function vaccine_remind(uuid, text) to authenticated;
