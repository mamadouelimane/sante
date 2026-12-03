-- Lot 160 : maternité — relance SMS des visites postnatales manquées (le tableau de la salle de naissance et le suivi
-- postnatal sont calculés à partir des tables existantes). Rejouable.

create or replace function postnatal_remind(p_pregnancy uuid, p_contact text) returns void
language plpgsql security definer set search_path = public as $$
declare g pregnancies; p patients; c clinics; ph text; lbl text;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into g from pregnancies where id = p_pregnancy and clinic_id = (select current_clinic_id());
  if g.id is null then raise exception 'Grossesse introuvable'; end if;
  select * into p from patients where id = g.patient_id;
  select * into c from clinics where id = g.clinic_id;
  ph := normalize_phone_sn(p.phone);
  if ph is null then raise exception 'Pas de numéro de téléphone valide pour cette patiente'; end if;
  lbl := case p_contact when 'j3' then 'du 3e jour' when 'j7_14' then 'de la 2e semaine' when 's6' then 'de la 6e semaine' else 'postnatale' end;
  insert into outbound_messages (clinic_id, patient_id, kind, channel, to_phone, body, created_by, dedupe_key)
  values (g.clinic_id, p.id, 'rappel_suivi', 'sms', ph,
    left('Bonjour ' || p.first_name || ', la visite ' || lbl || ' après votre accouchement est importante pour vous et votre bébé. Venez à ' || c.name
      || coalesce(' ou appelez le ' || c.phone, '') || '.', 640), auth.uid(), 'postnatal:' || g.id || ':' || p_contact || ':' || current_date)
  on conflict (dedupe_key) do nothing;
  if not found then raise exception 'Relance déjà envoyée aujourd''hui'; end if;
end $$;
revoke all on function postnatal_remind(uuid, text) from public, anon;
grant execute on function postnatal_remind(uuid, text) to authenticated;
