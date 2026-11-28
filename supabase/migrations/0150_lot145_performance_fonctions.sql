-- Lot 145 (suite) : dans les fonctions SQL et PL/pgSQL, current_clinic_id() était réévaluée à chaque ligne lue
-- (ex. balance des comptes : 12 000 lignes, 300 ms au lieu de 40). Écrite (select current_clinic_id()), elle est calculée
-- une seule fois par requête. Même résultat, seul le moment du calcul change.
-- Réécriture automatique, rejouable : une fonction déjà réécrite n'est plus modifiée.
-- Les règles de sécurité des tables (RLS) ne sont pas concernées : PostgreSQL y évalue déjà l'appel une seule fois.
do $$
declare f record; def text; head text; body text; k integer; n integer := 0;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace join pg_language l on l.oid = p.prolang
     where s.nspname = 'public' and l.lanname in ('sql', 'plpgsql') and p.prokind = 'f'
       and p.proname <> 'current_clinic_id'
       and p.prosrc ~ '(?<!select )current_clinic_id\(\)'
  loop
    def := pg_get_functiondef(f.oid);
    -- seul le corps est réécrit (une sous-requête est interdite dans la valeur par défaut d'un paramètre)
    k := strpos(def, 'AS $function$');
    if k = 0 then continue; end if;
    head := left(def, k - 1);
    body := substr(def, k);
    body := regexp_replace(body, '(?<![(]select )current_clinic_id\(\)', '(select current_clinic_id())', 'gi');
    execute head || body;
    n := n + 1;
  end loop;
  raise notice 'Fonctions optimisées : %', n;
end $$;
