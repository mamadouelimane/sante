-- Lot 121 : DHIS2 étendu et seuils épidémiques calculés.
--   1. Indicateurs mensuels supplémentaires pour l'entrepôt national : santé de la mère et du nouveau-né (CPN1, CPN4,
--      accouchements, césariennes, naissances vivantes, mort-nés, faible poids, allaitement dans l'heure, hémorragies du
--      post-partum, décès maternels), PCIMA (admissions MAS/MAM, guéris, décès, abandons), vaccination (BCG, Penta 3,
--      RR 1, VAA, total des doses), paludisme confirmé, tuberculose.
--   2. Rapport hebdomadaire SIMR transmissible à DHIS2 (cas et décès par maladie, période AAAAWnn).
--   3. Seuil épidémique calculé sur l'historique de l'établissement (même semaine ± 1 sur les 5 années précédentes :
--      moyenne + 2 écarts-types), courbe des 26 dernières semaines, alerte au premier dépassement de la semaine.

-- Accès : session de l'établissement concerné, ou clé de service (envoi automatique).
create or replace function dhis2_can_read(p_clinic uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'service_role'
      or p_clinic = current_clinic_id()
$$;

create or replace function dhis2_extra_values(p_clinic uuid, p_month text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d0 date; d1 date; r jsonb;
begin
  if not dhis2_can_read(p_clinic) then raise exception 'Accès refusé'; end if;
  if p_month !~ '^\d{4}-\d{2}$' then raise exception 'Mois invalide'; end if;
  d0 := (p_month || '-01')::date; d1 := (d0 + interval '1 month')::date;
  with v as (
    select a.visit_date, row_number() over (partition by a.pregnancy_id order by a.visit_date, a.created_at) as rn
    from anc_visits a where a.clinic_id = p_clinic and a.visit_date < d1),
  dl as (select * from deliveries where clinic_id = p_clinic and delivered_at >= d0 and delivered_at < d1),
  nb as (select n.* from newborns n join dl on dl.id = n.delivery_id),
  mc as (select * from malnutrition_cases where clinic_id = p_clinic),
  vc as (select * from vaccinations where clinic_id = p_clinic and not coalesce(given_elsewhere, false) and given_on >= d0 and given_on < d1),
  ic as (select * from idsr_cases where clinic_id = p_clinic and classification <> 'ecarte' and onset_date >= d0 and onset_date < d1)
  select jsonb_build_object(
    'cpn1', (select count(*) from v where rn = 1 and visit_date >= d0),
    'cpn4', (select count(*) from v where rn = 4 and visit_date >= d0),
    'accouchements', (select count(*) from dl),
    'cesariennes', (select count(*) from dl where mode = 'cesarienne'),
    'hpp', (select count(*) from dl where blood_loss_ml >= 500),
    'naissances_vivantes', (select count(*) from nb where alive),
    'mort_nes', (select count(*) from nb where not alive),
    'faible_poids', (select count(*) from nb where alive and weight_g < 2500),
    'allaitement_1h', (select count(*) from nb where alive and breastfed_1h),
    'deces_maternels', (select count(*) from ic where disease_code = 'deces_maternel'),
    'mas_admissions', (select count(*) from mc where classification in ('mas', 'mas_compliquee') and opened_at >= d0 and opened_at < d1),
    'mam_admissions', (select count(*) from mc where classification = 'mam' and opened_at >= d0 and opened_at < d1),
    'pcima_gueris', (select count(*) from mc where status = 'gueri' and closed_at >= d0 and closed_at < d1),
    'pcima_deces', (select count(*) from mc where status = 'deces' and closed_at >= d0 and closed_at < d1),
    'pcima_abandons', (select count(*) from mc where status = 'abandon' and closed_at >= d0 and closed_at < d1),
    'vacc_bcg', (select count(*) from vc where vaccine = 'BCG'),
    'vacc_penta3', (select count(*) from vc where vaccine = 'PENTA' and dose = 3),
    'vacc_rr1', (select count(*) from vc where vaccine = 'RR' and dose = 1),
    'vacc_vaa', (select count(*) from vc where vaccine = 'VAA'),
    'vacc_doses', (select count(*) from vc),
    'palu_confirmes', (select count(*) from ic where disease_code = 'paludisme' and classification = 'confirme'),
    'tb_cas', (select count(*) from ic where disease_code = 'tuberculose')
  ) into r;
  return r;
end $$;

-- Cas et décès SIMR d'une semaine épidémiologique ISO, pour un établissement donné.
create or replace function idsr_week_values(p_clinic uuid, p_year integer, p_week integer)
returns table(disease_code text, cas bigint, deces bigint)
language plpgsql stable security definer set search_path = public as $$
declare d0 date;
begin
  if not dhis2_can_read(p_clinic) then raise exception 'Accès refusé'; end if;
  d0 := to_date(p_year::text || '-' || lpad(p_week::text, 2, '0'), 'IYYY-IW');
  return query
    select d.code, count(c.id), count(c.id) filter (where c.outcome = 'decede')
    from idsr_diseases d
    left join idsr_cases c on c.disease_code = d.code and c.clinic_id = p_clinic and c.classification <> 'ecarte' and c.onset_date >= d0 and c.onset_date < d0 + 7
    group by d.code, d.sort order by d.sort;
end $$;

-- Seuil épidémique : semaines comparables (même semaine ± 1) des 5 années précédentes, depuis le premier cas enregistré
-- par l'établissement. Au moins 6 semaines de référence sont exigées, sinon pas de seuil calculé.
create or replace function idsr_threshold(p_clinic uuid, p_disease text, p_d0 date)
returns table(attendu numeric, seuil numeric, points integer)
language sql stable security definer set search_path = public as $$
  with first_case as (select date_trunc('week', min(onset_date))::date as f from idsr_cases where clinic_id = p_clinic),
  ref as (
    select (p_d0 - (k * 364 + j * 7))::date as w0
    from generate_series(1, 5) k, generate_series(-1, 1) j, first_case
    where first_case.f is not null and (p_d0 - (k * 364 + j * 7))::date >= first_case.f),
  cnt as (
    select r.w0, (select count(*) from idsr_cases c where c.clinic_id = p_clinic and c.disease_code = p_disease and c.classification <> 'ecarte'
                   and c.onset_date >= r.w0 and c.onset_date < r.w0 + 7) as n
    from ref r)
  select case when count(*) >= 6 then round(avg(n), 1) end,
         case when count(*) >= 6 then round(avg(n) + 2 * coalesce(stddev_samp(n), 0), 1) end,
         count(*)::int
  from cnt
$$;

create or replace function idsr_trend(p_disease text, p_weeks integer default 26)
returns table(debut date, annee integer, semaine integer, cas bigint, attendu numeric, seuil numeric)
language plpgsql stable security definer set search_path = public as $$
declare cl uuid := current_clinic_id(); w date;
begin
  if not has_role('admin', 'direction', 'medecin', 'infirmier', 'qualite', 'labo') then raise exception 'Accès refusé'; end if;
  for w in select generate_series(date_trunc('week', current_date)::date - (least(greatest(p_weeks, 4), 104) - 1) * 7, date_trunc('week', current_date)::date, interval '7 days')::date loop
    debut := w; annee := extract(isoyear from w)::int; semaine := extract(week from w)::int;
    select count(*) into cas from idsr_cases c where c.clinic_id = cl and c.disease_code = p_disease and c.classification <> 'ecarte' and c.onset_date >= w and c.onset_date < w + 7;
    select t.attendu, t.seuil into attendu, seuil from idsr_threshold(cl, p_disease, w) t;
    return next;
  end loop;
end $$;

-- Alerte au premier dépassement du seuil calculé dans la semaine (maladies à seuil, hors notification immédiate qui
-- alerte déjà à chaque cas).
create or replace function idsr_cases_epidemic() returns trigger
language plpgsql security definer set search_path = public as $$
declare d idsr_diseases; w0 date; n integer; t record;
begin
  if new.classification = 'ecarte' then return null; end if;
  select * into d from idsr_diseases where code = new.disease_code;
  if d.immediate then return null; end if;
  w0 := date_trunc('week', new.onset_date)::date;
  select count(*) into n from idsr_cases where clinic_id = new.clinic_id and disease_code = new.disease_code and classification <> 'ecarte' and onset_date >= w0 and onset_date < w0 + 7;
  select * into t from idsr_threshold(new.clinic_id, new.disease_code, w0);
  if t.seuil is not null and n > t.seuil and n - 1 <= t.seuil then
    perform notify_staff(new.clinic_id, array['admin', 'direction', 'medecin']::staff_role[], 'critical',
      'Seuil épidémique dépassé : ' || d.name,
      format('%s cas pour la semaine du %s, pour %s attendus (seuil %s, calculé sur les années précédentes). Investiguer et alerter le district sanitaire.',
             n, to_char(w0, 'DD/MM/YYYY'), t.attendu, t.seuil),
      '/surveillance/tendances?maladie=' || d.code, null);
  end if;
  return null;
end $$;
drop trigger if exists idsr_cases_epidemic on idsr_cases;
create trigger idsr_cases_epidemic after insert on idsr_cases for each row execute function idsr_cases_epidemic();

revoke all on function dhis2_extra_values(uuid, text), idsr_week_values(uuid, integer, integer), idsr_threshold(uuid, text, date), idsr_trend(text, integer) from public, anon;
grant execute on function dhis2_extra_values(uuid, text), idsr_week_values(uuid, integer, integer), idsr_trend(text, integer) to authenticated, service_role;
grant execute on function idsr_threshold(uuid, text, date) to service_role;

-- Les envois peuvent désormais porter sur une semaine SIMR (« 2026W48 ») en plus d'un mois (« 202611 »).
alter table dhis2_submissions drop constraint if exists dhis2_submissions_period_check;
alter table dhis2_submissions add constraint dhis2_submissions_period_check check (period ~ '^\d{6}$' or period ~ '^\d{4}W\d{1,2}$');
