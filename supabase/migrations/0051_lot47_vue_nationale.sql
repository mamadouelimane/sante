-- Lot 47 : vue nationale multi-établissements et carte.
-- Chaque établissement renseigne sa région, son district, son niveau et ses coordonnées, et choisit
-- de partager ses indicateurs agrégés (jamais de données nominatives). Une autorité sanitaire
-- (ministère, région médicale, district) est un établissement à qui l'exploitant de la plateforme
-- accorde un périmètre ; sa direction voit alors les indicateurs des établissements de ce périmètre
-- qui ont accepté le partage.

alter table clinics add column if not exists region text;
alter table clinics add column if not exists district text check (district is null or length(district) <= 80);
alter table clinics add column if not exists facility_level text
  check (facility_level is null or facility_level in ('poste', 'centre', 'hopital_district', 'hopital_regional', 'hopital_national', 'clinique_privee', 'autorite'));
alter table clinics add column if not exists latitude numeric(8, 5) check (latitude is null or latitude between 12 and 17);
alter table clinics add column if not exists longitude numeric(8, 5) check (longitude is null or longitude between -18 and -11);
alter table clinics add column if not exists share_indicators boolean not null default false;
alter table clinics add column if not exists share_indicators_at timestamptz;

create table if not exists authority_grants (
  clinic_id uuid primary key references clinics(id) on delete cascade,
  scope text not null check (scope in ('national', 'region', 'district')),
  region text,
  district text,
  label text not null check (length(label) between 2 and 120),
  granted_at timestamptz not null default now(),
  check (scope = 'national' or region is not null),
  check (scope <> 'district' or district is not null)
);
alter table authority_grants enable row level security;
drop policy if exists authority_grants_select on authority_grants;
create policy authority_grants_select on authority_grants for select using (clinic_id = current_clinic_id());
grant select on authority_grants to authenticated;
revoke all on authority_grants from anon;
grant all on authority_grants to service_role;   -- attribué par l'exploitant uniquement

create or replace function sn_regions() returns text[] language sql immutable as $$
  select array['Dakar', 'Diourbel', 'Fatick', 'Kaffrine', 'Kaolack', 'Kédougou', 'Kolda', 'Louga', 'Matam', 'Saint-Louis', 'Sédhiou', 'Tambacounda', 'Thiès', 'Ziguinchor']
$$;

create or replace function set_facility_profile(p_region text, p_district text, p_level text, p_lat numeric, p_lng numeric, p_share boolean)
returns void language plpgsql security definer set search_path = public as $$
declare was boolean;
begin
  if not has_role('admin') then raise exception 'Réservé à l''administrateur'; end if;
  if p_region is not null and not (p_region = any (sn_regions())) then raise exception 'Région inconnue'; end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'Indiquez la latitude et la longitude'; end if;
  select share_indicators into was from clinics where id = current_clinic_id();
  update clinics set region = p_region, district = nullif(trim(p_district), ''), facility_level = p_level,
         latitude = p_lat, longitude = p_lng, share_indicators = coalesce(p_share, false),
         share_indicators_at = case when coalesce(p_share, false) and not coalesce(was, false) then now()
                                    when not coalesce(p_share, false) then null else share_indicators_at end,
         updated_at = now()
   where id = current_clinic_id();
end $$;

-- indicateurs agrégés du mois pour les établissements du périmètre de l'autorité
create or replace function national_overview(p_month date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare g authority_grants; m0 date := date_trunc('month', p_month)::date; m1 date; t0 timestamptz; t1 timestamptz; r jsonb;
begin
  if not has_role('admin', 'direction') then raise exception 'Réservé à la direction'; end if;
  select * into g from authority_grants where clinic_id = current_clinic_id();
  if g.clinic_id is null then raise exception 'Cet établissement n''a pas de périmètre d''autorité sanitaire'; end if;
  m1 := (m0 + interval '1 month')::date; t0 := m0::timestamptz; t1 := m1::timestamptz;
  select coalesce(jsonb_agg(f order by f->>'region', f->>'nom'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'id', c.id, 'nom', c.name, 'niveau', c.facility_level, 'region', c.region, 'district', c.district,
      'lat', c.latitude, 'lng', c.longitude,
      'consultations', (select count(*) from opd_visits v where v.clinic_id = c.id and v.status = 'terminee' and v.visit_date >= m0 and v.visit_date < m1),
      'nouveaux_patients', (select count(*) from patients p where p.clinic_id = c.id and p.created_at >= t0 and p.created_at < t1),
      'urgences', (select count(*) from er_visits e where e.clinic_id = c.id and e.arrived_at >= t0 and e.arrived_at < t1),
      'admissions', (select count(*) from admissions a where a.clinic_id = c.id and a.admitted_at >= t0 and a.admitted_at < t1),
      'deces', (select count(*) from admissions a where a.clinic_id = c.id and a.status = 'decede' and a.discharged_at >= t0 and a.discharged_at < t1),
      'accouchements', (select count(*) from deliveries d where d.clinic_id = c.id and d.delivered_at >= t0 and d.delivered_at < t1),
      'lits', (select count(*) from beds b where b.clinic_id = c.id and b.status <> 'bloque'),
      'lits_occupes', (select count(*) from beds b where b.clinic_id = c.id and b.status = 'occupe'),
      'paludisme', (select count(*) from diagnoses x where x.clinic_id = c.id and x.status <> 'errone' and left(x.code, 3) in ('B50', 'B51', 'B52', 'B53', 'B54') and x.created_at >= t0 and x.created_at < t1),
      'mdo', (select count(*) from diagnoses x join icd10 i on i.code = x.code where x.clinic_id = c.id and x.status <> 'errone' and i.notifiable and x.created_at >= t0 and x.created_at < t1),
      'ruptures', (select count(*) from drugs d where d.clinic_id = c.id and d.active and d.reorder_level > 0
                   and coalesce((select sum(quantity) from stock_lots l where l.drug_id = d.id and l.expiry > current_date), 0) = 0),
      'derniere_activite', greatest((select max(v.visit_date)::timestamptz from opd_visits v where v.clinic_id = c.id),
                                    (select max(p.created_at) from patients p where p.clinic_id = c.id))
    ) f
    from clinics c
   where c.share_indicators
     and (g.scope = 'national' or (c.region = g.region and (g.scope = 'region' or c.district = g.district)))
  ) s;
  return jsonb_build_object('mois', m0, 'perimetre', jsonb_build_object('scope', g.scope, 'region', g.region, 'district', g.district, 'label', g.label), 'etablissements', r);
end $$;

revoke all on function set_facility_profile(text, text, text, numeric, numeric, boolean), national_overview(date) from public, anon;
grant execute on function set_facility_profile(text, text, text, numeric, numeric, boolean), national_overview(date) to authenticated;
grant execute on function sn_regions() to authenticated, service_role;
