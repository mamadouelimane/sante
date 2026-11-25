# Secrétariat médical de service

Module « Secrétariat de service » (`/secretariat`) : le secrétariat d'un service clinique (pédiatrie, gynécologie-obstétrique, cardiologie…) travaille sur les mêmes données que le reste du SIH, sans copie ni base parallèle.

## Comment il s'insère dans l'architecture

| Brique existante | Utilisation par le secrétariat |
|---|---|
| Rôles (`staff_role`) + rôles complémentaires (`extra_roles`) | Nouveau rôle `secretariat`. Le profil type « Secrétaire médicale » ajoute `accueil` : rendez-vous, arrivées, salle d'attente, dossiers administratifs sans nouveau droit à créer. |
| Profils types (`staff_templates`) | `secretaire_medicale`, appliqué à l'invitation comme les autres profils. |
| Services (`departments`) | Tous les médecins rattachés au service (rôle principal ou complémentaire « médecin ») : agenda groupé par médecin, filtre par médecin sur l'agenda, les comptes rendus et les relances. Le service de rattachement du profil + `secretariat_scopes` pour une secrétaire qui tient plusieurs services. `my_secretariat_departments()` est la seule source du périmètre. |
| RLS (`has_role`, `current_clinic_id`) | Politiques dédiées : la secrétaire ne lit que les comptes rendus et modèles des services de son périmètre. Elle ne peut pas signer. |
| Comptes rendus (`clinical_reports`), signature, registre d'intégrité, signature électronique | Inchangés. Le circuit ajoute une colonne `workflow` : à mettre en forme → à signer → à envoyer → envoyé. Seul le médecin signe ; une fois signé, le texte est figé et l'envoi est tracé (canal, destinataire, date). |
| Rendez-vous et consultations | L'arrivée marquée par le secrétariat ouvre la consultation dans le service (comme l'accueil). Les absences alimentent les relances. |
| Vaccination (PEV) et suivi de grossesse (CPN) | Lus tels quels pour les onglets de spécialité : enfants en retard de vaccins (pédiatrie), CPN manquées et termes proches (gynécologie), naissances à déclarer (état civil). |
| Journal des accès, notifications | Chaque ouverture de compte rendu est journalisée ; le médecin est notifié quand un compte rendu est prêt à signer. |
| Navigation, palette Ctrl K, Ma journée | Entrée dans l'espace « Accueil des patients » ; tâches « à mettre en forme » et « à envoyer » sur Ma journée. |

## Migrations
- `0105_role_secretariat.sql` : valeur d'énumération (doit être validée avant usage).
- `0106_secretariat_service.sql` : périmètres, circuit des comptes rendus, RPC, indicateurs, profil type.
