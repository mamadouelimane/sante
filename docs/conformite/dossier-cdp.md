# Formalités auprès de la Commission de protection des données personnelles (CDP)

L'établissement de santé est **responsable de traitement** : c'est lui qui accomplit les formalités, pas l'éditeur du logiciel. Gravity Santé fournit le contenu technique des dossiers.

## Quelle formalité pour quel traitement

Le registre des traitements de l'application (Sécurité → Protection des données → Registre des traitements) propose la formalité de chaque traitement :

| Traitement | Formalité proposée | Raison |
|---|---|---|
| Dossier patient informatisé | Demande d'autorisation | Données de santé |
| Facturation et recouvrement | Demande d'autorisation | Lien entre actes de soins et identité |
| Portail patient et télé-santé | Demande d'autorisation | Données de santé à distance |
| Statistiques et déclarations sanitaires | Demande d'autorisation | Cas individuels de maladies à déclaration obligatoire |
| Recherche et essais cliniques | Demande d'autorisation | Données de santé, en plus de l'avis du comité d'éthique |
| Rendez-vous et rappels | Déclaration | Pas de donnée médicale dans les messages |
| Gestion du personnel | Déclaration | — |
| Comptes utilisateurs et journal de sécurité | Déclaration | — |
| Sauvegardes et archivage | Déclaration (ou rattachée au dossier patient) | — |

Les formulaires et la procédure en vigueur sont publiés par la CDP ; l'établissement vérifie qu'il utilise les dernières versions.

## Pièces à joindre (demande d'autorisation du dossier patient)

1. Formulaire de demande signé par le représentant de l'établissement.
2. Description du traitement : reprendre la fiche « Dossier patient informatisé » du registre.
3. Analyse d'impact : [aipd.md](aipd.md), complétée et signée.
4. Mesures de sécurité : [pssi.md](pssi.md) (section « Mesures techniques »).
5. Schéma des flux et lieu d'hébergement : [dat.md](dat.md). Préciser si l'hébergement est souverain (centre de données au Sénégal) ou géré.
6. Contrat de sous-traitance avec l'éditeur et avec l'hébergeur.
7. Modèle de mention d'information des patients (ci-dessous).
8. Coordonnées du correspondant à la protection des données.

## Modèle de mention d'information des patients

> L'établissement [nom] tient un dossier médical informatisé pour assurer vos soins, leur continuité et leur facturation. Seuls les professionnels qui vous prennent en charge y ont accès ; chaque consultation de votre dossier est enregistrée. Vos données sont hébergées au Sénégal [ou : chez notre hébergeur, à préciser] et conservées [durée]. Vous pouvez demander l'accès à votre dossier, sa copie ou sa rectification, et vous opposer à son partage avec d'autres structures, auprès de [service et contact]. Vous pouvez aussi saisir la Commission de protection des données personnelles (CDP).

## Après l'autorisation

- Saisir la référence du récépissé ou de la délibération dans la fiche du traitement : le point de contrôle passe au vert.
- Toute modification importante (nouvelle finalité, nouvel hébergeur, transfert) se signale à la CDP.
- En cas de violation de données touchant des données de santé, la CDP est prévenue sans tarder ; l'inscription dans le registre des violations garde la preuve horodatée de la date de détection et de la notification.
