-- Lot 50 : formation intégrée. Parcours de prise en main par rôle : une étape est validée
-- automatiquement quand l'agent a fait l'action (journal d'audit), ou cochée par lui-même.
-- L'administrateur, la direction et les RH suivent la progression de l'équipe.

create table if not exists training_progress (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references clinics(id) on delete cascade default current_clinic_id(),
  user_id uuid not null references profiles(id) on delete cascade default auth.uid(),
  step text not null check (step ~ '^[a-z_]{2,30}$'),
  source text not null default 'manuel' check (source in ('auto', 'manuel')),
  done_at timestamptz not null default now(),
  unique (user_id, step)
);
alter table training_progress enable row level security;
drop policy if exists training_select on training_progress;
drop policy if exists training_insert on training_progress;
drop policy if exists training_delete on training_progress;
create policy training_select on training_progress for select
  using (clinic_id = current_clinic_id() and (user_id = auth.uid() or has_role('admin', 'direction', 'rh')));
create policy training_insert on training_progress for insert with check (clinic_id = current_clinic_id() and user_id = auth.uid());
create policy training_delete on training_progress for delete using (clinic_id = current_clinic_id() and user_id = auth.uid() and source = 'manuel');
grant select, insert, delete on training_progress to authenticated;
revoke all on training_progress from anon;
grant all on training_progress to service_role;

create index if not exists audit_user_action_idx on audit_log(clinic_id, user_id, table_name, action);

-- actions déjà faites (type d'action et table seulement) : par moi, ou par toute l'équipe pour l'encadrement
create or replace function training_activity(p_team boolean)
returns table(user_id uuid, action text, table_name text) language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_team, false) then
    if not has_role('admin', 'direction', 'rh') then raise exception 'Réservé à l''encadrement'; end if;
    return query select distinct a.user_id, a.action, a.table_name from audit_log a where a.clinic_id = current_clinic_id() and a.user_id is not null;
  else
    return query select distinct a.user_id, a.action, a.table_name from audit_log a where a.clinic_id = current_clinic_id() and a.user_id = auth.uid();
  end if;
end $$;
revoke all on function training_activity(boolean) from public, anon;
grant execute on function training_activity(boolean) to authenticated;
