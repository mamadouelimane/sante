-- Revue de sécurité : des fonctions à droits élevés restaient exécutables par le rôle anonyme (droit PUBLIC
-- par défaut). Elles vérifient l'utilisateur, mais un visiteur non connecté n'a rien à y faire : on retire le
-- droit au public et à l'anonyme, on le conserve aux utilisateurs connectés. Seules restent publiques les
-- fonctions des pages publiques (questionnaire, vérification d'un document, état de la plateforme, inscription
-- ouverte ou non, téléconsultation, sonde de santé).
do $$
declare r record;
  v_public text[] := array['answer_survey', 'survey_info', 'platform_status', 'record_health', 'registration_open', 'teleconsultation_join',
    'verify_civil_declaration', 'verify_death', 'verify_document', 'verify_invoice', 'verify_prescription', 'verify_report', 'verify_training_certificate'];
begin
  for r in
    select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute') and not (p.proname = any(v_public))
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated, service_role', r.sig);
  end loop;
end $$;
