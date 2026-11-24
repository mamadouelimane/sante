# Plan de continuité et de reprise d'activité (PCA / PRA)

## Objectifs

| Indicateur | Hébergement géré | Installation souveraine |
|---|---|---|
| Perte de données maximale (RPO) | 24 heures avec les sauvegardes automatiques de la plateforme ; moins si l'hébergeur de base de données propose la restauration à un instant donné (selon l'offre souscrite) | 24 heures (sauvegarde de 02:30) ; à réduire par une réplication PostgreSQL si l'établissement le demande |
| Durée d'interruption maximale (RTO) | 4 heures pour une restauration complète | 4 heures sur un serveur de secours préparé ; 1 jour s'il faut installer un nouveau serveur |
| Continuité des soins pendant la panne | Fiche de secours imprimable et saisie hors ligne des constantes | Le réseau local fonctionne sans Internet ; seuls les échanges extérieurs attendent |

Ces objectifs sont à valider par la direction selon les moyens de l'établissement.

## Sauvegardes

| Sauvegarde | Fréquence | Chiffrement | Conservation | Qui peut la lire |
|---|---|---|---|---|
| Automatique de la plateforme | Chaque nuit | AES-256-GCM, clé enveloppée par la clé publique RSA 4096 de l'établissement | 14 jours | Seulement le détenteur du fichier de clé et de sa phrase secrète |
| Manuelle sur un poste | À la demande | Phrase secrète choisie au moment de la sauvegarde | Selon l'établissement | Le détenteur de la phrase |
| Serveur souverain (`sauvegarde.sh`) | Chaque nuit à 02:30 | AES-256 (openssl, pbkdf2), empreinte SHA-256 | Rotation configurable | Le détenteur de la phrase de sauvegarde |
| Copie hors site | Chaque nuit (souverain) | Copie du fichier chiffré | Selon le support | Idem |

**La clé de sauvegarde est le point critique.** Sans elle, une archive automatique est illisible, y compris pour l'éditeur. Elle est remise sous pli scellé à deux personnes de la direction, rangée hors de l'établissement, et sa phrase secrète conservée séparément.

## Tests

- Chaque restauration testée dans l'application est inscrite au journal des sauvegardes (vérifications : déchiffrement, structure, nombre d'enregistrements, établissement).
- Le kit souverain fait un test de restauration complet dans une base temporaire (`restaurer.sh`), inscrit au journal et au registre d'intégrité.
- Fréquence minimale : un test par trimestre, et après chaque mise à jour importante.

## Scénarios

### Coupure d'Internet

- Installation souveraine : aucune interruption des soins. Les échanges (SEN-CSU, DHIS2, dossier partagé, SMS) repartent automatiquement au retour de la connexion.
- Hébergement géré : utiliser la fiche de secours des patients hospitalisés (à imprimer chaque jour depuis le menu Secours), saisir les constantes en mode hors ligne sur les tablettes, ressaisir les actes au retour.

### Panne du serveur (souverain)

1. Prévenir les services (procédure dégradée sur papier).
2. Installer un serveur de secours avec `installer.sh` (ou démarrer le serveur de secours préparé).
3. Restaurer la dernière sauvegarde avec `restaurer.sh`, après contrôle de son empreinte.
4. Vérifier le registre d'intégrité depuis l'application (Sécurité → Registre d'intégrité).
5. Ressaisir les actes notés sur papier pendant la panne.

### Rançongiciel ou compromission

1. Isoler le serveur et les postes touchés du réseau.
2. Enregistrer l'incident dans le registre des violations ; prévenir la CDP si des données ont pu être lues.
3. Reconstruire sur un système sain, restaurer une sauvegarde antérieure à la compromission (les archives chiffrées hors site ne sont pas modifiables par l'attaquant qui n'a pas la clé privée).
4. Vérifier le registre d'intégrité : toute modification illégitime des documents cliniques apparaît.
5. Réinitialiser tous les mots de passe, exiger la double authentification.

### Perte de la clé de sauvegarde

Créer immédiatement une nouvelle clé (Paramètres → Sauvegardes) : les nouvelles archives l'utiliseront. Les archives précédentes restent illisibles ; elles expirent en 14 jours.

## Responsabilités

| Action | Responsable |
|---|---|
| Garde de la clé de sauvegarde | Direction (deux dépositaires) |
| Suivi des sauvegardes et des tests | Administrateur de l'établissement |
| Exploitation du serveur souverain | Service informatique de l'établissement ou prestataire |
| Exploitation de l'hébergement géré | Éditeur |
| Décision de basculer en mode dégradé | Directeur ou administrateur de garde |
