# Manuel de l'administrateur

L'administrateur de l'établissement (rôle **Administrateur**) gère les comptes, les droits, la sécurité, les sauvegardes et le paramétrage. La direction a accès aux mêmes écrans de sécurité en lecture et pour la conformité.

## 1. Mise en service

1. **Paramètres** (page d'accueil) : nom, adresse, logo, code de l'établissement (pour DHIS2 et le dossier partagé).
2. **Services** : les services et unités (60 services types sont proposés), les lits, les chefs de service.
3. **Paramètres → Tarifs, Forfaits, Payeurs** : actes, forfaits, organismes payeurs (IPM, assurances, SEN-CSU).
4. **Paramètres → Utilisateurs** : comptes du personnel (voir ci-dessous).
5. **Paramètres → Sauvegardes** : créer la clé de sauvegarde (voir section 4).
6. **Sécurité → Protection des données** : créer le registre des traitements et lancer les formalités CDP.

## 2. Comptes et droits

**Paramètres → Utilisateurs**

| Onglet | Usage |
|---|---|
| Comptes | Liste, recherche, suspension, réactivation |
| Inviter | Créer un compte : la personne reçoit un lien d'activation (72 h) et choisit son mot de passe ; personne d'autre ne le connaît |
| Profils types | 23 profils (médecin spécialiste, chef de service, infirmier, DAF, comptable, technicien biomédical…) qui donnent d'un coup le rôle, les rôles additionnels et le service |
| Droits | Ce que chaque rôle peut faire, module par module |
| Revue des accès | Assistant semestriel : confirmer ou retirer chaque compte ; la date de revue est enregistrée |
| Sécurité | Rôles pour lesquels la double authentification est obligatoire, durée d'inactivité |
| Journal | Toutes les actions d'administration, non modifiable |

Règles :
- un compte par personne, jamais partagé ;
- au départ d'un agent, suspendre le compte le jour même (le motif est demandé) ;
- exiger la double authentification au moins pour **Administrateur**, **Direction** et **Médecin**.

## 3. Surveiller les accès

**Sécurité**

- **Accès d'urgence** : chaque bris de glace à revoir, avec son motif ; validez-le ou ouvrez une enquête.
- **Signalements des patients** : accès contestés depuis le portail patient.
- **Journal des consultations** : qui a ouvert quel dossier, quand.
- **Registre d'intégrité** : vérifier chaque mois ; un certificat d'intégrité peut être produit pour tout document clinique.

## 4. Sauvegardes

**Paramètres → Sauvegardes**

1. **Créer la clé de l'établissement** : choisissez une phrase secrète d'au moins 12 caractères. Le fichier de clé se télécharge : imprimez la phrase, mettez fichier et phrase sous deux plis scellés séparés, remis à deux membres de la direction et rangés hors de l'établissement.
2. Dès lors, une **sauvegarde automatique** est faite chaque nuit, chiffrée avec cette clé, conservée 14 jours. Ni l'éditeur ni l'hébergeur ne peuvent la lire.
3. **Tester une archive** chaque trimestre : choisissez l'archive, chargez le fichier de clé, saisissez la phrase. Le logiciel déchiffre sur votre poste et contrôle le contenu ; le test est inscrit au journal.
4. La **sauvegarde manuelle sur ce poste** reste disponible pour une copie ponctuelle.

En installation souveraine, voir aussi `deploy/souverain/README.md` (sauvegarde serveur, copie hors site, test de restauration automatique).

## 5. Protection des données

**Sécurité → Protection des données**

- **Vue d'ensemble** : huit points de contrôle à garder au vert.
- **Registre des traitements** : relire chaque fiche, noter l'état de la formalité CDP et sa référence.
- **Demandes des personnes** : enregistrer toute demande d'accès, de copie, de rectification ou d'opposition, vérifier l'identité, répondre sous 30 jours. La copie du dossier se fait depuis la fiche du patient (résumé IPS).
- **Violations de données** : enregistrer toute perte, vol ou accès non autorisé dès sa détection ; noter la notification à la CDP et l'information des personnes.

## 6. Support

**Assistance** : ouvrir une demande au support de Gravity Santé. Priorités et délais :

| Priorité | Prise en charge | Résolution |
|---|---|---|
| Critique (activité de soins bloquée — administrateur ou direction) | 1 heure | 4 heures |
| Haute | 4 heures | 24 heures |
| Normale | 8 heures | 3 jours |
| Basse | 24 heures | 7 jours |

Le suivi de chaque demande indique les échéances et signale les retards. Clôturez et évaluez la réponse une fois le problème réglé.

## 7. Interopérabilité

**Paramètres → Interopérabilité** : clés d'API FHIR pour les applications partenaires (affichées une seule fois, révocables), automates de laboratoire, DHIS2, SEN-CSU, dossier partagé. Détails : [api-fhir.md](api-fhir.md).

## 8. Réversibilité

**Sécurité → Exporter toutes les données** : export complet en JSON. Détails : [reversibilite.md](reversibilite.md).
