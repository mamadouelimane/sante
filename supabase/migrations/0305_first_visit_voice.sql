create table public.first_visit_voice_calls (
  call_key text primary key check (call_key ~ '^[0-9a-f]{64}$'),
  request_id uuid not null references public.first_visit_requests(id) on delete cascade
);
alter table public.first_visit_voice_calls enable row level security;
revoke all on public.first_visit_voice_calls from anon, authenticated;

create function public.submit_voice_first_visit(p_call_key text, p_code text, p_service text, p_phone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r uuid;
begin
  if p_call_key is null or p_call_key !~ '^[0-9a-f]{64}$' then raise exception 'Appel invalide'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_call_key, 2));
  select request_id into r from first_visit_voice_calls where call_key = p_call_key;
  if found then return r; end if;
  r := submit_first_visit(p_code, p_service, p_phone, 'any');
  insert into first_visit_voice_calls (call_key, request_id) values (p_call_key, r);
  return r;
end $$;
revoke all on function public.submit_voice_first_visit(text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_voice_first_visit(text,text,text,text) to service_role;
