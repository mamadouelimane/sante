# Magasin central, circuits de validation et gestion des process (lots 99 et 100)

## Magasin central (`/logistique`)
Le magasin central approvisionne **tous les services** de l'hôpital en consommables médicaux, fournitures de bureau, produits d'entretien, linge, petit matériel et informatique. Les médicaments restent gérés par la pharmacie.

1. Un agent d'un service fait une **demande interne** (articles du catalogue, quantités, urgence).
2. La demande suit le **circuit de validation** des demandes internes (par défaut : chef du service, puis direction au-delà de 250 000 FCFA).
3. Le **magasinier** (rôle Achats, profil type « Magasinier ») prépare et livre : le stock est décrémenté, la sortie est valorisée au **coût moyen pondéré** et **imputée au service** (centre de coût).
4. Le service **confirme la réception**.

Le magasin se réapprovisionne par le circuit d'achat existant : les articles sous leur seuil sont proposés, une demande d'achat est créée, puis le bon de commande, la réception (qui fait entrer les articles au magasin) et la facture suivent le circuit habituel. Inventaires, pertes, dons et transferts entre magasins (central, annexes) sont tracés. La consommation par service s'exporte en CSV pour la comptabilité analytique.

## Circuits de validation (`/parametres/circuits`, `/validations`)
Circuits génériques, configurés par l'administrateur pour les **demandes internes**, **demandes d'achat**, **bons de commande** et **documents qualité** : étapes ordonnées, validées par le chef du service concerné, un rôle ou une personne, éventuellement à partir d'un montant. Chaque valideur voit ses étapes dans « À valider » et sur Ma journée ; un refus est toujours motivé. Sans circuit, les règles historiques s'appliquent (seuil de visa des bons de commande).

## Gestion des process (`/process`)
- **Cartographie** : processus de pilotage, de réalisation (du besoin du patient à sa prise en charge) et support, chacun avec un pilote, sa finalité, ses entrées et sorties.
- **Indicateurs** avec cible et mesures mensuelles, **risques** cotés (probabilité × gravité), **revues de processus**, rattachement des événements indésirables et du plan d'actions qualité.
- **Documents qualité** (politiques, procédures, modes opératoires, protocoles, instructions, formulaires) : rédaction, circuit de validation, publication, diffusion aux rôles et services concernés, **lecture signée**, taux de lecture, révision à échéance avec historique des versions.

# Communication (lot 101, `/communication`)
- **Messagerie interne** : conversations directes, groupes de travail, fil de chaque service (membres = agents rattachés au service), non-lus sur Ma journée. Pas de données patient identifiantes : le dossier patient reste le lieu des échanges cliniques.
- **Réunions** : convocation (notification), réponse présent/excusé, ordre du jour, présences, compte rendu rédigé par le secrétaire de séance puis diffusé, actions avec responsable et échéance, documents joints.
- **Courrier** : registre arrivé (CA) et départ (CD) ; le bureau du courrier (direction, secrétariat, communication) enregistre avec le scan, impute à un service ou une personne avec une consigne et une échéance ; le destinataire prépare la réponse, signée par le circuit « courrier départ », puis expédiée ; le courrier d'origine passe à « répondu ». Courrier confidentiel réservé à la direction et au destinataire.
- **Notes et informations** : notes de service, notes administratives, circulaires, décisions, informations ; validation par le circuit « notes », numérotation à la publication (NS-2026-001…), diffusion ciblée (rôles, service), accusé de lecture et taux de lecture, épinglage, archivage.
- **Communication externe** : plan de communication (communiqués, presse, réseaux sociaux, site, radio, affichage, SMS, événements), validation, publication avec lien et audience.
