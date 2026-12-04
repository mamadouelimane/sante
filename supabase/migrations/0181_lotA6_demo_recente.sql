-- Lot A6 : données fictives des modules récents (lots 158 à 182) dans l'établissement de démonstration, pour que chaque
-- page nouvelle ait de quoi montrer : fauteuils de chimiothérapie, générateurs de dialyse, casiers de la morgue, donneurs
-- et collecte, armoires de service. Aucun seuil ni tarif réglementaire n'est inventé : ces réglages restent vides.
-- Réservé au serveur, seulement pour un établissement marqué « démonstration », sans effet s'il a déjà été fait.
create or replace function seed_demo_recent(p_clinic uuid) returns text
language plpgsql security definer set search_path = public as $fn$
declare n int; d uuid; first text[] := array['Moussa','Awa','Ibrahima','Fatou','Cheikh','Aminata','Ousmane','Mariama'];
  last text[] := array['Diop','Ndiaye','Fall','Sow','Ba','Gueye','Faye','Sarr']; i int;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'Réservé au serveur'; end if;
  if not exists (select 1 from clinics where id = p_clinic and is_demo) then raise exception 'Établissement de démonstration introuvable'; end if;
  if exists (select 1 from chemo_chairs where clinic_id = p_clinic) then return 'déjà fait'; end if;
  insert into chemo_chairs (clinic_id, code) select p_clinic, 'F' || g from generate_series(1, 6) g;
  insert into dialysis_machines (clinic_id, code, room, isolation) select p_clinic, 'G' || g, case when g = 6 then 'Salle isolement' else 'Salle A' end, g = 6 from generate_series(1, 6) g;
  insert into mortuary_drawers (clinic_id, code) select p_clinic, 'C-' || lpad(g::text, 2, '0') from generate_series(1, 12) g;
  for i in 1..8 loop
    insert into blood_donors (clinic_id, first_name, last_name, sex, birth_date, phone, abo, rh)
    values (p_clinic, first[i], last[i], case when i % 2 = 0 then 'F' else 'M' end, current_date - (25 + i * 3) * 365, '7700000' || lpad(i::text, 2, '0'),
      (array['O','A','B','O','AB','O','A','O'])[i], case when i = 4 then '-' else '+' end);
  end loop;
  insert into blood_campaigns (clinic_id, name, place, held_on, target) values (p_clinic, 'Collecte de la Journée du donneur', 'Hall de l''hôpital', current_date + 10, 60);
  select id into d from departments where clinic_id = p_clinic and name ilike 'Gynécologie-obstétrique%' limit 1;
  if d is not null then
    insert into ward_cabinet_items (clinic_id, department_id, article_id, par_level, reorder_level, quantity, counted_at)
    select p_clinic, d, a.id, 40, 10, case when row_number() over (order by a.code) = 1 then 8 else 25 end, now() - interval '1 day'
    from (select id, code from articles where clinic_id = p_clinic and active order by code limit 5) a on conflict do nothing;
  end if;
  get diagnostics n = row_count;
  return 'fauteuils, générateurs, casiers, 8 donneurs, une collecte, armoire de la maternité';
end $fn$;
revoke all on function seed_demo_recent(uuid) from public, anon, authenticated;
grant execute on function seed_demo_recent(uuid) to service_role;
-- l'établissement de démonstration existant en profite tout de suite
select seed_demo_recent(id) from clinics where is_demo;
