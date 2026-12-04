-- Lot CPT4 : modèles de saisie et écritures d'abonnement (loyer, contrats de maintenance, salaires…). Un modèle
-- répétitif produit, à chaque échéance, une écriture au brouillard que le comptable vérifie puis valide. Rejouable.
create table if not exists entry_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  name text not null check (length(trim(name)) >= 3),
  journal text not null,
  label text not null,
  frequency text not null default 'aucune' check (frequency in ('aucune','mensuelle','trimestrielle','semestrielle','annuelle')),
  next_date date,
  end_date date,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (frequency = 'aucune' or next_date is not null)
);
create table if not exists entry_template_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  template_id uuid not null references entry_templates(id) on delete cascade,
  position integer not null default 0,
  account text not null,
  third_party_id uuid references third_parties(id) on delete set null,
  department_id uuid references departments(id) on delete set null,
  label text,
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  check ((debit > 0) <> (credit > 0)),
  foreign key (clinic_id, account) references accounts(clinic_id, number)
);
create index if not exists entry_template_lines_t on entry_template_lines (template_id);
create table if not exists entry_template_runs (
  template_id uuid not null references entry_templates(id) on delete cascade,
  due_date date not null,
  entry_id uuid references journal_entries(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (template_id, due_date)
);
do $$ declare t text; begin
  foreach t in array array['entry_templates','entry_template_lines'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_rw', t);
    execute format('create policy %I on %I for all using (clinic_id = (select current_clinic_id()) and has_role(''admin'',''comptable'')) with check (clinic_id = (select current_clinic_id()) and has_role(''admin'',''comptable''))', t || '_rw', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end $$;
alter table entry_template_runs enable row level security;
drop policy if exists entry_template_runs_r on entry_template_runs;
create policy entry_template_runs_r on entry_template_runs for select using (exists (select 1 from entry_templates t where t.id = template_id and t.clinic_id = (select current_clinic_id())));
grant select on entry_template_runs to authenticated;
grant all on entry_template_runs to service_role;

-- Écriture au brouillard à partir d'un modèle, à la date donnée.
create or replace function apply_entry_template(p_template uuid, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare t entry_templates; e uuid; per text := to_char(p_date, 'MM/YYYY');
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  select * into t from entry_templates where id = p_template and clinic_id = (select current_clinic_id());
  if t.id is null then raise exception 'Modèle introuvable'; end if;
  insert into journal_entries (clinic_id, journal, entry_date, label, created_by)
  values (t.clinic_id, t.journal, p_date, left(replace(t.label, '{periode}', per), 300), auth.uid()) returning id into e;
  insert into entry_lines (clinic_id, entry_id, account, label, debit, credit, department_id, third_party_id, partner)
  select t.clinic_id, e, l.account, coalesce(replace(l.label, '{periode}', per), replace(t.label, '{periode}', per)), l.debit, l.credit, l.department_id, l.third_party_id, tp.name
  from entry_template_lines l left join third_parties tp on tp.id = l.third_party_id where l.template_id = t.id order by l.position;
  return e;
end $$;
grant execute on function apply_entry_template(uuid, date) to authenticated;

-- Génère les écritures d'abonnement échues jusqu'à la date donnée (rattrapage des échéances manquées, une seule fois chacune).
create or replace function generate_recurring_entries(p_until date) returns integer
language plpgsql security definer set search_path = public as $$
declare t entry_templates; d date; n integer := 0; e uuid; step interval;
begin
  if not has_role('admin','comptable') then raise exception 'Réservé à la comptabilité'; end if;
  for t in select * from entry_templates where clinic_id = (select current_clinic_id()) and active and frequency <> 'aucune' and next_date <= p_until for update loop
    step := case t.frequency when 'mensuelle' then interval '1 month' when 'trimestrielle' then interval '3 months' when 'semestrielle' then interval '6 months' else interval '1 year' end;
    d := t.next_date;
    while d <= p_until and (t.end_date is null or d <= t.end_date) loop
      if not exists (select 1 from entry_template_runs where template_id = t.id and due_date = d) and not period_closed(t.clinic_id, d) then
        e := apply_entry_template(t.id, d);
        insert into entry_template_runs (template_id, due_date, entry_id) values (t.id, d, e);
        n := n + 1;
      end if;
      d := (d + step)::date;
    end loop;
    update entry_templates set next_date = d, active = (t.end_date is null or d <= t.end_date) where id = t.id;
  end loop;
  return n;
end $$;
grant execute on function generate_recurring_entries(date) to authenticated;
