-- Lot 165 : banque de sang — fichier des donneurs, dons (prélevé ou ajourné, poche entrée en stock), aptitude selon les
-- règles de l'établissement (intervalle entre deux dons, âges : non renseignés par défaut) et collectes avec appel des donneurs aptes.
-- Rejouable.
create table if not exists blood_donation_settings (
  clinic_id uuid primary key references clinics(id) on delete cascade default current_clinic_id(),
  min_days_men integer check (min_days_men between 1 and 730),
  min_days_women integer check (min_days_women between 1 and 730),
  min_age integer check (min_age between 14 and 80),
  max_age integer check (max_age between 18 and 90),
  updated_at timestamptz not null default now()
);
create table if not exists blood_campaigns (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(name) between 2 and 120),
  place text,
  held_on date not null,
  target integer check (target between 1 and 5000),
  created_at timestamptz not null default now()
);
create table if not exists blood_donors (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  first_name text not null, last_name text not null,
  sex text not null check (sex in ('F', 'M')),
  birth_date date,
  phone text,
  abo text check (abo in ('A', 'B', 'AB', 'O')), rh text check (rh in ('+', '-')),
  deferred_until date, deferral_reason text,
  created_at timestamptz not null default now()
);
create table if not exists blood_donations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  donor_id uuid not null references blood_donors(id) on delete cascade,
  campaign_id uuid references blood_campaigns(id) on delete set null,
  donated_on date not null default current_date,
  outcome text not null check (outcome in ('prelevee', 'ajournee')),
  unit_id uuid references blood_units(id) on delete set null,
  deferral_reason text,
  recorded_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists blood_donations_donor on blood_donations (donor_id, donated_on desc);
create index if not exists blood_donors_clinic on blood_donors (clinic_id, last_name);
do $$ declare t text; begin
  foreach t in array array['blood_donation_settings', 'blood_campaigns', 'blood_donors', 'blood_donations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_write', t);
    execute format('create policy %I on %I for select using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo'',''medecin'',''direction''))', t || '_select', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''labo''))', t || '_write', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;

-- Date à partir de laquelle le donneur peut donner (null = apte maintenant ; aucune règle d'intervalle si non paramétrée)
create or replace function blood_donor_next_date(p_donor uuid) returns date language sql stable security definer set search_path = public as $$
  select nullif(greatest(
    coalesce(d.deferred_until + 1, '-infinity'::date),
    coalesce((select max(donated_on) from blood_donations x where x.donor_id = d.id and x.outcome = 'prelevee')
      + case d.sex when 'M' then s.min_days_men else s.min_days_women end, '-infinity'::date),
    coalesce((d.birth_date + make_interval(years => s.min_age))::date, '-infinity'::date)), '-infinity'::date)
  from blood_donors d left join blood_donation_settings s on s.clinic_id = d.clinic_id where d.id = p_donor;
$$;
revoke all on function blood_donor_next_date(uuid) from public, anon;
grant execute on function blood_donor_next_date(uuid) to authenticated;

-- Enregistrer un don : contrôle d'aptitude, poche de sang total mise en stock si prélevée, ajournement daté sinon
create or replace function record_blood_donation(p_donor uuid, p_outcome text, p_unit_number text, p_expiry date, p_campaign uuid, p_reason text, p_deferred_until date)
returns uuid language plpgsql security definer set search_path = public as $$
declare d blood_donors; s blood_donation_settings; nx date; u uuid; v uuid;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  select * into d from blood_donors where id = p_donor and clinic_id = (select current_clinic_id());
  if d.id is null then raise exception 'Donneur introuvable'; end if;
  select * into s from blood_donation_settings where clinic_id = d.clinic_id;
  if p_outcome = 'prelevee' then
    nx := blood_donor_next_date(d.id);
    if nx is not null and nx > current_date then raise exception 'Donneur non apte avant le %', to_char(nx, 'DD/MM/YYYY'); end if;
    if s.max_age is not null and d.birth_date is not null and d.birth_date + make_interval(years => s.max_age + 1) <= current_date then
      raise exception 'Donneur au-delà de l''âge maximal fixé par l''établissement'; end if;
    if d.abo is null or d.rh is null then raise exception 'Groupe sanguin du donneur à renseigner avant le don'; end if;
    if coalesce(trim(p_unit_number), '') = '' or p_expiry is null then raise exception 'Numéro de poche et date de péremption obligatoires'; end if;
    u := receive_blood_unit(p_unit_number, 'ST', d.abo, d.rh, null, current_date, p_expiry, 'collecte_locale');
  elsif p_outcome = 'ajournee' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Motif de l''ajournement obligatoire'; end if;
    update blood_donors set deferred_until = p_deferred_until, deferral_reason = trim(p_reason) where id = d.id;
  else raise exception 'Résultat inconnu'; end if;
  insert into blood_donations (clinic_id, donor_id, campaign_id, outcome, unit_id, deferral_reason)
  values (d.clinic_id, d.id, p_campaign, p_outcome, u, nullif(trim(p_reason), '')) returning id into v;
  return v;
end $$;
revoke all on function record_blood_donation(uuid, text, text, date, uuid, text, date) from public, anon;
grant execute on function record_blood_donation(uuid, text, text, date, uuid, text, date) to authenticated;

-- Appel des donneurs aptes (et du groupe demandé s'il est précisé) pour une collecte : un SMS par donneur et par collecte
create or replace function blood_campaign_call(p_campaign uuid, p_group text) returns integer
language plpgsql security definer set search_path = public as $$
declare c blood_campaigns; k clinics; d record; n integer := 0; ph text;
begin
  if not has_role('admin', 'labo') then raise exception 'Réservé à la banque de sang (laboratoire)'; end if;
  select * into c from blood_campaigns where id = p_campaign and clinic_id = (select current_clinic_id());
  if c.id is null then raise exception 'Collecte introuvable'; end if;
  if c.held_on < current_date then raise exception 'Collecte passée'; end if;
  select * into k from clinics where id = c.clinic_id;
  for d in select * from blood_donors where clinic_id = c.clinic_id and phone is not null
      and (coalesce(p_group, '') = '' or abo || rh = p_group) loop
    if coalesce(blood_donor_next_date(d.id), '-infinity'::date) > c.held_on then continue; end if;
    ph := normalize_phone_sn(d.phone);
    if ph is null then continue; end if;
    insert into outbound_messages (clinic_id, kind, channel, to_phone, body, created_by, dedupe_key)
    values (c.clinic_id, 'relance', 'sms', ph, left('Bonjour ' || d.first_name || ', ' || k.name || ' organise une collecte de sang le ' || to_char(c.held_on, 'DD/MM')
      || coalesce(' (' || c.place || ')', '') || '. Votre don peut sauver des vies : nous comptons sur vous. Merci !', 640), auth.uid(), 'collecte:' || c.id || ':' || d.id)
    on conflict (dedupe_key) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function blood_campaign_call(uuid, text) from public, anon;
grant execute on function blood_campaign_call(uuid, text) to authenticated;
