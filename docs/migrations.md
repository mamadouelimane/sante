# Migrations de la base de données

Depuis le lot 120, les migrations SQL (`supabase/migrations/NNNN_*.sql`) s'appliquent automatiquement en production.

## Fonctionnement

1. Un envoi sur `main` déclenche le build Vercel : `next build && node scripts/migrate.mjs`.
2. Le script ne fait rien hors production (aperçus, postes locaux, CI) sauf si `MIGRATE_FORCE=1`.
3. En production, il se connecte avec `POSTGRES_URL_NON_POOLING`, fournie par l'intégration Supabase de Vercel.
   Une exécution demandée sans URL PostgreSQL échoue avant toute publication.
   Les connexions distantes vérifient le certificat du serveur. Si le fournisseur utilise une autorité privée, configurez `MIGRATE_DATABASE_CA_PEM` avec son certificat d’autorité au format PEM et testez la connexion en recette. Les connexions locales de CI restent compatibles.
4. Le registre `public.app_migrations` garde la liste des migrations appliquées (nom, empreinte, date).
   Lors de la première exécution, les migrations 0001 à 0129, appliquées à la main auparavant, sont seulement
   enregistrées.
5. Chaque nouvelle migration s'exécute dans sa propre transaction. En cas d'erreur, la transaction est annulée, le
   build échoue et **la version précédente du site reste en ligne** : le code et la base restent cohérents.
6. Un verrou consultatif PostgreSQL empêche deux builds de migrer en même temps.

## Règles d'écriture

- Une migration appliquée ne doit plus être modifiée : en créer une nouvelle (le script signale toute modification).
- Écrire des migrations rejouables (`create … if not exists`, `create or replace`) : la CI rejoue toutes les
  migrations sur une base vierge à chaque envoi.
- Pas de `begin;` / `commit;` dans les fichiers : le script gère la transaction.

## Intégration continue (`.github/workflows/ci.yml`)

- Types, lint (erreurs bloquantes, comme sur Vercel), construction.
- Toutes les migrations rejouées sur un PostgreSQL 16 vierge, puis contrôle du registre et des moteurs de calcul.
