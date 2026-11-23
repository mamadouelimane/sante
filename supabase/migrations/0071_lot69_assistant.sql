-- Lot 69 : assistant clinique local (sans service extérieur, aucune donnée ne sort de l'établissement).
--  1. Synthèse du dossier présentée au médecin avant la consultation.
--  2. Aide au codage CIM-10 à partir du texte libre (motif, observation), avec un dictionnaire des termes
--     courants employés dans les services (abréviations comprises).
--  3. Journal des suggestions : chaque proposition acceptée ou refusée est tracée, avec le moteur utilisé.

create table if not exists icd_synonyms (
  term text primary key check (term = lower(term)),
  code text not null references icd10(code) on delete cascade
);
grant select on icd_synonyms to authenticated;
grant all on icd_synonyms to service_role;
revoke all on icd_synonyms from anon;

insert into icd_synonyms(term, code) values
  ('palu', 'B54'), ('paludisme', 'B54'), ('paludisme simple', 'B54'), ('acces palustre', 'B54'), ('paludisme grave', 'B50.8'), ('neuropaludisme', 'B50.0'), ('tdr positif', 'B54'),
  ('hta', 'I10'), ('hypertension', 'I10'), ('hypertension arterielle', 'I10'), ('tension elevee', 'I10'),
  ('diabete', 'E14.9'), ('diabete type 2', 'E11'), ('dt2', 'E11'), ('diabete type 1', 'E10'), ('dt1', 'E10'), ('hypoglycemie', 'E16.2'),
  ('gastro', 'A09'), ('gastroenterite', 'A09'), ('gastro-enterite', 'A09'), ('diarrhee', 'A09'), ('diarrhee aigue', 'A09'),
  ('pneumonie', 'J18.9'), ('pneumopathie', 'J18.9'), ('bronchite', 'J20.9'), ('bronchiolite', 'J21.9'), ('angine', 'J03.9'), ('amygdalite', 'J03.9'),
  ('pharyngite', 'J02.9'), ('rhinopharyngite', 'J00'), ('rhume', 'J00'), ('grippe', 'J11.1'), ('ira', 'J06.9'), ('sinusite', 'J01.9'),
  ('asthme', 'J45.9'), ('crise d''asthme', 'J45.9'), ('bpco', 'J44.9'), ('otite', 'H66.9'), ('conjonctivite', 'H10.9'),
  ('infection urinaire', 'N39.0'), ('iu', 'N39.0'), ('cystite', 'N30.0'), ('colique nephretique', 'N20.0'),
  ('drepanocytose', 'D57.1'), ('crise drepanocytaire', 'D57.0'), ('crise vaso-occlusive', 'D57.0'), ('anemie', 'D64.9'), ('anemie ferriprive', 'D50.9'),
  ('malnutrition', 'E46'), ('malnutrition aigue severe', 'E43'), ('mas', 'E43'), ('malnutrition aigue moderee', 'E44.0'), ('mam', 'E44.0'), ('deshydratation', 'E86'),
  ('tuberculose', 'A16.2'), ('tb pulmonaire', 'A16.2'), ('tpm+', 'A15.0'), ('vih', 'B24'), ('sida', 'B20'), ('hepatite b', 'B18.1'),
  ('typhoide', 'A01.0'), ('fievre typhoide', 'A01.0'), ('cholera', 'A00'), ('dysenterie', 'A06.0'), ('rougeole', 'B05'), ('varicelle', 'B01'), ('zona', 'B02'),
  ('meningite', 'G03.9'), ('dengue', 'A90'), ('gale', 'B86'), ('teigne', 'B35.0'), ('bilharziose', 'B65.0'), ('vers intestinaux', 'B82.9'),
  ('avc', 'I64'), ('accident vasculaire cerebral', 'I64'), ('insuffisance cardiaque', 'I50.9'), ('ic', 'I50.9'), ('infarctus', 'I21.9'), ('idm', 'I21.9'),
  ('epilepsie', 'G40.9'), ('migraine', 'G43.9'), ('cephalee', 'G44.2'), ('lombalgie', 'M54.5'), ('lombosciatique', 'M54.4'), ('arthrose', 'M19.9'), ('goutte', 'M10.9'),
  ('gastrite', 'K29.7'), ('ulcere', 'K27.9'), ('rgo', 'K21.9'), ('reflux', 'K21.9'), ('appendicite', 'K35.8'), ('hernie inguinale', 'K40.9'), ('constipation', 'K59.0'),
  ('hemorroides', 'I84'), ('cirrhose', 'K74.6'), ('abces', 'L02.9'), ('furoncle', 'L02.9'), ('eczema', 'L20.9'), ('urticaire', 'L50.9'), ('impetigo', 'L01.0'),
  ('carie', 'K02.9'), ('abces dentaire', 'K04.7'), ('depression', 'F32.9'), ('anxiete', 'F41.9'), ('schizophrenie', 'F20.9'),
  ('preeclampsie', 'O14.9'), ('pre-eclampsie', 'O14.9'), ('eclampsie', 'O15.0'), ('menace d''avortement', 'O20.0'), ('fausse couche', 'O03.9'), ('geu', 'O00.9'),
  ('grossesse extra-uterine', 'O00.9'), ('hemorragie du post-partum', 'O72.1'), ('hpp', 'O72.1'), ('accouchement', 'O80'), ('cesarienne', 'O82'),
  ('rpm', 'O42.9'), ('rupture prematuree des membranes', 'O42.9'), ('prematurite', 'P07.3'), ('ictere neonatal', 'P59.9'), ('sepsis neonatal', 'P36.9'),
  ('infection neonatale', 'P36.9'), ('detresse respiratoire', 'P22.0'), ('asphyxie', 'P21.9'), ('septicemie', 'A41.9'), ('sepsis', 'A41.9'),
  ('insuffisance renale', 'N18.9'), ('irc', 'N18.9'), ('ira renale', 'N17.9'), ('adenome de la prostate', 'N40'), ('hbp', 'N40'), ('fibrome', 'D25')
on conflict (term) do update set code = excluded.code;
-- seuls les codes réellement présents dans le référentiel sont conservés
delete from icd_synonyms s where not exists (select 1 from icd10 i where i.code = s.code);

create table if not exists ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  kind text not null check (kind in ('codage', 'resume')),
  engine text not null default 'regles-locales-v1',
  patient_id uuid references patients(id) on delete cascade,
  visit_id uuid references opd_visits(id) on delete set null,
  admission_id uuid references admissions(id) on delete set null,
  suggestion text not null check (length(suggestion) between 1 and 300),   -- code + libellé, ou avis sur la synthèse
  evidence text,                                                           -- termes repérés (pas le texte du dossier)
  score numeric check (score is null or score between 0 and 1),
  decision text not null check (decision in ('acceptee', 'refusee', 'utile', 'inexacte')),
  comment text,
  decided_by uuid references profiles(id) on delete set null default auth.uid(),
  decided_at timestamptz not null default now()
);
create index if not exists ai_suggestions_clinic on ai_suggestions(clinic_id, decided_at desc);
alter table ai_suggestions enable row level security;
drop policy if exists ai_suggestions_select on ai_suggestions;
create policy ai_suggestions_select on ai_suggestions for select using (clinic_id = current_clinic_id() and (decided_by = auth.uid() or has_role('admin', 'direction', 'qualite')));
revoke all on ai_suggestions from anon;
grant select on ai_suggestions to authenticated;
grant all on ai_suggestions to service_role;
drop trigger if exists ai_suggestions_audit on ai_suggestions;
create trigger ai_suggestions_audit after insert or update or delete on ai_suggestions for each row execute function trg_audit();

