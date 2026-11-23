-- Lot 72 : recherche en langage courant (direction). Seul l'avis de l'utilisateur est journalisé (question, indicateur retenu).
create or replace function log_search_feedback(p_question text, p_answer text, p_engine text, p_good boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('admin', 'direction', 'qualite', 'comptable') then raise exception 'Réservé à la direction'; end if;
  insert into ai_suggestions(clinic_id, kind, engine, suggestion, evidence, decision)
  values (current_clinic_id(), 'recherche', coalesce(nullif(p_engine, ''), 'inconnu'), left(p_answer, 300), left(p_question, 300), case when p_good then 'utile' else 'inexacte' end);
end $$;
revoke all on function log_search_feedback(text, text, text, boolean) from public, anon;
grant execute on function log_search_feedback(text, text, text, boolean) to authenticated, service_role;
