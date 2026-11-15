# Rapport de test — 15/11/2026

## Base de données (`supabase/tests/rls_test.sql`, Postgres 16)

| # | scénario | résultat |
| --- | --- | --- |
| 1 | Deux cliniques créées par leur admin | ✔ |
| 2 | N° de dossier automatiques P26-00001, P26-00002 | ✔ |
| 3 | La clinique B ne voit aucune donnée de la clinique A | ✔ |
| 4 | RDV qui chevauche un autre RDV du même médecin : refusé | ✔ |
| 5 | Numéros de file OPD 1, 2 ; notes visibles par le médecin, invisibles pour la caisse | ✔ |
| 6 | Facture 15 000 − 1 000 de remise = 14 000 ; partielle après 4 000 Wave ; trop-perçu refusé ; soldée | ✔ |
| 7 | Le labo ne peut pas facturer ; la caisse ne peut pas changer les tarifs | ✔ |
| 8 | Journal d'audit visible par l'admin seulement | ✔ |

## Parcours complet dans le navigateur (`tests/parcours-e2e.mjs`)

Joué sur Chrome contre Postgres + PostgREST + Supabase Auth, avec 4 comptes (admin, médecin, labo, caisse) : **28 / 28 vérifications réussies**, aucune erreur JavaScript.

Inscription → catalogue de départ → forfait → création du personnel → patient → RDV (+ refus du chevauchement) → arrivée → file d'attente → consultation + 2 examens → ordonnance → fin de consultation → prélèvement → résultats (hémoglobine basse signalée) → validation → compte-rendu → facture (examens + consultation − remise, 10 000 Wave) → blocage du trop-perçu → solde Orange Money → reçu A4 + ticket 80 mm → rapports → export CSV → tableau de bord → affichage mobile.

Contrôles d'accès vérifiés : médecin sans accès à la facturation, labo sans accès aux notes de consultation, caisse sans accès aux diagnostics ni aux paramètres.

## Parité (`parity.py`)

99,3 / 100 — 19 fonctionnalités indispensables sur 19. Reste : application Android native (le web s'utilise sur téléphone).

## Non testé ici

- Envoi d'emails de confirmation Supabase (désactivé en test).
- Charge réelle (milliers de patients) : index en place, pagination à 25.
