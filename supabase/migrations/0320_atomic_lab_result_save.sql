create function public.save_lab_order_result(p_order uuid, p_results jsonb, p_comment text, p_mode text)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  c uuid := current_clinic_id();
  order_status text;
  missing text;
  structured jsonb := '{}';
begin
  if c is null or not has_role('admin','labo') then raise exception 'Réservé au laboratoire'; end if;
  if p_mode is null or p_mode not in ('save','draft','tech','bio') then raise exception 'Mode de validation inconnu'; end if;
  if jsonb_typeof(p_results) is distinct from 'object' then raise exception 'Résultats invalides'; end if;
  select status into order_status from lab_orders where id = p_order and clinic_id = c for update;
  if not found then raise exception 'Demande introuvable'; end if;
  if order_status in ('annulee','validee') then raise exception 'Cette demande est déjà clôturée'; end if;

  if p_mode in ('tech','bio') then
    if not exists (select 1 from lab_order_items where order_id = p_order and clinic_id = c) then
      raise exception 'Aucune analyse sur cette demande';
    end if;
    select i.test_name || ' · ' || (p.value->>'name') into missing
    from lab_order_items i
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(i.parameters) = 'array' and i.parameters <> '[]'::jsonb
        then i.parameters else '[{"name":"Résultat"}]'::jsonb end
    ) p
    where i.order_id = p_order and i.clinic_id = c
      and nullif(trim(p_results -> i.id::text ->> (p.value->>'name')), '') is null
    order by i.test_name, p.value->>'name' limit 1;
    if missing is not null then raise exception 'Résultat manquant pour %. Enregistrez en brouillon si nécessaire.', missing; end if;
  end if;

  insert into lab_results(order_id, clinic_id, results, comment)
  values (p_order, c, p_results, p_comment)
  on conflict (order_id) do update set results = excluded.results, comment = excluded.comment, validated_at = null, validated_by = null;
  update lab_orders set status = 'resultats' where id = p_order;
  if p_mode <> 'draft' then
    structured := lab_structure(p_order, p_mode);
  end if;
  if p_mode = 'bio' and coalesce(jsonb_array_length(structured->'reflexes'), 0) = 0 then
    update lab_results set validated_by = auth.uid(), validated_at = now() where order_id = p_order;
    update lab_orders set status = 'validee' where id = p_order;
  end if;
  return structured;
end $$;
revoke all on function public.save_lab_order_result(uuid, jsonb, text, text) from public, anon;
grant execute on function public.save_lab_order_result(uuid, jsonb, text, text) to authenticated;
