-- Lot 124 : rappels de soins par SMS ou WhatsApp, en plus des rappels de rendez-vous.
--   - Vaccins de l'enfant (calendrier PEV, préparés par le serveur), consultations prénatales (date de la prochaine CPN),
--     examens spécialisés de suivi (règles du lot 122), résultats d'analyses disponibles (sans nommer l'examen ; jamais
--     pour un dossier confidentiel).
--   - Chaque type est activé séparément par l'établissement, avec son propre modèle de message.
--   - Plage horaire d'envoi (par défaut 8 h – 20 h, heure de Dakar) : hors plage, les messages attendent.
--   - Un même rappel n'est jamais envoyé deux fois (clé de déduplication), le refus du patient est respecté et un enfant
--     est joint par son responsable légal (contact_phone du lot 78).

alter table messaging_settings add column if not exists care_kinds text[] not null default '{}';
alter table messaging_settings add column if not exists template_vaccin text not null default 'Bonjour, {prenom} doit recevoir ses vaccins ({vaccins}) le {date} à {etablissement}. Pensez au carnet de vaccination. Infos : {telephone}.';
alter table messaging_settings add column if not exists template_cpn text not null default 'Bonjour {prenom}, votre consultation prénatale est prévue le {date} à {etablissement}. Pensez à votre carnet de santé. Infos : {telephone}.';
alter table messaging_settings add column if not exists template_suivi text not null default 'Bonjour {prenom}, votre examen de suivi ({examen}) est à faire vers le {date} à {etablissement}. Prenez rendez-vous au {telephone}.';
alter table messaging_settings add column if not exists template_resultat text not null default 'Bonjour {prenom}, vos résultats d''analyses sont disponibles à {etablissement}. Infos : {telephone}.';
alter table messaging_settings add column if not exists send_from smallint not null default 8;
alter table messaging_settings add column if not exists send_until smallint not null default 20;
alter table messaging_settings drop constraint if exists messaging_settings_care_check;
alter table messaging_settings add constraint messaging_settings_care_check check (
  care_kinds <@ array['vaccin', 'cpn', 'suivi', 'resultat']
  and send_from between 0 and 23 and send_until between 1 and 24 and send_from < send_until
  and length(template_vaccin) between 20 and 480 and length(template_cpn) between 20 and 480
  and length(template_suivi) between 20 and 480 and length(template_resultat) between 20 and 480);

alter table outbound_messages add column if not exists dedupe_key text;
drop index if exists outbound_messages_dedupe;
create unique index outbound_messages_dedupe on outbound_messages(dedupe_key);
alter table outbound_messages drop constraint if exists outbound_messages_kind_check;
alter table outbound_messages add constraint outbound_messages_kind_check check (kind in
  ('rappel_rdv', 'test', 'satisfaction', 'teleconsultation', 'portail', 'relance', 'messagerie', 'rappel_vaccin', 'rappel_cpn', 'rappel_suivi', 'resultat'));

-- Libellé public d'un examen de suivi (le nom du formulaire suffit, sans résultat).
create table if not exists specialty_form_labels (form text primary key, label text not null);
grant select on specialty_form_labels to authenticated, service_role;
insert into specialty_form_labels(form, label) values
  ('diabete_suivi', 'suivi du diabète'), ('cardio_hta', 'contrôle de la tension'), ('cardio_fa', 'suivi cardiologique'),
  ('nephro_mrc', 'suivi rénal'), ('nephro_ira', 'contrôle rénal'), ('hemato_drepanocytose', 'suivi de la drépanocytose'),
  ('hemato_anemie', 'contrôle de l''hémoglobine'), ('infect_vih', 'bilan de suivi'), ('infect_hepatite_b', 'bilan de suivi'),
  ('pneumo_act', 'suivi de l''asthme'), ('pneumo_tb', 'contrôle du traitement'), ('gastro_child_pugh', 'suivi hépatique'),
  ('endo_thyroide', 'bilan thyroïdien'), ('rhumato_das28', 'suivi rhumatologique'), ('rhumato_goutte', 'contrôle de l''acide urique'),
  ('neuro_epilepsie', 'suivi neurologique'), ('oph_examen', 'examen des yeux'), ('uro_ipss', 'suivi urologique'),
  ('gyneco_col', 'dépistage du col de l''utérus'), ('gyneco_sein', 'examen des seins'), ('geriatrie_ega', 'bilan gériatrique'),
  ('pallia_esas', 'réévaluation des symptômes'), ('tx_suivi_rein', 'suivi de greffe'), ('tx_meld', 'bilan hépatique'),
  ('mf_noma', 'contrôle de la cicatrisation'), ('addicto_auditc', 'consultation de suivi'), ('douleur_dn4', 'réévaluation de la douleur'),
  ('sport_preparticipation', 'visite médicale du sport'), ('travail_aptitude', 'visite médicale du travail')
on conflict (form) do update set label = excluded.label;

create or replace function care_fill(t text, p_first text, p_date date, c clinics, extra jsonb default '{}') returns text
language sql immutable as $$
  select left(replace(replace(replace(replace(replace(replace(t,
    '{prenom}', coalesce(p_first, '')),
    '{date}', coalesce(to_char(p_date, 'DD/MM/YYYY'), '')),
    '{etablissement}', c.name),
    '{telephone}', coalesce(c.phone, '')),
    '{examen}', coalesce(extra ->> 'examen', '')),
    '{vaccins}', coalesce(extra ->> 'vaccins', '')), 640)
$$;

