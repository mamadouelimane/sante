# Carte de reconnaissance : Hospital Management Software (web + Android)

Scope : le cœur de la gestion d'un hôpital ou d'une clinique de petite ou moyenne taille : accueil, patients, rendez-vous, consultations externes (OPD), examens de laboratoire, facturation, rapports.
Pour : cliniques et petits hôpitaux privés au Sénégal (Dakar d'abord). Interface en français, montants en FCFA. Produit à vendre en abonnement. *(Proposition, à confirmer.)*
Date : 2026-11-15

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | fiche Google Play | https://play.google.com/store/apps/details?id=com.hospitalmanagementsoftware&hl=fr | Description, liste des 9 modules, note 3,2/5 sur 14 avis, plus de 1 000 téléchargements, mise à jour le 1er août 2024. Le texte des avis n'est pas visible. |
| 2 | site de l'éditeur (NCode Technologies) | https://www.ncodetechnologies.com/ | Inaccessible depuis mon environnement. À ouvrir par Mama s'il y a une démo publique. |
| 3 | compte de Mama | — | Aucun. Recommandé : installer l'appli Android et prendre des captures de chaque écran dans `replica/screens/`. |
| 4 | logiciels comparables (HMS/OPD) | recherche web | Ils servent seulement à confirmer les parcours standard d'un logiciel de gestion hospitalière : accueil, file OPD, labo, facturation. Rien n'est copié. |

**Limite** : sans captures d'écran ni compte, les écrans ci-dessous sont **déduits** de la liste des modules. Leur confiance est indiquée. À affiner dès que des captures sont dans `replica/screens/`.

## Boucle principale

Un patient arrive à l'accueil, il est enregistré, vu en consultation, éventuellement envoyé au labo, puis il paie, et tout est retrouvable en un clic.

## Écrans

| ID | écran | accès | rôle | composants clés | états | confiance |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Connexion | `/login` | entrée du personnel | formulaire, logo de la clinique | vide, erreur, compte désactivé | haute |
| S02 | Tableau de bord | `/` | vue du jour : RDV, patients en attente, recettes | cartes de stats, liste du jour | vide (début de journée), rempli | moyenne |
| S03 | Départements / spécialités | Paramètres > Départements | créer et modifier les spécialités | tableau, modale de formulaire | vide, rempli, erreur de doublon | haute |
| S04 | Services et forfaits | Paramètres > Services | catalogue des actes avec leurs prix ; forfaits = lots d'actes | tableau, formulaire, sélecteur multiple | vide, rempli, service utilisé (non supprimable) | haute |
| S05 | Employés | `/employes` | médecins, infirmiers, accueil, labo | tableau, filtres par rôle et département | vide, rempli, inactif | haute |
| S06 | Fiche employé | `/employes/:id` | coordonnées, rôle, département, honoraires de consultation | formulaire, onglets | création, modification | moyenne |
| S07 | Patients | `/patients` | recherche par nom, téléphone ou n° de dossier | barre de recherche, tableau paginé | vide, aucun résultat, rempli | haute |
| S08 | Nouveau patient | accueil > + Patient | enregistrement rapide | formulaire (nom, sexe, date de naissance, téléphone, adresse, contact d'urgence) | erreurs, doublon probable | haute |
| S09 | Dossier patient | `/patients/:id` | historique : RDV, consultations, examens, factures | en-tête patient, onglets, chronologie | nouveau patient (vide), historique chargé | moyenne |
| S10 | Rendez-vous | `/rendez-vous` | agenda par médecin et par jour | vue jour/semaine, filtres médecin | vide, complet, annulé | haute |
| S11 | Nouveau RDV | modale depuis S09 ou S10 | réserver un créneau | sélecteur patient, médecin, date et heure | créneau pris, médecin absent | haute |
| S12 | File OPD | `/opd` | patients du jour en attente, en cours, vus | liste à statuts, bouton « Appeler » | vide, file chargée | moyenne |
| S13 | Consultation OPD | `/opd/:visite` | motif, constantes, notes, diagnostic, ordonnance, demande d'examens | formulaire long, ajout d'examens | brouillon, terminée | guess |
| S14 | Catalogue des examens labo | Paramètres > Examens | examens, paramètres, valeurs de référence, prix | tableau, formulaire avec lignes | vide, rempli | moyenne |
| S15 | Demandes labo | `/labo` | examens à faire : à prélever, en cours, résultats saisis | liste à statuts | vide, rempli | moyenne |
| S16 | Saisie des résultats | `/labo/:demande` | valeurs par paramètre, hors normes en rouge | tableau éditable | brouillon, validé | moyenne |
| S17 | Compte-rendu labo | impression depuis S16 | rapport à remettre au patient | mise en page A4 | aperçu, PDF | haute |
| S18 | Factures | `/factures` | liste, filtres payée / impayée / période | tableau, totaux | vide, rempli | haute |
| S19 | Nouvelle facture / encaissement | depuis S09, S12 ou S15 | lignes (consultation, actes, forfaits, examens), remise, paiement | lignes dynamiques, total, mode de paiement | vide, partiellement payée, payée | haute |
| S20 | Reçu / facture imprimable | depuis S19 | document remis au patient | mise en page A4 ou ticket | aperçu, PDF | haute |
| S21 | Rapports | `/rapports` | rapports des services, de l'OPD et des forfaits sur une période | filtres de dates, tableaux, export | vide, rempli | haute |
| S22 | Paramètres | `/parametres` | infos de la clinique, logo, utilisateurs, rôles | onglets, formulaires | — | haute |

## Parcours

```
F01 L'accueil enregistre un nouveau patient et lui donne un RDV
    S07 recherche (absent) -> S08 nouveau patient -> S09 dossier -> S11 nouveau RDV
    clics sur le chemin nominal : ~8
    cas limites : patient déjà existant (doublon), créneau pris, pas de téléphone

F02 Le patient arrive et il est vu en consultation
    S10 RDV du jour -> « Arrivé » -> S12 file OPD -> le médecin « Appelle » -> S13 consultation -> Terminer
    clics sur le chemin nominal : ~6
    cas limites : patient sans RDV (urgence ou sans rendez-vous), médecin absent, consultation interrompue

F03 Le médecin prescrit des examens, le labo rend les résultats
    S13 + examens -> S15 demande -> S16 saisie -> Valider -> S17 compte-rendu imprimé
    clics sur le chemin nominal : ~7
    cas limites : examen non payé, valeur hors norme, correction après validation

F04 Le patient paie
    S09 ou S12 -> S19 facture pré-remplie (consultation + examens) -> mode de paiement -> S20 reçu
    clics sur le chemin nominal : ~5
    cas limites : paiement partiel, remise, forfait, annulation ou avoir

F05 L'administrateur configure la clinique
    S22 -> S03 départements -> S04 services et forfaits -> S14 examens -> S05/S06 employés
    cas limites : suppression d'un service déjà facturé

F06 La direction consulte l'activité
    S21 -> période -> rapports services / OPD / forfaits -> export
```

## Composants

| composant | variantes | états | utilisé sur |
| --- | --- | --- | --- |
| Bouton | primaire, secondaire, danger, icône | normal, survol, focus, désactivé, chargement | tous |
| Tableau de données | simple, paginé, avec actions par ligne | vide, chargement, rempli | S03 à S07, S10, S14, S15, S18, S21 |
| Barre de recherche patient | globale, dans un formulaire | vide, résultats, aucun résultat | S07, S11, S19 |
| Modale de formulaire | création, modification | erreurs, envoi | S03, S04, S11, S14 |
| Badge de statut | en attente, en cours, terminé, payé, impayé, annulé | — | S10, S12, S15, S18 |
| Agenda | jour, semaine | vide, créneaux occupés | S10, S11 |
| Lignes de facture | acte, forfait, examen, remise | — | S19 |
| Document imprimable | A4, ticket 80 mm | aperçu, PDF | S17, S20, S21 |
| Carte de statistique | nombre, montant | — | S02 |
| Toast | succès, erreur | — | tous |
| Navigation latérale | selon le rôle | réduite, ouverte | tous |

## Modèle de données déduit

```
Clinique     id, nom, adresse, téléphone, logo, devise (XOF)
             évidence : S22, en-têtes de S17/S20 · confiance : moyenne

Utilisateur  id, nom, email, rôle (admin | médecin | infirmier | accueil | labo | caisse), departement_id, actif
             évidence : module « Employee management », S05 · confiance : haute (rôles = guess)

Departement  id, nom, description, actif
             évidence : module « Department management » · confiance : haute

Service      id, departement_id, nom, prix, actif
             évidence : module « Services and packages » · confiance : haute

Forfait      id, nom, prix, services[] (Forfait n-n Service)
             évidence : « packages », rapports de forfaits · confiance : haute

Patient      id, n° dossier, nom, prénom, sexe, date_naissance, téléphone, adresse, contact_urgence, créé_le
             évidence : module « Patient management » · confiance : haute (champs = moyenne)

RendezVous   id, patient_id, medecin_id, debut, fin, statut (prévu | arrivé | vu | annulé | absent), motif
             évidence : module « Appointment management » · confiance : haute

VisiteOPD    id, patient_id, medecin_id, rdv_id?, statut (attente | en_cours | terminée), motif, constantes (json), notes, diagnostic, ordonnance
             évidence : module « OPD management », rapports OPD · confiance : moyenne (contenu clinique = guess)

ExamenLabo   id, nom, prix, parametres[] (nom, unité, valeur_min, valeur_max)
             évidence : « Lab test » · confiance : moyenne

DemandeLabo  id, patient_id, visite_id?, examens[], statut (demandée | prélevée | résultats | validée), resultats (json), validee_par
             évidence : « test report management » · confiance : moyenne

Facture      id, numéro, patient_id, date, lignes[], remise, total, payé, statut (impayée | partielle | payée | annulée)
LigneFacture id, facture_id, type (service | forfait | examen | consultation), ref_id, libellé, qté, prix
Paiement     id, facture_id, montant, mode (espèces | Wave | Orange Money | carte | assurance), date
             évidence : « Invoice management », « Patient fees » · confiance : haute (modes de paiement = ajout Dakar)
```

Relations : Clinique 1-n tout ; Departement 1-n Service et Utilisateur ; Patient 1-n RendezVous, VisiteOPD, DemandeLabo, Facture ; VisiteOPD 1-n DemandeLabo ; Facture 1-n LigneFacture et Paiement ; Forfait n-n Service.

## Matrice des fonctionnalités

Voir `features.csv`. Must : 19 · should : 8 · could : 7 · skip : 4.

## Hors périmètre (impossible ou interdit à cloner)

- Le nom « Hospital Management Software » tel quel, la marque NCode, les textes et visuels de leur fiche.
- Leurs données et leurs clients.
- **Réglementaire santé (à vérifier, ce n'est pas un avis juridique)** : au Sénégal, les données de santé sont des données sensibles (loi 2008-12). Il faut une déclaration ou autorisation auprès de la CDP et un hébergement adapté avant de vendre à une clinique.
- Toute aide au diagnostic médical : le logiciel enregistre, il ne recommande pas de traitement.

## Taille

Écrans 22, parcours 6, entités 12. Parties difficiles :

1. Les rôles et droits par profil : le labo ne voit pas les notes du médecin, l'accueil ne voit pas les diagnostics.
2. La cohérence de la facturation : forfaits, paiements partiels, annulations, numérotation sans trou.
3. Les documents imprimables (compte-rendu labo, reçu) au propre en PDF.

À cela s'ajoutent la sécurité et la traçabilité des données de santé.

Taille : **M** (quelques semaines pour une version vendable à une clinique).
