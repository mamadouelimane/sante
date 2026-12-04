-- Les fonctions des contrats d'objectifs et de la certification lisaient current_clinic_id() à chaque
-- comparaison ; on l'évalue une fois, comme partout ailleurs (contrôle du lot 145). Mêmes règles, même comportement.
CREATE OR REPLACE FUNCTION public.open_cert_campaign(p_framework uuid, p_name text, p_kind text, p_visit date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_clinic uuid; v_id uuid;
begin
  select clinic_id into v_clinic from cert_frameworks where id = p_framework;
  if v_clinic is null or v_clinic <> (select current_clinic_id()) or not has_role('admin', 'qualite') then raise exception 'Droits insuffisants'; end if;
  if not exists (select 1 from cert_criteria where framework_id = p_framework) then raise exception 'Le référentiel ne contient aucun critère.'; end if;
  insert into cert_campaigns(clinic_id, framework_id, name, kind, visit_date, created_by)
    values (v_clinic, p_framework, coalesce(nullif(trim(p_name), ''), 'Auto-évaluation'), coalesce(p_kind, 'auto_evaluation'), p_visit, auth.uid()) returning id into v_id;
  insert into cert_assessments(clinic_id, campaign_id, criterion_id) select v_clinic, v_id, c.id from cert_criteria c where c.framework_id = p_framework;
  return v_id;
end $function$

;
CREATE OR REPLACE FUNCTION public.record_objective_quarter(p_objective uuid, p_quarter integer, p_value numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record;
begin
  select sc.status, sc.clinic_id, d.head_id, d.nurse_manager_id into c from service_contract_objectives o join service_contracts sc on sc.id = o.contract_id join departments d on d.id = sc.department_id where o.id = p_objective;
  if not found or c.clinic_id <> (select current_clinic_id()) then raise exception 'Objectif introuvable'; end if;
  if not (has_role('admin', 'direction') or auth.uid() in (c.head_id, c.nurse_manager_id)) then raise exception 'Droits insuffisants'; end if;
  if c.status <> 'signe' then raise exception 'Les relevés se font sur un contrat signé et non encore évalué.'; end if;
  if p_quarter not between 1 and 4 then raise exception 'Trimestre invalide'; end if;
  execute format('update service_contract_objectives set q%s = $1 where id = $2', p_quarter) using p_value, p_objective;
end $function$

;
CREATE OR REPLACE FUNCTION public.sign_service_contract(p_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record;
begin
  select sc.*, d.head_id into c from service_contracts sc join departments d on d.id = sc.department_id where sc.id = p_id and sc.clinic_id = (select current_clinic_id());
  if not found then raise exception 'Contrat introuvable'; end if;
  if c.status <> 'brouillon' then raise exception 'Ce contrat est déjà signé.'; end if;
  if not exists (select 1 from service_contract_objectives where contract_id = p_id) then raise exception 'Le contrat ne contient aucun objectif.'; end if;
  if (select sum(weight) from service_contract_objectives where contract_id = p_id) is null then raise exception 'Objectifs incomplets.'; end if;
  if auth.uid() = c.head_id and c.head_signed_at is null then
    update service_contracts set head_signed_by = auth.uid(), head_signed_at = now() where id = p_id; return 'chef';
  elsif has_role('admin', 'direction') and c.director_signed_at is null and auth.uid() is distinct from c.head_id then
    update service_contracts set director_signed_by = auth.uid(), director_signed_at = now() where id = p_id; return 'direction';
  end if;
  raise exception 'Vous n''êtes pas signataire de ce contrat, ou vous l''avez déjà signé.';
end $function$

;
