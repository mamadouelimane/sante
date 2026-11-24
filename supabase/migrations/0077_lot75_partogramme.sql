-- Lot 75 : partogramme (OMS, partogramme modifié : phase active à partir de 4 cm, ligne d'alerte à 1 cm/h,
-- ligne d'action 4 h plus loin). Surveillance fœtale (BCF, liquide, modelage), maternelle (pouls, TA, température,
-- urines) et des contractions ; ocytocine tracée.

create table if not exists labour_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  pregnancy_id uuid not null references pregnancies(id) on delete cascade,
  admission_id uuid references admissions(id) on delete set null,
  started_at timestamptz not null,                    -- début du suivi sur le partogramme
  membranes_ruptured_at timestamptz,
  status text not null default 'en_cours' check (status in ('en_cours', 'accouchee', 'cesarienne', 'transferee', 'interrompu')),
  closed_at timestamptz,
  closing_note text,
  opened_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists labour_records_open on labour_records(pregnancy_id) where status = 'en_cours';

create table if not exists labour_obs (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  record_id uuid not null references labour_records(id) on delete cascade,
  observed_at timestamptz not null default now(),
  fhr int check (fhr between 50 and 240),                               -- bruits du cœur fœtal (bpm)
  liquor text check (liquor in ('I', 'C', 'M', 'B', 'A')),              -- intactes, clair, méconial, sanglant, absent
  moulding int check (moulding between 0 and 3),
  cervix_cm numeric check (cervix_cm between 0 and 10),
  descent_fifths int check (descent_fifths between 0 and 5),
  contractions_10min int check (contractions_10min between 0 and 10),
  contraction_secs int check (contraction_secs between 0 and 120),
  oxytocin_drops int check (oxytocin_drops between 0 and 80),           -- gouttes/min
  maternal_pulse int check (maternal_pulse between 30 and 220),
  bp_sys int check (bp_sys between 50 and 260),
  bp_dia int check (bp_dia between 30 and 180),
  temp numeric check (temp between 33 and 43),
  urine_protein text check (urine_protein in ('neg', 'traces', '+', '++', '+++')),
  urine_acetone text check (urine_acetone in ('neg', 'traces', '+', '++', '+++')),
  drugs text,
  note text,
  observed_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (fhr is not null or cervix_cm is not null or contractions_10min is not null or maternal_pulse is not null or bp_sys is not null or temp is not null or liquor is not null)
);
create index if not exists labour_obs_record on labour_obs(record_id, observed_at);

do $$ declare t text; begin
  foreach t in array array['labour_records', 'labour_obs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('create policy %I on %I for select using (clinic_id = current_clinic_id() and has_role(''admin'', ''medecin'', ''infirmier'', ''direction'', ''qualite''))', t || '_select', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function trg_audit()', t || '_audit', t);
  end loop;
end $$;

create or replace function open_labour(p_pregnancy uuid, p_started timestamptz, p_membranes timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid; g pregnancies; v_adm uuid;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into g from pregnancies where id = p_pregnancy and clinic_id = current_clinic_id();
  if g.id is null then raise exception 'Grossesse introuvable'; end if;
  if g.status <> 'en_cours' then raise exception 'La grossesse n''est plus en cours'; end if;
  if p_started > now() + interval '5 minutes' then raise exception 'L''heure de début ne peut pas être dans le futur'; end if;
  if exists (select 1 from labour_records where pregnancy_id = g.id and status = 'en_cours') then raise exception 'Un partogramme est déjà ouvert pour cette grossesse'; end if;
  select id into v_adm from admissions where patient_id = g.patient_id and status = 'en_cours' order by admitted_at desc limit 1;
  insert into labour_records(clinic_id, pregnancy_id, admission_id, started_at, membranes_ruptured_at) values (g.clinic_id, g.id, v_adm, p_started, p_membranes) returning id into v;
  return v;
end $$;

create or replace function add_labour_obs(p_record uuid, p_at timestamptz, p_fhr int, p_liquor text, p_moulding int, p_cervix numeric, p_descent int,
  p_contr int, p_contr_secs int, p_oxy int, p_pulse int, p_sys int, p_dia int, p_temp numeric, p_prot text, p_acet text, p_drugs text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare r labour_records; v uuid; last_cervix numeric;
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  select * into r from labour_records where id = p_record and clinic_id = current_clinic_id();
  if r.id is null then raise exception 'Partogramme introuvable'; end if;
  if r.status <> 'en_cours' then raise exception 'Partogramme clos'; end if;
  if coalesce(p_at, now()) < r.started_at - interval '1 minute' or coalesce(p_at, now()) > now() + interval '5 minutes' then raise exception 'Heure d''observation hors du suivi'; end if;
  select cervix_cm into last_cervix from labour_obs where record_id = r.id and cervix_cm is not null and observed_at <= coalesce(p_at, now()) order by observed_at desc limit 1;
  if p_cervix is not null and last_cervix is not null and p_cervix < last_cervix - 1 then raise exception 'Dilatation inférieure à la précédente (% cm) : vérifiez la saisie', last_cervix; end if;
  if (p_sys is null) <> (p_dia is null) then raise exception 'Saisissez la tension complète (systolique et diastolique)'; end if;
  insert into labour_obs(clinic_id, record_id, observed_at, fhr, liquor, moulding, cervix_cm, descent_fifths, contractions_10min, contraction_secs, oxytocin_drops,
                         maternal_pulse, bp_sys, bp_dia, temp, urine_protein, urine_acetone, drugs, note)
  values (r.clinic_id, r.id, coalesce(p_at, now()), p_fhr, p_liquor, p_moulding, p_cervix, p_descent, p_contr, p_contr_secs, p_oxy,
          p_pulse, p_sys, p_dia, p_temp, p_prot, p_acet, nullif(trim(p_drugs), ''), nullif(trim(p_note), ''))
  returning id into v;
  return v;
end $$;

create or replace function close_labour(p_record uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'medecin', 'infirmier') then raise exception 'Réservé à l''équipe de salle de naissance'; end if;
  if p_status not in ('accouchee', 'cesarienne', 'transferee', 'interrompu') then raise exception 'Issue inconnue'; end if;
  if p_status in ('transferee', 'interrompu') and coalesce(trim(p_note), '') = '' then raise exception 'Précisez le motif'; end if;
  update labour_records set status = p_status, closed_at = now(), closing_note = nullif(trim(p_note), '')
   where id = p_record and clinic_id = current_clinic_id() and status = 'en_cours';
  if not found then raise exception 'Partogramme introuvable ou déjà clos'; end if;
end $$;

revoke all on function open_labour(uuid, timestamptz, timestamptz),
  add_labour_obs(uuid, timestamptz, int, text, int, numeric, int, int, int, int, int, int, int, numeric, text, text, text, text),
  close_labour(uuid, text, text) from public, anon;
grant execute on function open_labour(uuid, timestamptz, timestamptz),
  add_labour_obs(uuid, timestamptz, int, text, int, numeric, int, int, int, int, int, int, int, numeric, text, text, text, text),
  close_labour(uuid, text, text) to authenticated, service_role;