-- Prépare les rappels de consultations prénatales, de suivis spécialisés et de résultats disponibles.
-- (Les vaccins sont préparés par le serveur à partir du calendrier PEV, puis insérés avec la même clé de déduplication.)
create or replace function queue_care_reminders(p_clinic uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer;
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then
    raise exception 'Réservé à la tâche planifiée';
  end if;
  if p_clinic is not null and (p_clinic <> current_clinic_id() or not has_role('admin', 'accueil')) then
    raise exception 'Droits insuffisants';
  end if;

  -- consultations prénatales : la veille (fenêtre « heures avant » de l'établissement)
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  select v.clinic_id, g.patient_id, 'rappel_cpn', s.channel, contact_phone(p.id),
         care_fill(s.template_cpn, p.first_name, v.next_visit, c), 'cpn:' || v.id
  from anc_visits v
  join pregnancies g on g.id = v.pregnancy_id and g.status = 'en_cours'
  join messaging_settings s on s.clinic_id = v.clinic_id and s.mode <> 'desactive' and 'cpn' = any(s.care_kinds)
  join patients p on p.id = g.patient_id
  join clinics c on c.id = v.clinic_id
  where (p_clinic is null or v.clinic_id = p_clinic)
    and v.next_visit is not null and v.next_visit > current_date and v.next_visit <= current_date + ceil(s.hours_before / 24.0)::int
    and not exists (select 1 from anc_visits w where w.pregnancy_id = v.pregnancy_id and w.visit_date > v.visit_date)
    and not p.reminders_opt_out and p.deceased_at is null and contact_phone(p.id) is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- examens spécialisés de suivi : échéance dans les 3 jours ou dépassée depuis moins de 15 jours
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  select l.clinic_id, l.patient_id, 'rappel_suivi', s.channel, contact_phone(p.id),
         care_fill(s.template_suivi, p.first_name, greatest(d.due, current_date), c, jsonb_build_object('examen', coalesce(fl.label, 'suivi'))),
         'suivi:' || l.id
  from (select distinct on (e.patient_id, e.form) e.* from specialty_exams e
        where p_clinic is null or e.clinic_id = p_clinic order by e.patient_id, e.form, e.created_at desc) l
  join specialty_followup_rules r on r.form = l.form
  left join specialty_form_labels fl on fl.form = l.form
  join messaging_settings s on s.clinic_id = l.clinic_id and s.mode <> 'desactive' and 'suivi' = any(s.care_kinds)
  join patients p on p.id = l.patient_id
  join clinics c on c.id = l.clinic_id
  cross join lateral (select (l.created_at::date + greatest(7, round(r.days * case l.level when 'urgent' then 0.25 when 'attention' then 0.5 else 1 end))::int) as due) d
  where d.due between current_date - 15 and current_date + 3
    and not p.reminders_opt_out and p.deceased_at is null and contact_phone(p.id) is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;

  -- résultats d'analyses validés depuis 24 h (jamais pour un dossier confidentiel ; examen non nommé)
  insert into outbound_messages(clinic_id, patient_id, kind, channel, to_phone, body, dedupe_key)
  select o.clinic_id, o.patient_id, 'resultat', s.channel, contact_phone(p.id),
         care_fill(s.template_resultat, p.first_name, current_date, c), 'resultat:' || o.id
  from lab_orders o
  join messaging_settings s on s.clinic_id = o.clinic_id and s.mode <> 'desactive' and 'resultat' = any(s.care_kinds)
  join patients p on p.id = o.patient_id
  join clinics c on c.id = o.clinic_id
  where (p_clinic is null or o.clinic_id = p_clinic)
    and o.status = 'validee' and o.updated_at >= now() - interval '24 hours'
    and not coalesce(p.confidential, false)
    and not p.reminders_opt_out and p.deceased_at is null and contact_phone(p.id) is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;
revoke all on function queue_care_reminders(uuid) from public, anon;
grant execute on function queue_care_reminders(uuid) to authenticated, service_role;

-- Enfants de moins de 2 ans à rappeler pour leurs vaccins (le calendrier est appliqué par le serveur).
create or replace function vaccine_reminder_candidates(p_clinic uuid default null)
returns table(clinic_id uuid, patient_id uuid, first_name text, birth_date date, phone text, channel text, template text,
              clinic_name text, clinic_phone text, given text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if p_clinic is null and auth.role() is not null and auth.role() <> 'service_role' then
    raise exception 'Réservé à la tâche planifiée';
  end if;
  if p_clinic is not null and coalesce(auth.role(), '') <> 'service_role' and (p_clinic is distinct from current_clinic_id() or not has_role('admin', 'accueil')) then
    raise exception 'Droits insuffisants';
  end if;
  return query
    select p.clinic_id, p.id, p.first_name, p.birth_date, contact_phone(p.id), s.channel, s.template_vaccin, c.name, c.phone,
           coalesce((select array_agg(v.vaccine || ':' || v.dose) from vaccinations v where v.patient_id = p.id), '{}')
    from patients p
    join messaging_settings s on s.clinic_id = p.clinic_id and s.mode <> 'desactive' and 'vaccin' = any(s.care_kinds)
    join clinics c on c.id = p.clinic_id
    where (p_clinic is null or p.clinic_id = p_clinic)
      and p.birth_date > current_date - 730 and p.deceased_at is null and not p.reminders_opt_out
      and contact_phone(p.id) is not null;
end $$;
revoke all on function vaccine_reminder_candidates(uuid) from public, anon;
grant execute on function vaccine_reminder_candidates(uuid) to authenticated, service_role;
