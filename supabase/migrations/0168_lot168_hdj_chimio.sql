-- Lot 168 : oncologie — hôpital de jour de chimiothérapie : fauteuils, arrivée, feu vert du médecin le jour J sur le bilan
-- (seuils du protocole), préparation centralisée puis administration tracées. Rejouable.
-- Aucune colonne ajoutée à chemo_cycles : la validation pharmaceutique et l'administration passent par cycle_step.
create table if not exists chemo_chairs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  code text not null check (length(code) between 1 and 20),
  active boolean not null default true,
  unique (clinic_id, code)
);
create table if not exists chemo_day_cases (
  cycle_id uuid primary key references chemo_cycles(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  chair_id uuid references chemo_chairs(id) on delete set null,
  arrived_at timestamptz,
  go_status text not null default 'attente' check (go_status in ('attente', 'feu_vert', 'report')),
  anc numeric check (anc between 0 and 100), platelets integer check (platelets between 0 and 2000),
  go_note text, go_by uuid references profiles(id) on delete set null, go_at timestamptz,
  prepared_at timestamptz, prepared_by uuid references profiles(id) on delete set null,
  started_at timestamptz, ended_at timestamptz
);
do $$ declare t text; begin
  foreach t in array array['chemo_chairs', 'chemo_day_cases'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'',''pharmacie'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''medecin'',''infirmier''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Étapes du jour J ; chaque étape vérifie l'ordre et le rôle
create or replace function chemo_day_step(p_cycle uuid, p_step text, p_anc numeric default null, p_platelets integer default null, p_note text default null, p_chair uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare cy chemo_cycles; d chemo_day_cases; pr chemo_protocols;
begin
  select * into cy from chemo_cycles where id = p_cycle and clinic_id = (select current_clinic_id());
  if cy.id is null then raise exception 'Cure introuvable'; end if;
  if cy.status in ('annule', 'reporte') then raise exception 'Cure annulée ou reportée'; end if;
  insert into chemo_day_cases (cycle_id, clinic_id) values (cy.id, cy.clinic_id) on conflict (cycle_id) do nothing;
  select * into d from chemo_day_cases where cycle_id = cy.id for update;
  select * into pr from chemo_protocols where id = cy.protocol_id;
  if p_step = 'fauteuil' then
    if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
    if p_chair is not null and exists (select 1 from chemo_day_cases x join chemo_cycles c on c.id = x.cycle_id where x.chair_id = p_chair and c.planned_on = cy.planned_on
        and x.cycle_id <> cy.id and x.ended_at is null and x.go_status <> 'report') then raise exception 'Fauteuil déjà occupé ce jour-là'; end if;
    update chemo_day_cases set chair_id = p_chair where cycle_id = cy.id;
  elsif p_step = 'arrivee' then
    if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
    update chemo_day_cases set arrived_at = coalesce(arrived_at, now()) where cycle_id = cy.id;
  elsif p_step in ('feu_vert', 'report') then
    if not has_role('admin','medecin') then raise exception 'Le feu vert est donné par le médecin'; end if;
    if d.prepared_at is not null then raise exception 'Préparation déjà réalisée'; end if;
    if p_step = 'feu_vert' then
      if p_anc is null or p_platelets is null then raise exception 'Neutrophiles et plaquettes du jour obligatoires'; end if;
      if ((pr.min_neutrophils is not null and p_anc < pr.min_neutrophils) or (pr.min_platelets is not null and p_platelets < pr.min_platelets)) and coalesce(trim(p_note), '') = '' then
        raise exception 'Bilan sous les seuils du protocole : justification obligatoire pour donner le feu vert'; end if;
    elsif coalesce(trim(p_note), '') = '' then raise exception 'Motif du report obligatoire'; end if;
    update chemo_day_cases set go_status = p_step, anc = p_anc, platelets = p_platelets, go_note = nullif(trim(p_note), ''), go_by = auth.uid(), go_at = now() where cycle_id = cy.id;
  elsif p_step = 'preparee' then
    if not has_role('admin','pharmacie') then raise exception 'Réservé à la pharmacie'; end if;
    if d.go_status <> 'feu_vert' then raise exception 'Pas de préparation sans le feu vert du médecin'; end if;
    if cy.status = 'prescrit' then perform cycle_step(cy.id, 'valider'); end if;
    update chemo_day_cases set prepared_at = now(), prepared_by = auth.uid() where cycle_id = cy.id;
  elsif p_step = 'debut' then
    if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
    if d.prepared_at is null then raise exception 'Préparation non reçue de la pharmacie'; end if;
    if d.chair_id is null then raise exception 'Attribuez un fauteuil avant de commencer'; end if;
    update chemo_day_cases set started_at = coalesce(started_at, now()) where cycle_id = cy.id;
  elsif p_step = 'fin' then
    if d.started_at is null then raise exception 'Perfusion non commencée'; end if;
    perform cycle_step(cy.id, 'administrer');
    update chemo_day_cases set ended_at = now() where cycle_id = cy.id;
  else raise exception 'Étape inconnue'; end if;
end $$;
revoke all on function chemo_day_step(uuid, text, numeric, integer, text, uuid) from public, anon;
grant execute on function chemo_day_step(uuid, text, numeric, integer, text, uuid) to authenticated;
