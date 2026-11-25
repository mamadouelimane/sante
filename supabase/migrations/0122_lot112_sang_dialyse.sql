-- Lot 112 : sécurité transfusionnelle et hémodialyse.
--  Transfusion (OMS, AABB, hémovigilance ANSM) :
--   * gestion du sang du patient (PBM) : culot globulaire programmé avec Hb ≥ 8 g/dl → justification obligatoire ;
--   * double détermination du groupe sur deux prélèvements distincts et recherche d'agglutinines irrégulières (RAI)
--     de moins de 72 h avant toute délivrance de globules non vitale ;
--   * contrôle ultime au lit à deux soignants : scan du numéro de poche, test de contrôle ABO du patient, délai depuis la
--     délivrance (≤ 6 h) ; constantes à 15 min ; réaction typée (classification ISBT) et imputabilité ;
--   * indicateurs : traçabilité, réactions pour 1 000 poches, perte (péremption, destruction), ratio demandées/transfusées.
--  Hémodialyse (KDOQI 2015, KDIGO) :
--   * URR et Kt/V (Daugirdas II) calculés à partir des urées, prise de poids interdialytique, hypotension per-dialytique ;
--   * sérologies VHB/VHC/VIH de moins de 6 mois obligatoires pour brancher ; AgHBs positif → poste isolé imposé ;
--   * alertes (Kt/V < 1,2, prise de poids > 4 % du poids sec) et indicateurs (cibles KDOQI, part des fistules).

-- ================================================================ transfusion
alter table transfusion_requests add column if not exists hb_justification text;
alter table transfusion_requests add column if not exists rai_result text check (rai_result is null or rai_result in ('negative', 'positive'));
alter table transfusion_requests add column if not exists rai_at timestamptz;
alter table transfusion_requests add column if not exists rai_specificity text;

create table if not exists blood_group_tests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  patient_id uuid not null references patients(id) on delete cascade,
  abo text not null check (abo in ('A', 'B', 'AB', 'O')),
  rh text not null check (rh in ('+', '-')),
  sample_at timestamptz not null,
  sampled_by text not null,                       -- préleveur (deux prélèvements par deux personnes de préférence)
  tested_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
select apply_tenant_policies('blood_group_tests', array['admin', 'labo']::staff_role[]);
revoke insert, update, delete on blood_group_tests from authenticated;

create or replace function record_blood_group(p_patient uuid, p_abo text, p_rh text, p_sample_at timestamptz, p_sampled_by text) returns int
language plpgsql security definer set search_path = public as $$
declare n int; other text;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  if not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if coalesce(trim(p_sampled_by), '') = '' or p_sample_at is null then raise exception 'Indiquez le préleveur et l''heure du prélèvement'; end if;
  if exists (select 1 from blood_group_tests where patient_id = p_patient and sample_at = p_sample_at) then
    raise exception 'Même prélèvement : la seconde détermination exige un prélèvement distinct'; end if;
  select abo || rh into other from blood_group_tests where patient_id = p_patient and abo || rh <> p_abo || p_rh limit 1;
  insert into blood_group_tests(clinic_id, patient_id, abo, rh, sample_at, sampled_by) values (current_clinic_id(), p_patient, p_abo, p_rh, p_sample_at, trim(p_sampled_by));
  if other is not null then
    perform notify_staff(current_clinic_id(), array['labo', 'medecin']::staff_role[], 'critical', 'Groupe sanguin DISCORDANT',
      'Détermination ' || p_abo || p_rh || ' ≠ ' || other || ' : erreur d''identification possible, nouveau prélèvement.', '/banque-de-sang', p_patient);
  end if;
  select count(*) into n from blood_group_tests where patient_id = p_patient and abo = p_abo and rh = p_rh;
  if n >= 2 and other is null then update patients set blood_group = p_abo || p_rh where id = p_patient; end if;
  return n;
end $$;

