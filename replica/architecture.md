# Architecture — Gravity Santé (nom provisoire)

Clone fonctionnel de « Hospital Management Software » (voir `recon.md`), adapté aux cliniques du Sénégal.

## Stack

| couche | choix | pourquoi |
| --- | --- | --- |
| web | Next.js 15 (App Router) + TypeScript | outillage habituel de Mama, déploiement Vercel |
| style | Tailwind 4 + jetons dans `globals.css` | rapide, cohérent, sans dépendance UI |
| base | Postgres sur Supabase | managé, RLS natif, offre gratuite pour démarrer |
| accès | Supabase JS + server actions | pas d'ORM : la sécurité est dans la base (RLS) |
| auth | Supabase Auth (email + mot de passe) | comptes du personnel ; création des comptes par l'admin via la clé service |
| PDF | page d'impression + `window.print()` | aucun service externe ; « Enregistrer en PDF » du navigateur |
| hébergement | Vercel | déjà utilisé |

Une seule base. Pas de microservices.

## Schéma

`supabase/migrations/0001_init.sql` — 18 tables :
`clinics, profiles, departments, services, packages, package_services, lab_tests, counters, patients, appointments, opd_visits, opd_notes, lab_orders, lab_order_items, lab_results, invoices, invoice_items, payments, audit_log`.

Règles tenues **par la base**, pas par l'interface :

- **Multi-cliniques** : `clinic_id` partout, RLS `clinic_id = current_clinic_id()`.
- **Rôles** (`admin, medecin, infirmier, accueil, labo, caisse`) :
  - paramètres : écriture `admin` ;
  - patients, RDV et file OPD : écriture par les soignants et l'accueil ;
  - labo : écriture par les soignants et le labo ;
  - facturation : écriture `admin`, `accueil`, `caisse`.
- **Secret médical** : `opd_notes` (diagnostic, ordonnance) est visible uniquement par `admin, medecin, infirmier`. `lab_results` est visible par les soignants et le labo, jamais par l'accueil ni la caisse.
- **RDV** : contrainte d'exclusion, un médecin ne peut pas avoir deux RDV qui se chevauchent.
- **Numérotation** :
  - n° de dossier `P26-00001` ;
  - n° de facture sans trou, par clinique (table `counters`, verrou de ligne) ;
  - n° de file OPD par jour.
- **Factures** : totaux, reste à payer et statut recalculés par trigger ; un paiement supérieur au reste dû est refusé ; on ne paie pas une facture annulée.
- **Audit** : chaque création, modification ou suppression de patient, note, résultat, facture, paiement ou profil est journalisée.
- **Montants** : entiers en FCFA (le XOF n'a pas de centimes). **Heures** : `timestamptz`, affichées en Africa/Dakar (UTC+0).

Tests : `supabase/tests/rls_test.sql`, 8 scénarios passés sur Postgres 16.

## Routes (écrans → recon)

| route | écran | rôles |
| --- | --- | --- |
| `/connexion`, `/inscription` | S01 | public |
| `/` | S02 tableau de bord | tous |
| `/patients`, `/patients/nouveau`, `/patients/[id]` | S07 S08 S09 | tous (lecture) |
| `/rendez-vous` | S10 S11 | tous |
| `/opd`, `/opd/[id]` | S12 S13 | soignants (+ accueil pour la file) |
| `/labo`, `/labo/[id]`, `/labo/[id]/imprimer` | S15 S16 S17 | soignants, labo |
| `/factures`, `/factures/nouvelle`, `/factures/[id]`, `/factures/[id]/imprimer` | S18 S19 S20 | admin, accueil, caisse |
| `/rapports` | S21 | admin |
| `/parametres/*` (clinique, départements, services, forfaits, examens, personnel) | S03 S04 S05 S06 S14 S22 | admin |

Les écritures passent par des server actions (`src/app/**/actions.ts`). Seule la création d'un compte du personnel utilise `SUPABASE_SERVICE_ROLE_KEY`, côté serveur, après avoir vérifié que l'appelant est admin.

## Points sensibles

- **Données de santé** : RLS, audit, HTTPS. Héberger le projet Supabase dans la région la plus proche (UE). La déclaration à la CDP est à faire avant toute vente (à vérifier avec un juriste).
- **Concurrence** :
  - deux caissiers sur une même facture : le recalcul est fait sous verrou ;
  - deux RDV en même temps : la contrainte d'exclusion tranche.
- **Pas de suppression physique** des factures : elles sont annulées avec un motif.

## Ordre de construction

1. Tranche verticale : inscription, puis patient, puis file OPD, puis facture, puis reçu.
2. Les « must » : RDV, consultation, labo, rapports, paramètres, personnel.
3. Les « should » : tableau de bord, paiements partiels, remises, hors-normes en rouge, export CSV, audit.
4. Ensuite : Wave et Orange Money en ligne, rappels SMS ou WhatsApp, assurances, application mobile.
