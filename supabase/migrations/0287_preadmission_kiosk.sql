alter table public.queue_tickets add column preadmission boolean not null default false;

create function public.take_preadmission_ticket()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ticket jsonb;
  clinic uuid := current_clinic_id();
begin
  if clinic is null or not coalesce(has_role('admin','accueil'),false) then
    raise exception 'Accès accueil requis';
  end if;
  ticket := public.take_ticket(null::uuid);
  update public.queue_tickets set preadmission = true
  where id = (ticket->>'id')::uuid and clinic_id = clinic;
  return ticket || jsonb_build_object('service','Accueil des admissions');
end $$;
revoke all on function public.take_preadmission_ticket() from public,anon;
grant execute on function public.take_preadmission_ticket() to authenticated;
