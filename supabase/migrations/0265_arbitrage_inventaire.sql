alter table public.asset_inventory_lines
  add column decision text check (decision in ('regulariser_affectation','recompter','examiner_sortie','maintenir')),
  add column decision_note text,
  add column decided_by uuid references public.profiles(id),
  add column decided_at timestamptz;

create or replace function public.update_asset_inventory(p_campaign uuid,p_line uuid,p_result text,p_location text,p_note text,p_step text)
returns void language plpgsql security definer set search_path = public as $$
declare c uuid := current_clinic_id(); v asset_inventory_campaigns%rowtype;
begin
  if c is null or not has_role('admin','comptable') then raise exception 'Accès inventaire requis'; end if;
  select * into v from asset_inventory_campaigns where id = p_campaign and clinic_id = c for update;
  if not found or v.approved_at is not null then raise exception 'Campagne introuvable ou visée'; end if;
  if p_step = 'compter' and v.submitted_at is null then
    if p_result is null or p_result not in ('present','deplace','absent','non_applicable')
      or (p_result in ('present','deplace') and nullif(trim(p_location),'') is null)
      or (p_result <> 'present' and length(trim(coalesce(p_note,''))) < 3)
      or length(coalesce(p_location,'')) > 200 or length(coalesce(p_note,'')) > 1000 then
      raise exception 'Renseignez un constat valide, le lieu et la justification selon le résultat';
    end if;
    update asset_inventory_lines set result = p_result, observed_location = nullif(trim(p_location),''),
      note = nullif(trim(p_note),''), counted_by = auth.uid(), counted_at = now()
    where id = p_line and campaign_id = v.id and clinic_id = c;
    if not found then raise exception 'Ligne introuvable'; end if;
  elsif p_step = 'soumettre' and v.submitted_at is null then
    if exists(select 1 from asset_inventory_lines where campaign_id = v.id and result is null)
      then raise exception 'Terminez tous les constats avant soumission'; end if;
    update asset_inventory_campaigns set submitted_at = now(), submitted_by = auth.uid() where id = v.id;
  elsif p_step = 'arbitrer' and v.submitted_at is not null then
    if p_result is null or p_result not in ('regulariser_affectation','recompter','examiner_sortie','maintenir')
      or length(trim(coalesce(p_note,''))) not between 5 and 1000 then
      raise exception 'Décision et justification obligatoires';
    end if;
    update asset_inventory_lines set decision = p_result, decision_note = trim(p_note),
      decided_by = auth.uid(), decided_at = now()
    where id = p_line and campaign_id = v.id and clinic_id = c and result in ('deplace','absent');
    if not found then raise exception 'Écart à arbitrer introuvable'; end if;
  elsif p_step = 'viser' and v.submitted_at is not null and v.submitted_by <> auth.uid() then
    if exists(select 1 from asset_inventory_lines where campaign_id = v.id and result in ('deplace','absent') and decision is null)
      then raise exception 'Arbitrez tous les écarts avant le visa'; end if;
    update asset_inventory_campaigns set approved_at = now(), approved_by = auth.uid() where id = v.id;
  else
    raise exception 'Transition indisponible ou second agent requis';
  end if;
end $$;