create or replace function record_rai(p_request uuid, p_result text, p_at timestamptz, p_specificity text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé au laboratoire'; end if;
  if p_result not in ('negative', 'positive') then raise exception 'Résultat inconnu'; end if;
  if p_result = 'positive' and coalesce(trim(p_specificity), '') = '' then raise exception 'RAI positive : précisez la spécificité (anti-D, anti-Kell…) pour choisir des poches phénotypées'; end if;
  update transfusion_requests set rai_result = p_result, rai_at = coalesce(p_at, now()), rai_specificity = nullif(trim(p_specificity), '')
   where id = p_request and clinic_id = current_clinic_id() and status in ('demandee', 'prete');
  if not found then raise exception 'Demande introuvable ou close'; end if;
end $$;

-- seuil transfusionnel (stratégie restrictive, AABB 2023) et prérequis immuno-hématologiques
create or replace function transfusion_requests_lot112() returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_op = 'INSERT' then
    new.hb_justification := coalesce(new.hb_justification, nullif(current_setting('gravity.hb_justification', true), ''));
    if new.product = 'CGR' and new.urgency = 'programmee' and new.hb is null then raise exception 'Culot globulaire programmé : indiquez l''hémoglobine récente'; end if;
    if new.product = 'CGR' and new.urgency = 'programmee' and new.hb >= 8 and coalesce(length(trim(new.hb_justification)), 0) < 10 then
      raise exception 'Hb % g/dl ≥ 8 : la transfusion programmée doit être justifiée (cardiopathie, saignement actif, symptômes)', new.hb;
    end if;
    return new;
  end if;
  if new.status = 'prete' and old.status = 'demandee' and new.urgency <> 'vitale' and new.product in ('CGR', 'ST') then
    select count(distinct sample_at) into n from blood_group_tests where patient_id = new.patient_id and abo = new.patient_abo and rh = new.patient_rh;
    if n < 2 then raise exception 'Double détermination du groupe sanguin requise (% sur 2) sur deux prélèvements distincts', n; end if;
    if exists (select 1 from blood_group_tests where patient_id = new.patient_id and abo || rh <> new.patient_abo || new.patient_rh) then
      raise exception 'Déterminations du groupe discordantes : délivrance impossible, nouveau prélèvement'; end if;
    if new.rai_at is null or new.rai_at < now() - interval '72 hours' then raise exception 'RAI de moins de 72 h obligatoire avant la délivrance de globules'; end if;
  end if;
  return new;
end $$;
drop trigger if exists transfusion_requests_lot112 on transfusion_requests;
create trigger transfusion_requests_lot112 before insert or update on transfusion_requests for each row execute function transfusion_requests_lot112();

create or replace function request_transfusion(p_patient uuid, p_admission uuid, p_product text, p_qty integer, p_urgency text, p_indication text, p_hb numeric, p_justification text)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform set_config('gravity.hb_justification', coalesce(trim(p_justification), ''), true);
  return request_transfusion(p_patient, p_admission, p_product, p_qty, p_urgency, p_indication, p_hb);
end $$;

-- contrôle ultime au lit, constantes à 15 min, réaction typée
alter table transfusions add column if not exists second_checker uuid references profiles(id) on delete set null;
alter table transfusions add column if not exists scanned_unit text;
alter table transfusions add column if not exists bedside_abo text;
alter table transfusions add column if not exists vitals_15 text;
alter table transfusions add column if not exists vitals_15_at timestamptz;
alter table transfusions add column if not exists reaction_type text check (reaction_type is null or reaction_type in
  ('allergique_mineure', 'anaphylaxie', 'fievre_non_hemolytique', 'hemolytique_aigue', 'surcharge_circulatoire', 'trali', 'contamination_bacterienne', 'hypotension', 'autre'));
alter table transfusions add column if not exists imputability int check (imputability is null or imputability between 0 and 3);

create or replace function transfusions_lot112() returns trigger language plpgsql security definer set search_path = public as $$
declare u blood_units; r transfusion_requests; g text; p patients;
begin
  if new.started_at is not null and old.started_at is null then
    select * into u from blood_units where id = new.unit_id;
    select * into r from transfusion_requests where id = new.request_id;
    if new.second_checker is null or new.second_checker = auth.uid() then raise exception 'Contrôle ultime : un second soignant doit vérifier avec vous'; end if;
    if upper(trim(coalesce(new.scanned_unit, ''))) <> upper(u.unit_number) then raise exception 'Le numéro scanné ne correspond pas à la poche % : NE PAS TRANSFUSER', u.unit_number; end if;
    g := coalesce(r.patient_abo, '');
    if new.bedside_abo is null then raise exception 'Test de contrôle ABO au lit obligatoire'; end if;
    if new.bedside_abo <> g then raise exception 'ALERTE : test au lit % ≠ groupe du receveur % : NE PAS TRANSFUSER, appeler le médecin et la banque de sang', new.bedside_abo, g; end if;
    if u.product in ('ST', 'CGR') and not abo_compatible(u.product, u.abo, u.rh, new.bedside_abo, coalesce(r.patient_rh, '+')) then
      raise exception 'ALERTE : poche % incompatible avec le test au lit : NE PAS TRANSFUSER', u.abo || u.rh; end if;
    if new.delivered_at < now() - interval '6 hours' then raise exception 'Poche délivrée il y a plus de 6 h : la retourner à la banque de sang'; end if;
  end if;
  if new.ended_at is not null and old.ended_at is null then
    if new.reaction and new.reaction_type is null then raise exception 'Réaction transfusionnelle : précisez le type (hémovigilance)'; end if;
    if not new.reaction and new.vitals_15 is null and new.ended_at > new.started_at + interval '15 minutes' then
      raise exception 'Surveillance : notez les constantes 15 minutes après le début'; end if;
  end if;
  return new;
end $$;
drop trigger if exists transfusions_lot112 on transfusions;
create trigger transfusions_lot112 before update on transfusions for each row execute function transfusions_lot112();

create or replace function transfusion_start(p_id uuid, p_scan text, p_bedside_abo text, p_second uuid, p_vitals text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if p_second is not null and not exists (select 1 from profiles where id = p_second and clinic_id = current_clinic_id() and active and role in ('infirmier', 'medecin', 'admin')) then
    raise exception 'Second soignant introuvable'; end if;
  update transfusions set second_checker = p_second, scanned_unit = nullif(trim(p_scan), ''), bedside_abo = nullif(p_bedside_abo, '')
   where id = p_id and clinic_id = current_clinic_id() and started_at is null;
  perform transfusion_action(p_id, 'debuter', true, p_vitals, false, null);
end $$;

create or replace function transfusion_vitals15(p_id uuid, p_vitals text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if coalesce(trim(p_vitals), '') = '' then raise exception 'Saisissez les constantes (TA, pouls, température)'; end if;
  update transfusions set vitals_15 = trim(p_vitals), vitals_15_at = now() where id = p_id and clinic_id = current_clinic_id() and started_at is not null and ended_at is null;
  if not found then raise exception 'Transfusion non en cours'; end if;
end $$;

create or replace function transfusion_finish(p_id uuid, p_vitals text, p_reaction boolean, p_type text, p_imputability int, p_details text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  update transfusions set reaction_type = case when coalesce(p_reaction, false) then nullif(p_type, '') end, imputability = case when coalesce(p_reaction, false) then p_imputability end
   where id = p_id and clinic_id = current_clinic_id() and ended_at is null;
  perform transfusion_action(p_id, 'terminer', null, p_vitals, p_reaction, p_details);
end $$;

-- l'ancien démarrage simplifié n'est plus accepté : il passe par transfusion_start (contrôle complet, vérifié par déclencheur)

create or replace function blood_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (select t.* from transfusions t where t.clinic_id = current_clinic_id() and t.started_at >= p_from and t.started_at < p_to + 1),
  r as (select * from transfusion_requests where clinic_id = current_clinic_id() and requested_at >= p_from and requested_at < p_to + 1),
  u as (select * from blood_units where clinic_id = current_clinic_id() and status_at >= p_from and status_at < p_to + 1)
  select jsonb_build_object(
    'transfused', (select count(*) from t where ended_at is not null),
    'traced', (select count(*) from t where ended_at is not null and bedside_check and second_checker is not null and vitals_15 is not null),
    'reactions', (select count(*) from t where reaction),
    'by_type', (select coalesce(jsonb_object_agg(reaction_type, n), '{}') from (select reaction_type, count(*) n from t where reaction group by 1) x),
    'requests', (select count(*) from r),
    'requested_units', (select coalesce(sum(quantity), 0) from r where status <> 'annulee'),
    'cgr_programmed', (select count(*) from r where product = 'CGR' and urgency = 'programmee'),
    'cgr_hb_over8', (select count(*) from r where product = 'CGR' and urgency = 'programmee' and hb >= 8),
    'wasted', (select count(*) from u where status in ('perime', 'detruit')),
    'issued', (select count(*) from u where status in ('delivre', 'transfuse')),
    'vital', (select count(*) from r where urgency = 'vitale'))
$$;

-- ================================================================ hémodialyse
alter table dialysis_patients add column if not exists hbsag text check (hbsag is null or hbsag in ('negatif', 'positif'));
alter table dialysis_patients add column if not exists hcv text check (hcv is null or hcv in ('negatif', 'positif'));
alter table dialysis_patients add column if not exists hiv text check (hiv is null or hiv in ('negatif', 'positif'));
alter table dialysis_patients add column if not exists serology_at date;
alter table dialysis_sessions add column if not exists pre_urea numeric;
alter table dialysis_sessions add column if not exists post_urea numeric;
alter table dialysis_sessions add column if not exists urr numeric;
alter table dialysis_sessions add column if not exists idwg_kg numeric;
alter table dialysis_sessions add column if not exists idh boolean not null default false;
alter table dialysis_sessions add column if not exists access_used text check (access_used is null or access_used in ('fav', 'prothese', 'catheter'));

create or replace function dialysis_serology(p_enrollment uuid, p_hbsag text, p_hcv text, p_hiv text, p_on date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if p_hbsag is null or p_hcv is null or p_hiv is null or p_on is null then raise exception 'Renseignez AgHBs, VHC, VIH et la date du prélèvement'; end if;
  if p_on > current_date then raise exception 'Date dans le futur'; end if;
  update dialysis_patients set hbsag = p_hbsag, hcv = p_hcv, hiv = p_hiv, serology_at = p_on, isolation = isolation or p_hbsag = 'positif'
   where id = p_enrollment and clinic_id = current_clinic_id();
  if not found then raise exception 'Patient de dialyse introuvable'; end if;
end $$;

create or replace function dialysis_session_labs(p_id uuid, p_pre_urea numeric, p_post_urea numeric, p_idh boolean, p_access text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if p_pre_urea is not null and p_post_urea is not null and p_post_urea >= p_pre_urea then raise exception 'Urée après séance supérieure ou égale à l''urée avant : vérifiez les prélèvements'; end if;
  update dialysis_sessions set pre_urea = coalesce(p_pre_urea, pre_urea), post_urea = coalesce(p_post_urea, post_urea), idh = coalesce(p_idh, idh), access_used = coalesce(nullif(p_access, ''), access_used)
   where id = p_id and clinic_id = current_clinic_id() and status in ('prevue', 'en_cours');
  if not found then raise exception 'Séance introuvable ou close'; end if;
end $$;

create or replace function dialysis_sessions_lot112() returns trigger language plpgsql security definer set search_path = public as $$
declare e dialysis_patients; last_post numeric; r numeric; t numeric;
begin
  select * into e from dialysis_patients where id = new.enrollment_id;
  if new.status = 'en_cours' and old.status = 'prevue' then
    if e.serology_at is null or e.serology_at < current_date - 180 then
      raise exception 'Sérologies VHB, VHC, VIH de moins de 6 mois obligatoires avant de brancher (dernières : %)', coalesce(to_char(e.serology_at, 'DD/MM/YYYY'), 'aucune'); end if;
    if e.hbsag = 'positif' and not e.isolation then raise exception 'AgHBs positif : dialyse sur poste et générateur dédiés uniquement'; end if;
    select post_weight into last_post from dialysis_sessions where enrollment_id = new.enrollment_id and status = 'terminee' and day < new.day order by day desc limit 1;
    if last_post is not null and new.pre_weight is not null then new.idwg_kg := round(new.pre_weight - last_post, 1); end if;
  end if;
  if new.status = 'terminee' and old.status = 'en_cours' then
    if new.pre_urea is not null and new.post_urea is not null then
      r := new.post_urea / new.pre_urea;
      new.urr := round((1 - r) * 100, 1);
      t := coalesce(new.duration_min, 240) / 60.0;
      if new.ktv is null and new.post_weight is not null and new.post_weight > 0 then
        -- Daugirdas II : spKt/V = −ln(R − 0,008·t) + (4 − 3,5·R)·UF/W
        new.ktv := round((-ln(greatest(r - 0.008 * t, 0.01)) + (4 - 3.5 * r) * (coalesce(new.pre_weight, new.post_weight) - new.post_weight) / new.post_weight)::numeric, 2);
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists dialysis_sessions_lot112 on dialysis_sessions;
create trigger dialysis_sessions_lot112 before update on dialysis_sessions for each row execute function dialysis_sessions_lot112();

create or replace function dialysis_sessions_alerts() returns trigger language plpgsql security definer set search_path = public as $$
declare e dialysis_patients;
begin
  select * into e from dialysis_patients where id = new.enrollment_id;
  if new.status = 'terminee' and old.status <> 'terminee' and new.ktv is not null and new.ktv < 1.2 then
    perform notify_staff(new.clinic_id, array['medecin']::staff_role[], 'warn', 'Dialyse : Kt/V insuffisant', 'Kt/V ' || new.ktv || ' (< 1,2) : revoir durée, débit sang, abord.', '/dialyse?jour=' || new.day, new.patient_id);
  end if;
  if new.status = 'en_cours' and old.status = 'prevue' and new.idwg_kg is not null and e.dry_weight is not null and new.idwg_kg > 0.04 * e.dry_weight then
    perform notify_staff(new.clinic_id, array['medecin']::staff_role[], 'warn', 'Dialyse : prise de poids interdialytique élevée',
      '+' || new.idwg_kg || ' kg (> 4 % du poids sec) : restriction hydrosodée, séance plus longue.', '/dialyse?jour=' || new.day, new.patient_id);
  end if;
  return null;
end $$;
drop trigger if exists dialysis_sessions_alerts on dialysis_sessions;
create trigger dialysis_sessions_alerts after update on dialysis_sessions for each row execute function dialysis_sessions_alerts();

create or replace function dialysis_indicators(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select s.*, e.dry_weight, e.vascular_access from dialysis_sessions s join dialysis_patients e on e.id = s.enrollment_id
             where s.clinic_id = current_clinic_id() and s.day between p_from and p_to),
  e as (select * from dialysis_patients where clinic_id = current_clinic_id() and active)
  select jsonb_build_object(
    'planned', (select count(*) from s where status <> 'annulee'),
    'done', (select count(*) from s where status = 'terminee'),
    'missed', (select count(*) from s where status = 'absent'),
    'ktv_measured', (select count(*) from s where status = 'terminee' and ktv is not null),
    'ktv_ok', (select count(*) from s where status = 'terminee' and ktv >= 1.2),
    'urr_ok', (select count(*) from s where status = 'terminee' and urr >= 65),
    'idwg_high', (select count(*) from s where idwg_kg is not null and dry_weight is not null and idwg_kg > 0.04 * dry_weight),
    'idwg_measured', (select count(*) from s where idwg_kg is not null),
    'idh', (select count(*) from s where idh),
    'patients', (select count(*) from e),
    'fistula', (select count(*) from e where vascular_access in ('fav', 'prothese')),
    'serology_ok', (select count(*) from e where serology_at >= current_date - 180),
    'hbsag_pos', (select count(*) from e where hbsag = 'positif'))
$$;

-- ================================================================ droits
grant select on blood_group_tests to authenticated;
grant all on blood_group_tests to service_role;
drop trigger if exists blood_group_tests_audit on blood_group_tests;
create trigger blood_group_tests_audit after insert or update or delete on blood_group_tests for each row execute function trg_audit();
revoke all on function record_blood_group(uuid, text, text, timestamptz, text), record_rai(uuid, text, timestamptz, text),
  request_transfusion(uuid, uuid, text, integer, text, text, numeric, text), transfusion_start(uuid, text, text, uuid, text), transfusion_vitals15(uuid, text),
  transfusion_finish(uuid, text, boolean, text, int, text), blood_indicators(date, date), dialysis_serology(uuid, text, text, text, date),
  dialysis_session_labs(uuid, numeric, numeric, boolean, text), dialysis_indicators(date, date) from public, anon;
grant execute on function record_blood_group(uuid, text, text, timestamptz, text), record_rai(uuid, text, timestamptz, text),
  request_transfusion(uuid, uuid, text, integer, text, text, numeric, text), transfusion_start(uuid, text, text, uuid, text), transfusion_vitals15(uuid, text),
  transfusion_finish(uuid, text, boolean, text, int, text), blood_indicators(date, date), dialysis_serology(uuid, text, text, text, date),
  dialysis_session_labs(uuid, numeric, numeric, boolean, text), dialysis_indicators(date, date) to authenticated, service_role;
