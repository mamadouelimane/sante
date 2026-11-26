-- Lot 122 : examens spécialisés reliés au dossier patient et rappels de suivi.
--   Règles de suivi par examen chronique (intervalle recommandé), raccourcies quand le dernier résultat est anormal :
--   « attention » → moitié de l'intervalle, « urgent » → quart (au moins 7 jours). Liste des suivis à faire ou en
--   retard de l'établissement ou d'un patient (patients décédés exclus).

create table if not exists specialty_followup_rules (
  form text primary key,
  days integer not null check (days between 1 and 3650),
  note text
);
alter table specialty_followup_rules enable row level security;
drop policy if exists specialty_followup_rules_read on specialty_followup_rules;
create policy specialty_followup_rules_read on specialty_followup_rules for select to authenticated using (true);
revoke insert, update, delete on specialty_followup_rules from authenticated;

insert into specialty_followup_rules(form, days, note) values
  ('diabete_suivi', 90, 'HbA1c tous les 3 mois (ADA)'),
  ('cardio_hta', 90, 'Contrôle tensionnel trimestriel'),
  ('cardio_fa', 180, 'Réévaluation CHA2DS2-VASc et HAS-BLED'),
  ('nephro_mrc', 90, 'Suivi KDIGO selon le stade'),
  ('nephro_ira', 7, 'Contrôle de la créatinine'),
  ('hemato_drepanocytose', 90, 'Suivi trimestriel'),
  ('hemato_anemie', 60, 'Contrôle de l''hémoglobine après traitement'),
  ('infect_vih', 180, 'Charge virale semestrielle'),
  ('infect_hepatite_b', 180, 'Suivi semestriel (ALAT, ADN, échographie si cirrhose)'),
  ('pneumo_act', 90, 'Contrôle de l''asthme'),
  ('pneumo_tb', 60, 'Contrôles bacilloscopiques (M2, M5, M6)'),
  ('gastro_child_pugh', 180, 'Suivi de la cirrhose'),
  ('endo_thyroide', 60, 'TSH 6 à 8 semaines après adaptation'),
  ('rhumato_das28', 90, 'Treat to target (EULAR)'),
  ('rhumato_goutte', 90, 'Uricémie jusqu''à la cible'),
  ('neuro_epilepsie', 180, 'Suivi semestriel'),
  ('oph_examen', 365, 'Examen annuel'),
  ('uro_ipss', 180, 'Réévaluation des symptômes'),
  ('gyneco_col', 1095, 'Dépistage tous les 3 ans si normal'),
  ('gyneco_sein', 365, 'Contrôle annuel'),
  ('geriatrie_ega', 365, 'Évaluation gériatrique annuelle'),
  ('pallia_esas', 7, 'Réévaluation hebdomadaire des symptômes'),
  ('tx_suivi_rein', 30, 'Suivi mensuel de greffe'),
  ('tx_meld', 90, 'Actualisation du score sur liste'),
  ('mf_noma', 7, 'Suivi hebdomadaire jusqu''à cicatrisation'),
  ('addicto_auditc', 90, 'Réévaluation de la consommation'),
  ('douleur_dn4', 30, 'Réévaluation de la douleur'),
  ('sport_preparticipation', 365, 'Visite annuelle'),
  ('travail_aptitude', 365, 'Visite périodique')
on conflict (form) do update set days = excluded.days, note = excluded.note;

create index if not exists specialty_exams_patient_form on specialty_exams(patient_id, form, created_at desc);

create or replace function specialty_due(p_horizon integer default 14, p_patient uuid default null)
returns table(patient_id uuid, file_number text, first_name text, last_name text, specialty text, form text, exam_id uuid,
              last_at timestamptz, last_level text, due_on date, days_late integer, note text)
language sql stable security definer set search_path = public as $$
  with last as (
    select distinct on (e.patient_id, e.form) e.*
    from specialty_exams e
    where e.clinic_id = current_clinic_id() and (p_patient is null or e.patient_id = p_patient)
      and has_role('admin', 'medecin', 'infirmier', 'direction', 'qualite')
    order by e.patient_id, e.form, e.created_at desc)
  select l.patient_id, p.file_number, p.first_name, p.last_name, l.specialty, l.form, l.id, l.created_at, l.level,
         d.due, (current_date - d.due)::int, r.note
  from last l
  join specialty_followup_rules r on r.form = l.form
  join patients p on p.id = l.patient_id and p.deceased_at is null
  cross join lateral (select (l.created_at::date + greatest(7, round(r.days * case l.level when 'urgent' then 0.25 when 'attention' then 0.5 else 1 end))::int) as due) d
  where d.due <= current_date + greatest(0, least(p_horizon, 365))
  order by d.due, p.last_name
$$;
revoke all on function specialty_due(integer, uuid) from public, anon;
grant execute on function specialty_due(integer, uuid) to authenticated, service_role;