create or replace function log_suggestion(p_kind text, p_patient uuid, p_visit uuid, p_admission uuid, p_suggestion text, p_evidence text, p_score numeric, p_decision text, p_comment text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé aux soignants'; end if;
  if p_patient is not null and not exists (select 1 from patients where id = p_patient and clinic_id = current_clinic_id()) then raise exception 'Patient introuvable'; end if;
  if p_decision = 'inexacte' and coalesce(trim(p_comment), '') = '' then raise exception 'Précisez ce qui est inexact'; end if;
  insert into ai_suggestions(clinic_id, kind, patient_id, visit_id, admission_id, suggestion, evidence, score, decision, comment)
  values (current_clinic_id(), p_kind, p_patient, p_visit, p_admission, left(p_suggestion, 300), left(p_evidence, 300), p_score, p_decision, nullif(trim(p_comment), ''))
  returning id into v;
  return v;
end $$;

-- statistiques pour la qualité : taux d'acceptation par code et par moteur
create or replace function suggestion_stats(p_from date, p_to date) returns table(kind text, engine text, suggestion text, total bigint, acceptees bigint, refusees bigint)
language sql stable security definer set search_path = public as $$
  select kind, engine, suggestion, count(*), count(*) filter (where decision in ('acceptee', 'utile')), count(*) filter (where decision in ('refusee', 'inexacte'))
    from ai_suggestions where clinic_id = current_clinic_id() and decided_at::date between p_from and p_to and has_role('admin', 'direction', 'qualite')
   group by kind, engine, suggestion order by count(*) desc limit 100
$$;

revoke all on function log_suggestion(text, uuid, uuid, uuid, text, text, numeric, text, text), suggestion_stats(date, date) from public, anon;
grant execute on function log_suggestion(text, uuid, uuid, uuid, text, text, numeric, text, text), suggestion_stats(date, date) to authenticated, service_role;
