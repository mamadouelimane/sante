-- Démonstration : chaque matin, l'établissement de démonstration reçoit une journée d'activité fraîche
-- (urgences, consultations, rendez-vous, bloc, laboratoire), la veille est close et les anciennes alertes
-- sont soldées. Sans cela, les écrans « du jour » d'une démo créée il y a plusieurs semaines restent vides.
-- Données entièrement fictives ; ne touche jamais un établissement réel.

create table if not exists demo_day_runs (
  clinic_id uuid not null references clinics(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, day)
);
alter table demo_day_runs enable row level security;
grant select, insert, delete on demo_day_runs to service_role;

create or replace function prepare_demo_day(p_clinic uuid default null, p_force boolean default false)
returns integer language plpgsql security definer set search_path = public as $$
declare c uuid; n integer := 0; d0 timestamptz := date_trunc('day', now()); docs uuid[]; deps uuid[]; pats uuid[]; boxes uuid[]; ths uuid[]; tests record; i integer; v_order uuid; v_by uuid;
begin
  -- appelée par la tâche du matin (sans utilisateur) ou par l'administrateur de la démonstration
  if auth.uid() is not null and not (has_role('admin') and exists (select 1 from clinics where id = current_clinic_id() and is_demo)) then
    raise exception 'Réservé à l''administrateur de l''établissement de démonstration';
  end if;
  for c in select id from clinics where is_demo and (p_clinic is null or id = p_clinic) and (auth.uid() is null or id = current_clinic_id()) loop
    if p_force then delete from demo_day_runs where clinic_id = c and day = current_date; end if;
    if exists (select 1 from demo_day_runs where clinic_id = c and day = current_date) then continue; end if;
    insert into demo_day_runs(clinic_id, day) values (c, current_date);

    -- 1. la veille se termine : passages, consultations, rendez-vous et interventions restés ouverts
    update er_visits set status = 'sorti', left_at = coalesce(left_at, arrived_at + interval '5 hours'), orientation = coalesce(orientation, 'domicile')
      where clinic_id = c and status <> 'sorti' and arrived_at < d0;
    update opd_visits set status = case when status = 'attente' then 'annulee' else 'terminee' end, ended_at = coalesce(ended_at, created_at + interval '30 minutes')
      where clinic_id = c and status in ('attente', 'en_cours') and visit_date < current_date;
    update appointments set status = 'vu' where clinic_id = c and status in ('prevu', 'arrive') and start_at < d0;
    update surgeries set status = 'annulee', cancel_reason = coalesce(cancel_reason, 'Clôture de la journée de démonstration'), cancelled_at = now()
      where clinic_id = c and status = 'programmee' and scheduled_at < d0;
    -- 2. les alertes de plus de deux heures sont soldées (une démonstration ne garde que celles du moment)
    update notifications set acknowledged_at = now(), read_at = coalesce(read_at, now())
      where clinic_id = c and acknowledged_at is null and created_at < now() - interval '2 hours';
    -- et les doublons récents aussi : une seule alerte par sujet et par patient reste affichée
    update notifications n2 set acknowledged_at = now(), read_at = coalesce(n2.read_at, now())
      from (select id, row_number() over (partition by user_id, title, patient_id order by created_at desc) rn
              from notifications where clinic_id = c and acknowledged_at is null) d
      where n2.id = d.id and d.rn > 1;

    -- 3. la journée du jour
    select array_agg(id order by email) into docs from profiles where clinic_id = c and role = 'medecin' and active and email like 'demo.medecin%';
    if coalesce(array_length(docs, 1), 0) = 0 then select array_agg(id) into docs from (select id from profiles where clinic_id = c and role = 'medecin' and active limit 3) x; end if;
    select array_agg(id order by sort, name) into deps from (select id, sort, name from departments where clinic_id = c and active and kind <> 'administration' order by sort, name limit 6) x;
    select array_agg(id) into pats from (select p.id from patients p where p.clinic_id = c and p.deceased_at is null and not p.confidential
      and not exists (select 1 from admissions a where a.patient_id = p.id and a.status = 'en_cours') order by md5(p.id::text || current_date::text) limit 60) x;
    select array_agg(b.id order by b.sort, b.name) into boxes from er_boxes b where b.clinic_id = c and b.active
      and not exists (select 1 from er_visits v where v.box_id = b.id and v.status <> 'sorti');
    select array_agg(id order by name) into ths from theatres where clinic_id = c and active;
    select id into v_by from profiles where clinic_id = c and role = 'admin' limit 1;
    if coalesce(array_length(pats, 1), 0) < 40 or coalesce(array_length(docs, 1), 0) = 0 then continue; end if;

    -- urgences : six patients, du plus grave au moins grave, trois déjà en box
    insert into er_visits(clinic_id, patient_id, arrived_at, triage, complaint, status, box_id, seen_at, doctor_id, vitals)
    select c, pats[g], now() - ((10 + g * 23) || ' minutes')::interval, (array[2, 3, 3, 4, 2, 5])[g],
      (array['Douleur thoracique depuis une heure', 'Fièvre et vomissements chez l''enfant', 'Traumatisme de la cheville', 'Céphalées persistantes', 'Dyspnée, toux fébrile', 'Plaie superficielle de la main'])[g],
      case when g <= 3 then 'en_soins' else 'attente' end,
      case when g <= 3 and coalesce(array_length(boxes, 1), 0) >= g then boxes[g] end,
      case when g <= 3 then now() - ((g * 15) || ' minutes')::interval end,
      case when g <= 3 then docs[1 + (g % array_length(docs, 1))] end,
      jsonb_build_object('ta', (array['15/9', '11/7', '13/8', '14/9', '12/7', '12/8'])[g], 'fc', (array[104, 118, 82, 76, 108, 72])[g], 'temp', (array[37.1, 39.2, 36.8, 37.0, 38.6, 36.9])[g], 'spo2', (array[95, 97, 99, 98, 92, 99])[g])
    from generate_series(1, 6) g;
    n := n + 6;

    -- consultations : douze passages, du matin terminé à la salle d'attente
    insert into opd_visits(clinic_id, patient_id, doctor_id, department_id, visit_date, queue_number, status, reason, started_at, ended_at, created_at)
    select c, pats[6 + g], docs[1 + (g % array_length(docs, 1))], deps[1 + (g % greatest(array_length(deps, 1), 1))], current_date, g,
      case when g <= 4 then 'terminee' when g <= 6 then 'en_cours' else 'attente' end,
      (array['Suivi hypertension', 'Douleurs abdominales', 'Contrôle diabète', 'Consultation prénatale', 'Toux persistante', 'Bilan de santé', 'Lombalgies', 'Suivi asthme', 'Fièvre', 'Renouvellement de traitement', 'Vertiges', 'Douleurs articulaires'])[g],
      case when g <= 6 then d0 + ((8 * 60 + g * 25) || ' minutes')::interval end,
      case when g <= 4 then d0 + ((8 * 60 + g * 25 + 20) || ' minutes')::interval end,
      d0 + ((7 * 60 + 30 + g * 10) || ' minutes')::interval
    from generate_series(1, 12) g;
    n := n + 12;

    -- rendez-vous : une demi-journée par médecin, un créneau de 20 minutes toutes les 30 minutes
    insert into appointments(clinic_id, patient_id, doctor_id, start_at, end_at, status, reason)
    select c, pats[18 + k], docs[1 + ((k - 1) % array_length(docs, 1))],
      d0 + ((9 * 60 + ((k - 1) / array_length(docs, 1)) * 30) || ' minutes')::interval,
      d0 + ((9 * 60 + ((k - 1) / array_length(docs, 1)) * 30 + 20) || ' minutes')::interval,
      case when d0 + ((9 * 60 + ((k - 1) / array_length(docs, 1)) * 30) || ' minutes')::interval < now() then 'vu' else 'prevu' end, 'Consultation de suivi'
    from generate_series(1, 15) k
    where not exists (select 1 from appointments a where a.doctor_id = docs[1 + ((k - 1) % array_length(docs, 1))] and a.status <> 'annule'
      and tstzrange(a.start_at, a.end_at) && tstzrange(d0 + ((9 * 60 + ((k - 1) / array_length(docs, 1)) * 30) || ' minutes')::interval, d0 + ((9 * 60 + ((k - 1) / array_length(docs, 1)) * 30 + 20) || ' minutes')::interval));
    n := n + 15;

    -- bloc : une intervention terminée, une en cours, deux programmées
    if coalesce(array_length(ths, 1), 0) > 0 then
      begin
      insert into surgeries(clinic_id, patient_id, theatre_id, surgeon_id, procedure, urgency, scheduled_at, duration_min, status, arrived_at, in_room_at, incision_at, closure_at, out_room_at, started_at, ended_at, created_by, checklist, report)
      values
        (c, pats[34], ths[1], docs[1], 'Cure de hernie inguinale', 'programmee', d0 + interval '8 hours', 60, 'terminee', d0 + interval '7 hours 40 minutes', d0 + interval '8 hours', d0 + interval '8 hours 20 minutes', d0 + interval '9 hours', d0 + interval '9 hours 10 minutes', d0 + interval '8 hours', d0 + interval '9 hours 10 minutes', v_by, '{"sign_in":{"done":true},"time_out":{"done":true},"sign_out":{"done":true}}', 'Intervention sans incident (démonstration).'),
        (c, pats[35], ths[1 + (1 % array_length(ths, 1))], docs[1 + (1 % array_length(docs, 1))], 'Césarienne programmée', 'programmee', least(now() - interval '30 minutes', d0 + interval '22 hours'), 60, 'en_cours', least(now() - interval '45 minutes', d0 + interval '22 hours'), least(now() - interval '30 minutes', d0 + interval '22 hours'), least(now() - interval '15 minutes', d0 + interval '22 hours'), null, null, least(now() - interval '30 minutes', d0 + interval '22 hours'), null, v_by, '{"sign_in":{"done":true},"time_out":{"done":true}}', null),
        (c, pats[36], ths[1], docs[1], 'Cholécystectomie', 'programmee', greatest(now() + interval '1 hour', d0 + interval '10 hours'), 90, 'programmee', null, null, null, null, null, null, null, v_by, '{}', null),
        (c, pats[37], ths[1 + (2 % array_length(ths, 1))], docs[1 + (2 % array_length(docs, 1))], 'Appendicectomie', 'urgente', greatest(now() + interval '2 hours 30 minutes', d0 + interval '12 hours'), 60, 'programmee', null, null, null, null, null, null, null, v_by, '{}', null);
      n := n + 4;
      exception when others then null; -- salle déjà occupée (démonstration relancée dans la journée) : on garde le programme existant
      end;
    end if;

    -- laboratoire : cinq demandes du matin, à prélever ou en cours
    for i in 1..5 loop
      insert into lab_orders(clinic_id, patient_id, doctor_id, status, urgency, created_at)
        values (c, pats[38 + i], docs[1 + (i % array_length(docs, 1))], case when i <= 2 then 'demandee' else 'prelevee' end, case when i = 1 then 'urgent' else 'routine' end, now() - ((i * 20) || ' minutes')::interval)
        returning id into v_order;
      for tests in select id, name, price from lab_tests where clinic_id = c and active and name !~ '[0-9]{3}' order by md5(id::text || i::text) limit 2 loop
        insert into lab_order_items(order_id, clinic_id, test_id, test_name, price) values (v_order, c, tests.id, tests.name, tests.price);
      end loop;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function prepare_demo_day(uuid, boolean) from public, anon;
grant execute on function prepare_demo_day(uuid, boolean) to authenticated, service_role;
-- première journée tout de suite ; un incident ici ne doit jamais bloquer le déploiement
do $$ begin perform prepare_demo_day(null, false); exception when others then raise notice 'Journée de démonstration non préparée : %', sqlerrm; end $$;
