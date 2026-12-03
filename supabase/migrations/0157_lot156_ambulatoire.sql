-- Lot 156 : chirurgie ambulatoire — appel de la veille, sortie à domicile selon le score de Chung (PADSS) avec accompagnant,
-- appel du lendemain et suivi des complications. Rejouable. Aucune colonne ajoutée aux tables du registre d'intégrité.

create table if not exists day_surgery_cases (
  surgery_id uuid primary key references surgeries(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  created_at timestamptz not null default now(),
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  -- appel de la veille
  pre_call_at timestamptz, pre_call_by uuid references profiles(id) on delete set null,
  pre_call_reached boolean, pre_call_checks text[] not null default '{}', pre_call_notes text,
  -- sortie à domicile (score de Chung / PADSS, 5 critères de 0 à 2)
  chung_vitals smallint check (chung_vitals between 0 and 2), chung_activity smallint check (chung_activity between 0 and 2),
  chung_nausea smallint check (chung_nausea between 0 and 2), chung_pain smallint check (chung_pain between 0 and 2),
  chung_bleeding smallint check (chung_bleeding between 0 and 2),
  chung_total smallint generated always as (chung_vitals + chung_activity + chung_nausea + chung_pain + chung_bleeding) stored,
  escort_name text, escort_phone text,
  discharged_home_at timestamptz, discharged_by uuid references profiles(id) on delete set null,
  -- appel du lendemain
  post_call_at timestamptz, post_call_by uuid references profiles(id) on delete set null,
  post_call_reached boolean, post_pain smallint check (post_pain between 0 and 10), post_issues text[] not null default '{}',
  post_action text check (post_action in ('aucune', 'conseil', 'consultation', 'retour_urgences', 'hospitalisation')), post_notes text
);
create index if not exists day_surgery_cases_clinic_idx on day_surgery_cases (clinic_id, created_at desc);
alter table day_surgery_cases enable row level security;
drop policy if exists day_surgery_cases_rw on day_surgery_cases;
create policy day_surgery_cases_rw on day_surgery_cases for all
  using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'));
grant select, insert, update on day_surgery_cases to authenticated;
revoke all on day_surgery_cases from anon;
grant all on day_surgery_cases to service_role;
drop trigger if exists day_surgery_cases_audit on day_surgery_cases;
create trigger day_surgery_cases_audit after insert or update or delete on day_surgery_cases for each row execute function trg_audit();

-- sortie de SSPI vers l'ambulatoire : le parcours ambulatoire est ouvert s'il ne l'était pas
create or replace function pacu_discharges_day_surgery() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.destination = 'ambulatoire' then
    insert into day_surgery_cases (surgery_id, clinic_id, created_by) values (new.surgery_id, new.clinic_id, new.released_by) on conflict (surgery_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists pacu_discharges_day_surgery on pacu_discharges;
create trigger pacu_discharges_day_surgery after insert on pacu_discharges for each row execute function pacu_discharges_day_surgery();

-- sortie à domicile : après la salle de réveil, score de Chung ≥ 9 sans critère à 0, accompagnant adulte nommé
create or replace function day_surgery_discharge(p_surgery uuid, p_vitals int, p_activity int, p_nausea int, p_pain int, p_bleeding int, p_escort text, p_escort_phone text)
returns smallint language plpgsql security definer set search_path = public as $$
declare c day_surgery_cases; s surgeries; total int;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into c from day_surgery_cases where surgery_id = p_surgery and clinic_id = (select current_clinic_id()) for update;
  if c.surgery_id is null then raise exception 'Intervention hors parcours ambulatoire'; end if;
  if c.discharged_home_at is not null then raise exception 'Patient déjà sorti'; end if;
  select * into s from surgeries where id = p_surgery;
  if s.pacu_in_at is not null and s.pacu_out_at is null then raise exception 'Patient encore en salle de réveil : sortie de SSPI d''abord'; end if;
  if s.out_room_at is null then raise exception 'Intervention non terminée'; end if;
  if least(p_vitals, p_activity, p_nausea, p_pain, p_bleeding) < 0 or greatest(p_vitals, p_activity, p_nausea, p_pain, p_bleeding) > 2 then raise exception 'Critères notés de 0 à 2'; end if;
  total := p_vitals + p_activity + p_nausea + p_pain + p_bleeding;
  update day_surgery_cases set chung_vitals = p_vitals, chung_activity = p_activity, chung_nausea = p_nausea, chung_pain = p_pain, chung_bleeding = p_bleeding,
    escort_name = nullif(trim(p_escort), ''), escort_phone = nullif(trim(p_escort_phone), '') where surgery_id = p_surgery;
  if total < 9 or least(p_vitals, p_activity, p_nausea, p_pain, p_bleeding) = 0 then
    raise exception 'Sortie à domicile non autorisée : score de Chung %/10 (au moins 9, aucun critère à 0)', total;
  end if;
  if length(trim(coalesce(p_escort, ''))) < 3 then raise exception 'Accompagnant adulte obligatoire pour une sortie ambulatoire'; end if;
  update day_surgery_cases set discharged_home_at = now(), discharged_by = auth.uid() where surgery_id = p_surgery;
  return total;
end $$;
revoke all on function day_surgery_discharge(uuid, int, int, int, int, int, text, text) from public, anon;
grant execute on function day_surgery_discharge(uuid, int, int, int, int, int, text, text) to authenticated;
