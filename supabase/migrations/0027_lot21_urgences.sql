-- Lot 21 : urgences — scores de gravité (NEWS2, Glasgow), réévaluation, tableau mural, statistiques de passage.

alter table er_visits add column if not exists news2 integer check (news2 between 0 and 20);
alter table er_visits add column if not exists gcs integer check (gcs between 3 and 15);
alter table er_visits add column if not exists suggested_triage integer check (suggested_triage between 1 and 5);
alter table er_visits add column if not exists reevaluated_at timestamptz;
alter table vitals add column if not exists gcs integer check (gcs between 3 and 15);
alter table vitals add column if not exists er_visit_id uuid references er_visits(id) on delete set null;

-- statistiques de passage sur une période : délais (médiane, 90e centile), durée de séjour, orientation, affluence
create or replace function er_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with v as (
    select e.*, extract(epoch from (e.seen_at - e.arrived_at)) / 60 as wait_min, extract(epoch from (e.left_at - e.arrived_at)) / 60 as los_min
    from er_visits e
    where e.clinic_id = current_clinic_id() and e.arrived_at >= p_from and e.arrived_at < p_to + 1
      and has_role('admin','direction','medecin','infirmier')
  )
  select jsonb_build_object(
    'total', (select count(*) from v),
    'jours', greatest(1, p_to - p_from + 1),
    'attente_mediane', (select round(percentile_cont(0.5) within group (order by wait_min))::int from v where wait_min is not null),
    'sejour_median', (select round(percentile_cont(0.5) within group (order by los_min))::int from v where los_min is not null),
    'partis_sans_soins', (select count(*) from v where orientation = 'parti_sans_soins'),
    'hospitalises', (select count(*) from v where orientation = 'hospitalisation'),
    'deces', (select count(*) from v where orientation = 'decede'),
    'sous_tri', (select count(*) from v where suggested_triage is not null and triage > suggested_triage),
    'par_tri', (select coalesce(jsonb_agg(x order by x.triage), '[]') from (
        select triage, count(*) as n,
               round(percentile_cont(0.5) within group (order by wait_min))::int as attente_med,
               round(percentile_cont(0.9) within group (order by wait_min))::int as attente_p90,
               round(percentile_cont(0.5) within group (order by los_min))::int as sejour_med,
               count(*) filter (where orientation = 'hospitalisation') as hospit
        from v group by triage) x),
    'par_orientation', (select coalesce(jsonb_object_agg(coalesce(orientation, 'en_cours'), n), '{}') from (select orientation, count(*) n from v group by 1) x),
    'par_heure', (select coalesce(jsonb_agg(n order by h), '[]') from (select h, (select count(*) from v where extract(hour from v.arrived_at at time zone 'Africa/Dakar') = h) n from generate_series(0, 23) h) x),
    'par_jour', (select coalesce(jsonb_agg(jsonb_build_object('jour', d, 'n', (select count(*) from v where (v.arrived_at at time zone 'Africa/Dakar')::date = d)) order by d), '[]')
                 from generate_series(p_from, p_to, interval '1 day') d),
    'motifs', (select coalesce(jsonb_agg(jsonb_build_object('motif', complaint, 'n', n) order by n desc), '[]') from (
        select complaint, count(*) n from v group by complaint order by n desc limit 8) x)
  );
$$;
revoke execute on function er_stats(date, date) from public, anon;
grant execute on function er_stats(date, date) to authenticated;
