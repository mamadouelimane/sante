# Dossier d'architecture technique (DAT)

## Vue d'ensemble

```
 Postes, tablettes, téléphones (navigateur, application installable)
            │ HTTPS
            ▼
 ┌──────────────────────────── Passerelle / hébergeur ────────────────────────────┐
 │  Application Gravity Santé (Next.js, rendu serveur, actions serveur)           │
 │        │ jetons de session (JWT)               │ clé de service (tâches de nuit)│
 │        ▼                                       ▼                                │
 │  Authentification (GoTrue)        API de données (PostgREST)                    │
 │        └────────────────┬─────────────────────┘                                 │
 │                         ▼                                                       │
 │  PostgreSQL : règles d'accès par ligne (RLS), fonctions sécurisées,             │
 │  registre d'intégrité, journaux                                                 │
 └───────────────────────────────────────────────────────────────────────────────┘
            │ échanges sortants (file d'attente, reprise automatique)
            ▼
 SEN-CSU · DHIS2 · dossier patient partagé / Numéro unique de santé · SMS / WhatsApp ·
 paiement mobile · OpenTimestamps
```

## Composants

| Composant | Technologie | Rôle |
|---|---|---|
| Interface | React 19, Next.js 15, Tailwind | Pages, formulaires, mode hors ligne (service worker) |
| Logique applicative | Actions serveur Next.js | Contrôle des droits côté serveur, orchestration |
| Authentification | GoTrue (Supabase Auth) | Comptes, mots de passe, double authentification TOTP |
| API de données | PostgREST | Accès aux tables soumis aux règles RLS de la base |
| Base de données | PostgreSQL 16 | Données, règles d'accès, plus de 100 migrations versionnées |
| Fichiers | Stockage objet (hébergé) ou disque (souverain) | Pièces jointes, images, archives de sauvegarde |
| Tâches planifiées | Cron Vercel (hébergé) ou minuteurs systemd (souverain) | Rappels, scellement et ancrage du registre, sauvegardes, DHIS2 |
| Interopérabilité | HL7 FHIR R4 (lecture), ASTM/HL7 v2 (automates), DICOM (imagerie) | Échanges avec les autres systèmes |

## Sécurité par conception

- **Le contrôle d'accès est dans la base.** Chaque table porte l'identifiant de l'établissement ; les règles RLS filtrent chaque requête selon l'utilisateur connecté. Une erreur dans l'interface ne peut pas exposer les données d'un autre établissement.
- **Les opérations sensibles passent par des fonctions sécurisées** qui vérifient le rôle, inscrivent l'action au journal et refusent les appels anonymes.
- **La clé de service** (accès complet) ne sort jamais du serveur ; elle n'est utilisée que par les tâches planifiées et des opérations précises.
- **Le registre d'intégrité** est alimenté par des déclencheurs de la base : même une écriture directe en SQL est chaînée et détectable.

## Déploiements possibles

| Mode | Hébergement | Pour qui |
|---|---|---|
| Géré | Application sur Vercel, base PostgreSQL managée | Démarrage rapide, structures privées |
| Souverain sur serveur | `deploy/souverain/installer.sh` sur Ubuntu/Debian, sans conteneur | Hôpitaux publics, centre de données national ; fonctionne sans Internet sur le réseau local |
| Souverain conteneurisé | `deploy/souverain/docker-compose.yml` | Centres de données qui exploitent des conteneurs |
| Hors ligne | `paquet-hors-ligne.sh` prépare une archive installable sans accès Internet | Sites isolés |

Dimensionnement indicatif d'un serveur souverain pour un hôpital régional : 8 à 16 cœurs, 32 Go de mémoire, 1 To SSD en RAID 1, un second support pour les sauvegardes. Voir les mesures dans [../performance.md](../performance.md).

## Flux de données sortants

| Destination | Données | Déclenchement | Mode |
|---|---|---|---|
| SEN-CSU | Éligibilité, prises en charge, factures | Action d'un agent | File d'attente, reprise |
| DHIS2 | Données agrégées mensuelles | Tâche planifiée | File d'attente |
| Dossier partagé / NUS | Résumé du patient (IPS) avec son accord | Action d'un agent | File d'attente |
| SMS / WhatsApp | Rappels sans information médicale | Tâche planifiée | Opérateur |
| OpenTimestamps | Empreinte de 32 octets d'un bloc (aucune donnée) | Chaque nuit | Calendriers publics |

Aucune donnée de santé ne quitte l'établissement sans action d'un agent habilité ou obligation de déclaration.
