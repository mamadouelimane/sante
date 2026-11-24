# Politique de sécurité du système d'information (PSSI)

Cette politique couvre la plateforme Gravity Santé et son usage dans un établissement. Elle distingue ce que fait le **logiciel** (mesures techniques, vérifiées par des tests automatisés) et ce que doit faire **l'établissement** (mesures d'organisation).

## 1. Organisation

| Rôle | Responsabilité |
|---|---|
| Directeur de l'établissement | Valide la politique, nomme les responsables, arbitre les risques |
| Administrateur de l'établissement (rôle `admin`) | Crée les comptes, attribue les droits, mène la revue des accès, gère la clé de sauvegarde |
| Correspondant à la protection des données | Tient le registre des traitements, traite les demandes des personnes et les violations |
| Opérateurs de la plateforme (éditeur) | Exploitent l'hébergement, traitent les demandes de support ; n'accèdent pas aux dossiers des patients |

## 2. Mesures techniques du logiciel

**Identification et authentification**
- Comptes nominatifs, jamais partagés ; activation par lien à usage unique valable 72 heures, la personne choisit elle-même son mot de passe.
- Mot de passe d'au moins 10 caractères avec lettre et chiffre, stocké haché.
- Blocage temporaire après 5 échecs en 15 minutes pour une même adresse.
- Double authentification par application (TOTP), exigible par rôle et pour les opérateurs de la plateforme.
- Déconnexion après inactivité, durée réglée par l'établissement.
- Suspension immédiate d'un compte ou d'un établissement entier.

**Contrôle d'accès**
- Droits par rôle principal et rôles additionnels ; 23 profils types (médecin spécialiste, chef de service, infirmier, sage-femme, pharmacien, caissier, DAF, technicien…).
- Cloisonnement par service (unités et lits) pour les soignants.
- Isolement des établissements dans la base par des règles de sécurité au niveau des lignes (RLS) : aucune requête ne peut lire les données d'un autre établissement.
- Accès d'urgence motivé, revu par l'administration.

**Traçabilité**
- Journal de chaque ouverture de dossier patient et de chaque export, consultable et non modifiable.
- Journal des actions d'administration (création de compte, changement de droits, suspension, politique de sécurité), non modifiable.
- Registre d'intégrité des documents cliniques : chaînage SHA-256, blocs scellés par arbre de Merkle, ancrage quotidien OpenTimestamps.

**Protection des échanges et de l'application**
- HTTPS obligatoire, HSTS deux ans, politique de sécurité du contenu (CSP), interdiction d'affichage dans un cadre.
- API d'interopérabilité authentifiée par clé révocable, enregistrée hachée ; refus de partage du patient respecté.
- Secrets (clés d'API, clés de service) uniquement dans les variables d'environnement du serveur, jamais dans le code ni dans le navigateur.

**Sauvegarde et continuité** : voir [pca-pra.md](pca-pra.md).

**Développement**
- Intégration continue à chaque modification : contrôle des types, construction, application de toutes les migrations sur une base vierge.
- Tests de bout en bout automatisés par lot de fonctionnalités, y compris les cas de refus d'accès.
- Environnement de recette distinct de la production, signalé par un bandeau.

## 3. Mesures d'organisation de l'établissement

- Former chaque agent à l'usage et aux règles (secret médical, verrouillage du poste, pas de mot de passe écrit).
- Retirer les droits le jour du départ d'un agent.
- Revue des accès tous les six mois (assistant dans Paramètres → Utilisateurs → Revue des accès).
- Vérifier le registre d'intégrité chaque mois.
- Tester la restauration d'une sauvegarde au moins chaque trimestre.
- Postes de travail à jour, antivirus, session Windows verrouillée automatiquement.
- Déclarer toute violation de données dans le registre dès sa détection.

## 4. Correspondance avec ISO/IEC 27001:2022 (annexe A)

La plateforme n'est pas certifiée. Le tableau indique, pour les mesures les plus pertinentes, ce qui est couvert par le logiciel, ce qui relève de l'établissement ou de l'hébergeur. Il sert de base à un audit.

| Mesure ISO 27001:2022 | Couverture |
|---|---|
| 5.15 Contrôle d'accès | Logiciel : rôles, services, RLS |
| 5.16 Gestion des identités | Logiciel : comptes nominatifs, activation à usage unique |
| 5.17 Informations d'authentification | Logiciel : politique de mot de passe, hachage, blocage |
| 5.18 Droits d'accès | Logiciel : attribution tracée, revue des accès guidée ; Établissement : revue semestrielle |
| 5.23 Sécurité des services en nuage | Hébergeur et éditeur : choix d'un hébergement souverain possible |
| 5.24 à 5.27 Gestion des incidents | Logiciel : registre des violations, support avec délais ; Établissement : procédure interne |
| 5.29 et 5.30 Continuité | Logiciel : sauvegardes, mode hors ligne, kit souverain ; Établissement : exercices |
| 5.33 Protection des enregistrements | Logiciel : registre d'intégrité, journaux non modifiables |
| 5.34 Vie privée et données personnelles | Logiciel : registre des traitements, droits des personnes |
| 6.3 Sensibilisation et formation | Logiciel : parcours de formation intégré ; Établissement : sessions |
| 8.2 Droits d'accès privilégiés | Logiciel : rôle administrateur distinct, opérateurs de la plateforme séparés |
| 8.5 Authentification sécurisée | Logiciel : double authentification exigible |
| 8.13 Sauvegarde | Logiciel : sauvegardes chiffrées automatiques et tests de restauration |
| 8.15 Journalisation | Logiciel : journaux d'accès et d'administration |
| 8.16 Surveillance | Logiciel : page d'état, supervision des tâches de nuit |
| 8.24 Cryptographie | Logiciel : TLS, AES-256-GCM, RSA-OAEP 4096, SHA-256 |
| 8.25 à 8.29 Développement sécurisé et tests | Éditeur : intégration continue, tests automatisés, recette |
| 8.31 Séparation des environnements | Logiciel : recette et formation distinctes de la production |
| 8.32 Gestion des changements | Éditeur : migrations versionnées, mise à jour avec sauvegarde préalable |

## 5. Révision

Cette politique est relue chaque année et après tout incident grave.
