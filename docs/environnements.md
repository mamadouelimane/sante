# Environnements

| Environnement | Rôle | Variable `GRAVITY_ENVIRONNEMENT` | Données |
|---|---|---|---|
| Production | Soins réels | `production` (ou absente) | Réelles |
| Recette | Valider une nouvelle version avant la production, tests de charge | `recette` | Fictives (copie anonymisée ou démonstration) |
| Formation | Former le personnel | `formation` | Fictives, remises à zéro chaque nuit |

Hors production, un bandeau orange est affiché en haut de chaque page pour éviter toute saisie d'un vrai patient au mauvais endroit.

## Mettre en place une recette

- **Hébergé (Vercel)** : un second projet relié au même dépôt, branche `recette`, avec sa propre base Supabase et `GRAVITY_ENVIRONNEMENT=recette`.
- **Souverain** : une seconde installation avec `deploy/souverain/installer.sh`, un autre `PREFIX`, une autre base et `GRAVITY_ENVIRONNEMENT=recette` dans `gravity.conf`.

## Chaîne de mise en production

1. Chaque modification déclenche l'intégration continue (`.github/workflows/ci.yml`) : contrôle des types, construction, passage de **toutes** les migrations sur une base vierge, vérification des scripts du kit souverain.
2. La version passe en recette, où le référent de l'établissement la valide.
3. Elle part en production ; en souverain avec `mise-a-jour.sh`, qui sauvegarde avant d'appliquer les migrations.
