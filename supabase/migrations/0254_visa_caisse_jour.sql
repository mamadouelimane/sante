create table public.cash_day_reviews (
  clinic_id uuid not null references public.clinics(id),
  day date not null,
  movements jsonb not null,
  sessions jsonb not null,
  prepared_by uuid not null references public.profiles(id),
  prepared_at timestamptz not null default now(),
  note text not null check (length(trim(note)) between 3 and 1000),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  primary key (clinic_id,day),
  check (approved_by is null or approved_by <> prepared_by)
);
alter table public.cash_day_reviews enable row level security;
revoke all on public.cash_day_reviews from anon,authenticated;
grant select on public.cash_day_reviews to authenticated;
create policy cash_day_reviews_read on public.cash_day_reviews for select to authenticated using (
  clinic_id = current_clinic_id() and has_role('admin','direction')
);

create function public.review_cash_day(p_day date,p_approve boolean,p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare
  c uuid := current_clinic_id();
  begins timestamptz := p_day::timestamp at time zone 'UTC';
  ends timestamptz := (p_day + 1)::timestamp at time zone 'UTC';
  snapshot jsonb;
  evidence jsonb;
  prior cash_day_reviews%rowtype;
begin
  if c is null or not has_role('admin','direction') then raise exception 'Accès supervision requis'; end if;
  if p_day is null or ends > now() then raise exception 'La journée UTC doit être terminée'; end if;
  perform pg_advisory_xact_lock(hashtextextended(c::text || ':caisse:' || p_day::text,0));
  select * into prior from cash_day_reviews where clinic_id = c and day = p_day;
  if prior.approved_at is not null then raise exception 'Journée déjà visée'; end if;
  if exists (select 1 from cash_sessions s where s.clinic_id = c and s.opened_at < ends and s.closed_at is null)
  then raise exception 'Des sessions ouvertes avant la fin de la journée doivent être clôturées'; end if;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.category,m.method),'[]') into snapshot
  from consolidated_cash_day(p_day) m;
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'attendu',s.expected_cash,'compte',s.counted_cash,'ecart',s.difference)
    order by s.id),'[]') into evidence
  from cash_sessions s where s.clinic_id = c and s.opened_at < ends and s.closed_at >= begins;

  if p_approve then
    if prior.prepared_at is null then raise exception 'Préparez la journée avant le visa'; end if;
    if prior.prepared_by = auth.uid() then raise exception 'Le visa doit être donné par un autre agent'; end if;
    if prior.movements is distinct from snapshot or prior.sessions is distinct from evidence then
      raise exception 'Les données ont changé depuis la préparation. Préparez à nouveau la journée';
    end if;
    update cash_day_reviews set approved_at = now(), approved_by = auth.uid() where clinic_id = c and day = p_day;
  else
    insert into cash_day_reviews(clinic_id,day,movements,sessions,prepared_by,note)
    values(c,p_day,snapshot,evidence,auth.uid(),trim(p_note))
    on conflict (clinic_id,day) do update set movements = excluded.movements,sessions = excluded.sessions,
      prepared_by = excluded.prepared_by,prepared_at = now(),note = excluded.note;
  end if;
end $$;
revoke all on function public.review_cash_day(date,boolean,text) from public,anon;
grant execute on function public.review_cash_day(date,boolean,text) to authenticated;
