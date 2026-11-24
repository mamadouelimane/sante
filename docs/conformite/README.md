# Dossier de conformité — Gravity Santé

Ce dossier accompagne le logiciel. Il sert à trois publics :

- **la direction d'un établissement**, qui reste responsable de traitement au sens de la loi n° 2008-12 sur la protection des données à caractère personnel et doit accomplir ses formalités auprès de la Commission de protection des données personnelles (CDP) ;
- **le ministère de la Santé et ses directions techniques**, qui évaluent la solution ;
- **les équipes informatiques**, qui l'installent, l'exploitent et la font auditer.

| Document | Objet |
|---|---|
| [Analyse d'impact (AIPD)](aipd.md) | Risques pour les patients et mesures qui les réduisent |
| [Formalités CDP](dossier-cdp.md) | Ce que l'établissement dépose, avec quelles pièces |
| [Politique de sécurité (PSSI)](pssi.md) | Règles de sécurité et correspondance avec ISO/IEC 27001:2022 |
| [Continuité et reprise (PCA/PRA)](pca-pra.md) | Sauvegardes, objectifs de reprise, procédures en cas de panne |
| [Architecture technique (DAT)](dat.md) | Composants, flux, hébergement souverain |
| [API FHIR](api-fhir.md) | Interopérabilité avec le DPI national, les districts, les laboratoires |
| [Réversibilité](reversibilite.md) | Récupérer toutes ses données dans un format ouvert |
| [Manuel de l'utilisateur](manuel-utilisateur.md) | Prise en main par le personnel soignant et administratif |
| [Manuel de l'administrateur](manuel-administrateur.md) | Comptes, droits, sécurité, sauvegardes, support |
| [Performance mesurée](../performance.md) | Test de charge reproductible |
| [Environnements](../environnements.md) | Production, recette, formation |

## Cadre juridique pris en compte

- Loi n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère personnel et son décret d'application ; elle reste le texte en vigueur en novembre 2026, sa réforme (qui prévoit une section propre aux données de santé) étant en cours.
- Textes sur la cybersécurité et la cryptologie, dont la loi sur la cybersécurité adoptée en 2026.
- Hébergement des données publiques sur le territoire national : le kit d'installation souveraine (`deploy/souverain`) permet d'héberger la plateforme dans un centre de données sénégalais ou dans l'établissement.
- Code de déontologie médicale (secret médical) et règles d'archivage du dossier médical.

Ces documents sont des modèles rédigés à partir du fonctionnement réel du logiciel. Chaque établissement les relit, complète les parties marquées « à compléter » et les fait valider par son responsable juridique ou son correspondant à la protection des données. Ils ne remplacent pas un avis juridique.

## Ce que le logiciel fait déjà pour la conformité

Dans l'application, menu **Sécurité → Protection des données** :

- registre des traitements pré-rempli (9 traitements) avec le suivi des formalités CDP ;
- registre des demandes des personnes (accès, copie, rectification, opposition, effacement, limitation) avec une échéance de 30 jours ;
- registre des violations de données avec suivi de la notification à la CDP et de l'information des personnes, inscrit au registre d'intégrité ;
- tableau de huit points de contrôle (sauvegardes, revue des accès, vérification du registre d'intégrité, double authentification…).
