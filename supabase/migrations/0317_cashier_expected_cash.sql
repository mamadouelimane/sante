-- Montant affiché au caissier à partir du calcul utilisé par la supervision.
create function public.my_cash_session_expected(p_session uuid) returns integer
language sql stable security definer set search_path = public as $$
  select cash_session_expected(s.id)
  from cash_sessions s
  where s.id = p_session and s.clinic_id = current_clinic_id()
    and s.cashier_id = auth.uid() and s.closed_at is null;
$$;
revoke all on function public.my_cash_session_expected(uuid) from public, anon;
grant execute on function public.my_cash_session_expected(uuid) to authenticated;
