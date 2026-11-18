-- Création de l'établissement de démonstration depuis le serveur, sur jeton à usage unique.
-- Le jeton se dépose uniquement depuis l'éditeur SQL (aucun accès par l'API) et expire au bout d'une heure.
create table if not exists demo_seed_tokens (
  token text primary key check (length(token) >= 32),
  created_at timestamptz not null default now()
);
alter table demo_seed_tokens enable row level security;
revoke all on demo_seed_tokens from public, anon, authenticated;
grant all on demo_seed_tokens to service_role;

create or replace function consume_demo_token(p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from demo_seed_tokens where created_at < now() - interval '1 hour';
  delete from demo_seed_tokens where token = p_token;
  return found;
end $$;
revoke execute on function consume_demo_token(text) from public, anon, authenticated;
grant execute on function consume_demo_token(text) to service_role;
