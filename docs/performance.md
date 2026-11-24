# Performance mesurée — Gravity Santé

Mesures du 24 novembre 2026 avec `scripts/charge.mjs` (utilisateurs simultanés connectés qui enchaînent sans pause dix pages courantes : accueil, patients, rendez-vous, consultations, laboratoire, pharmacie, factures, lits, urgences, tableau de bord de la direction générale).

## Banc de mesure

Une seule machine de **2 processeurs virtuels** qui fait tourner **tout** : PostgreSQL 16, l'API de données, le service d'authentification, l'application et le générateur de charge. Base de démonstration : 2 600 patients, 86 500 enregistrements. C'est volontairement plus petit qu'un serveur d'hôpital régional (8 à 16 cœurs recommandés dans `deploy/souverain/README.md`).

## Résultats

| Utilisateurs sans pause | Pages servies / s | Médiane | 95 % des pages en moins de | Erreurs |
|---|---|---|---|---|
| 10 | 16,5 | 0,55 s | 1,1 s | 0 |
| 50 | 15,2 | 3,0 s | 6,2 s | 0 |

Temps d'une page seule (un utilisateur) : 60 à 120 ms pour les listes, 330 ms pour le tableau de bord de la direction générale.

**Lecture.** 10 utilisateurs qui cliquent sans s'arrêter représentent l'activité réelle d'environ 150 à 300 agents (un agent ouvre en moyenne une page toutes les 15 à 30 secondes). Sur ce banc minimal, le débit plafonne vers 15 pages par seconde : la machine est saturée, mais aucune requête n'échoue. Le débit croît à peu près avec le nombre de cœurs ; un serveur de 8 cœurs doit servir 50 à 60 pages par seconde, soit l'activité de 750 à 1 500 agents connectés.

## Amélioration apportée lors de la mesure

Le tableau de bord de la direction générale recalculait à chaque affichage les indicateurs des 60 services (≈ 1 s de calcul). Ils sont désormais gardés 3 minutes par établissement (migration 0101) : 1 000 ms → 22 ms en base, et le débit global est passé de 9,3 à 16,5 pages par seconde.

## Refaire la mesure

```bash
node scripts/charge.mjs https://votre-serveur compte@etablissement.sn 'mot de passe' 50 120
```

À lancer sur l'environnement de recette, jamais sur la production en heures de soins.
