# Analyse d'impact relative à la protection des données (AIPD)

**Traitement analysé :** dossier patient informatisé et traitements associés de Gravity Santé (soins, facturation, rendez-vous, portail patient, statistiques sanitaires).
**Responsable de traitement :** l'établissement de santé (à compléter : dénomination, adresse, représentant).
**Éditeur et sous-traitant :** Gravity Santé (à compléter : raison sociale, NINEA, adresse).
**Date et version :** à compléter lors de la validation par l'établissement.

## 1. Pourquoi une analyse d'impact

Le traitement porte sur des données de santé, en grand nombre, concernant des personnes vulnérables (patients, enfants, personnes âgées), avec des échanges entre structures. Ce sont des données sensibles au sens de la loi n° 2008-12 : leur traitement suppose une autorisation de la CDP. L'analyse d'impact documente les risques et les mesures ; elle accompagne la demande d'autorisation.

## 2. Description du traitement

| Élément | Contenu |
|---|---|
| Finalités | Prise en charge et continuité des soins ; facturation et tiers payant ; organisation (rendez-vous, lits, bloc) ; statistiques et déclarations obligatoires ; qualité et vigilance |
| Personnes concernées | Patients, accompagnants, ayants droit ; personnel de l'établissement |
| Données | Identité, contacts, NIN ou numéro de dossier ; antécédents, diagnostics (CIM-10), prescriptions, résultats biologiques et d'imagerie, comptes rendus, vaccinations ; couverture et facturation ; journaux d'accès |
| Destinataires | Professionnels habilités de l'établissement selon leur rôle et leur service ; autres structures avec l'accord du patient ; organismes payeurs pour leur part ; autorités sanitaires (données agrégées, maladies à déclaration obligatoire) |
| Hébergement | Soit hébergement géré (base de données managée), soit installation souveraine au Sénégal (centre de données national ou serveur de l'établissement) |
| Conservation | Dossier : 20 ans après le dernier passage (à confirmer selon les textes en vigueur) ; journaux d'accès : 6 ans ; sauvegardes automatiques : 14 jours |

## 3. Respect des principes

| Principe | Mise en œuvre dans Gravity Santé |
|---|---|
| Finalité déterminée | Chaque module correspond à une finalité du registre des traitements |
| Minimisation | Rappels SMS sans information médicale ; données pseudonymisées pour la recherche ; statistiques agrégées pour le district |
| Exactitude | Rectification tracée ; identito-vigilance (détection des doublons, fusion contrôlée) |
| Conservation limitée | Durées documentées dans le registre ; rotation automatique des sauvegardes |
| Information des personnes | Modèle d'affiche et de mention d'information (à apposer à l'accueil) — à compléter par l'établissement |
| Droits des personnes | Registre des demandes avec échéance ; copie du dossier au format international (IPS FHIR) ; opposition au partage (consentement « refusé » rend le dossier invisible aux autres structures et à l'API) |
| Sécurité | Voir la politique de sécurité ([pssi.md](pssi.md)) |
| Sous-traitance | Contrat de sous-traitance entre l'établissement et l'éditeur, et avec l'hébergeur ; aucun transfert hors du Sénégal en installation souveraine |

## 4. Risques et mesures

Les niveaux vont de 1 (négligeable) à 4 (maximal). Le risque résiduel tient compte des mesures déjà présentes dans le logiciel.

### Accès illégitime aux données (confidentialité)

Sources : agent curieux, compte partagé, vol de poste ou de mot de passe, attaque extérieure.

| Mesure | Présente |
|---|---|
| Contrôle d'accès par rôle (23 profils types) et par service, isolement strict entre établissements dans la base | Oui |
| Journal de chaque ouverture de dossier, consultable par l'administration ; revue des accès guidée | Oui |
| Accès d'urgence (« bris de glace ») motivé et revu a posteriori | Oui |
| Blocage après 5 échecs de connexion en 15 minutes, mots de passe de 10 caractères avec lettre et chiffre | Oui |
| Déconnexion après inactivité (durée réglable), contrôle des appareils | Oui |
| Double authentification, exigible par rôle | Oui (facultative par défaut, à exiger au moins pour les administrateurs) |
| Chiffrement des échanges (HTTPS, HSTS), en-têtes de sécurité (CSP, interdiction d'affichage dans un cadre) | Oui |
| Le patient voit qui a consulté son dossier depuis le portail et peut signaler un accès | Oui |

Gravité : 4 · Vraisemblance résiduelle : 2 · **Risque résiduel : moyen**, ramené à faible avec la double authentification obligatoire pour les rôles administratifs et médicaux.

### Modification non désirée des données (intégrité)

Sources : erreur, malveillance interne, altération directe de la base.

| Mesure | Présente |
|---|---|
| Historique des modifications et signature des comptes rendus | Oui |
| Registre d'intégrité : chaque document clinique est chaîné par empreinte SHA-256, scellé en blocs (arbre de Merkle) et ancré chaque nuit dans un horodatage public (OpenTimestamps) ; toute modification hors application est détectée | Oui |
| Certificat d'intégrité vérifiable pour un document | Oui |

Gravité : 4 · Vraisemblance résiduelle : 1 · **Risque résiduel : faible**.

### Disparition des données (disponibilité)

Sources : panne, rançongiciel, erreur de manipulation, fin de contrat.

| Mesure | Présente |
|---|---|
| Sauvegarde automatique chaque nuit, chiffrée avec la clé publique de l'établissement (illisible pour l'hébergeur), conservée 14 jours | Oui |
| Sauvegarde manuelle sur le poste, tests de restauration guidés | Oui |
| Kit souverain : sauvegarde chiffrée quotidienne, copie hors site, test de restauration automatisé | Oui |
| Mode hors ligne pour la continuité des soins pendant une coupure réseau | Oui |
| Réversibilité : export complet en JSON ouvert | Oui |

Gravité : 4 · Vraisemblance résiduelle : 1 · **Risque résiduel : faible**, à condition que la clé de sauvegarde soit conservée hors de l'établissement.

## 5. Plan d'action pour l'établissement

1. Désigner un correspondant à la protection des données.
2. Exiger la double authentification pour les administrateurs, la direction et les médecins.
3. Créer la clé de sauvegarde et la ranger sous pli scellé hors de l'établissement.
4. Relire le registre des traitements et déposer les formalités ([dossier-cdp.md](dossier-cdp.md)).
5. Afficher la mention d'information des patients à l'accueil.
6. Faire une revue des accès tous les six mois et vérifier le registre d'intégrité chaque mois.

## 6. Validation

| Rôle | Nom | Avis | Date |
|---|---|---|---|
| Directeur de l'établissement | à compléter | | |
| Correspondant à la protection des données | à compléter | | |
| Responsable de la sécurité informatique | à compléter | | |
| Président de la commission médicale | à compléter | | |
