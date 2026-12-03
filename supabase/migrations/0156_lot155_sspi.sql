-- Lot 155 : salle de réveil (SSPI) — surveillances (Aldrete détaillé, douleur, nausées, constantes), critères de sortie,
-- sortie tracée avec destination ; heures d'entrée et de sortie synchronisées entre dossier d'anesthésie et étapes du bloc.
-- Rejouable. Aucune colonne ajoutée aux tables protégées par le registre d'intégrité (surgeries) : tout est dans pacu_*.

create table if not exists pacu_observations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  surgery_id uuid not null references surgeries(id) on delete cascade,
  at timestamptz not null default now(),
  activity smallint not null check (activity between 0 and 2),
  respiration smallint not null check (respiration between 0 and 2),
  circulation smallint not null check (circulation between 0 and 2),
  consciousness smallint not null check (consciousness between 0 and 2),
  saturation smallint not null check (saturation between 0 and 2),
  aldrete smallint generated always as (activity + respiration + circulation + consciousness + saturation) stored,
  pain smallint check (pain between 0 and 10),
  nausea smallint check (nausea between 0 and 3),
  sys smallint, dia smallint, hr smallint, spo2 smallint, temp numeric(4,1),
  note text,
  by_user uuid references profiles(id) on delete set null default auth.uid()
);
create index if not exists pacu_observations_surgery_idx on pacu_observations (surgery_id, at desc);

create table if not exists pacu_discharges (
  surgery_id uuid primary key references surgeries(id) on delete cascade,
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  destination text not null check (destination in ('service', 'ambulatoire', 'reanimation', 'autre')),
  aldrete smallint not null, pain smallint, note text,
  released_by uuid references profiles(id) on delete set null default auth.uid(),
  released_at timestamptz not null default now()
);

alter table pacu_observations enable row level security;
alter table pacu_discharges enable row level security;
drop policy if exists pacu_observations_rw on pacu_observations;
drop policy if exists pacu_discharges_select on pacu_discharges;
create policy pacu_observations_rw on pacu_observations for all using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'))
  with check (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier'));
create policy pacu_discharges_select on pacu_discharges for select using (clinic_id = (select current_clinic_id()) and has_role('admin','medecin','infirmier','direction'));
grant select, insert on pacu_observations to authenticated;
grant select on pacu_discharges to authenticated;
revoke all on pacu_observations, pacu_discharges from anon;
grant all on pacu_observations, pacu_discharges to service_role;

-- sortie de SSPI : critères vérifiés sur la dernière surveillance (Aldrete ≥ 9, aucun critère à 0, douleur ≤ 3, nausées ≤ 1)
create or replace function pacu_release(p_surgery uuid, p_destination text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare s surgeries; o pacu_observations;
begin
  if not has_role('admin','medecin','infirmier') then raise exception 'Réservé aux soignants'; end if;
  select * into s from surgeries where id = p_surgery and clinic_id = (select current_clinic_id()) for update;
  if s.id is null then raise exception 'Intervention introuvable'; end if;
  if s.pacu_in_at is null then raise exception 'Patient non admis en salle de réveil'; end if;
  if s.pacu_out_at is not null then raise exception 'Patient déjà sorti de salle de réveil'; end if;
  select * into o from pacu_observations where surgery_id = s.id order by at desc limit 1;
  if o.id is null then raise exception 'Aucune surveillance enregistrée : évaluez le patient avant la sortie'; end if;
  if o.at < now() - interval '30 minutes' then raise exception 'Dernière surveillance de plus de 30 minutes : réévaluez le patient'; end if;
  if o.aldrete < 9 or least(o.activity, o.respiration, o.circulation, o.consciousness, o.saturation) = 0 then
    raise exception 'Critères de sortie non atteints : Aldrete %/10 (au moins 9, aucun critère à 0)', o.aldrete;
  end if;
  if coalesce(o.pain, 0) > 3 then raise exception 'Douleur non contrôlée (EVA %) : traitez puis réévaluez', o.pain; end if;
  if coalesce(o.nausea, 0) > 1 then raise exception 'Nausées ou vomissements non contrôlés : traitez puis réévaluez'; end if;
  insert into pacu_discharges (surgery_id, clinic_id, destination, aldrete, pain, note) values (s.id, s.clinic_id, p_destination, o.aldrete, o.pain, nullif(trim(p_note), ''));
  update surgeries set pacu_out_at = now() where id = s.id;
  update anesthesia_records set pacu_out_at = coalesce(pacu_out_at, now()), aldrete_out = coalesce(aldrete_out, o.aldrete), pacu_released_by = coalesce(pacu_released_by, auth.uid())
    where surgery_id = s.id;
end $$;
revoke all on function pacu_release(uuid, text, text) from public, anon;
grant execute on function pacu_release(uuid, text, text) to authenticated;

-- heures d'entrée et de sortie de SSPI saisies dans le dossier d'anesthésie : reportées sur les étapes du bloc
create or replace function anesthesia_records_pacu_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.pacu_in_at is not null then update surgeries set pacu_in_at = new.pacu_in_at where id = new.surgery_id and pacu_in_at is null; end if;
  if new.pacu_out_at is not null then update surgeries set pacu_out_at = new.pacu_out_at where id = new.surgery_id and pacu_out_at is null; end if;
  return new;
end $$;
drop trigger if exists anesthesia_records_pacu_sync on anesthesia_records;
create trigger anesthesia_records_pacu_sync after insert or update of pacu_in_at, pacu_out_at on anesthesia_records for each row execute function anesthesia_records_pacu_sync();
