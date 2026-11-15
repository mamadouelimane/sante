# Gravity Santé (nom provisoire)

Logiciel de gestion de clinique : accueil, patients, rendez-vous, consultations (OPD), laboratoire, facturation (FCFA, Wave, Orange Money, assurance), rapports. Plusieurs cliniques par installation, droits par rôle (admin, médecin, infirmier, accueil, labo, caisse).

Construit avec la méthode Replica : voir `replica/` (cartographie, architecture, tests, matrice des fonctionnalités).

## Démarrer (environ 15 minutes)

1. **Supabase** : créez un projet sur https://supabase.com (région Europe, la plus proche de Dakar).
2. **Base de données** : Supabase › *SQL Editor* › *New query* › collez tout `supabase/migrations/0001_init.sql` › *Run*.
3. **Auth** : Supabase › *Authentication* › *Sign In / Providers* › Email. Pour tester rapidement, désactivez *Confirm email*.
4. **Clés** : copiez `.env.example` en `.env.local` et collez les 3 valeurs de Supabase › *Project Settings* › *API* (URL, clé `anon`, clé `service_role`).
5. **Lancer** :
   ```
   npm install
   npm run dev
   ```
   Ouvrez http://localhost:3000/inscription, créez votre clinique, puis dans *Paramètres* cliquez sur « Charger le catalogue » et ajoutez le personnel.

> `npm install` télécharge environ 400 Mo. Libérez de l'espace disque avant.

## Mettre en ligne (Vercel)

Poussez le dossier sur GitHub, importez-le dans Vercel et ajoutez les 3 variables de `.env.local` dans *Settings › Environment Variables*. **La clé `service_role` ne doit jamais être exposée côté navigateur** (elle n'est utilisée que dans `src/app/(app)/parametres/actions.ts`).

## Tests

- Base : `psql -f supabase/tests/rls_test.sql` sur une base de **test** (crée des comptes fictifs).
- Parcours complet : `npm i -D playwright-core && npx playwright install chromium`, application lancée, puis `node tests/parcours-e2e.mjs`.

## Avant de vendre à une clinique

- Les données de santé sont des données sensibles. Renseignez-vous auprès de la CDP (Commission de protection des données personnelles) sur la déclaration ou l'autorisation nécessaire, et sur l'hébergement. Ceci n'est pas un avis juridique.
- Choisissez un nom et une identité définitifs : étape `/replica-brand`.
