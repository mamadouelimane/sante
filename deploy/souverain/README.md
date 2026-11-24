# Gravity Santé — installation souveraine

Ce kit installe Gravity Santé sur un serveur **au Sénégal** : dans l'hôpital lui-même, ou au datacenter national
(Sénégal Numérique). Toutes les données de santé restent sur ce serveur, conformément à l'obligation d'hébergement
local des données du secteur public.

## Ce que fait l'installation

| Composant | Rôle |
|---|---|
| PostgreSQL 16 | Base de données (patients, dossiers, facturation, registre d'intégrité…) |
| GoTrue | Comptes, mots de passe, double authentification |
| PostgREST | API de données, soumise aux règles d'accès de la base (un établissement ne voit jamais les données d'un autre) |
| Application | Gravity Santé (Next.js, sortie autonome) |
| Passerelle | Point d'entrée unique pour les postes : `/auth/v1`, `/rest/v1` et l'application, en HTTPS si un certificat est fourni |
| Tâches planifiées | Rappels, état de santé, registre d'intégrité (scellement et ancrage), DHIS2, file des échanges nationaux |
| Sauvegarde | Chaque nuit : base complète chiffrée (AES-256), empreinte SHA-256, copie sur un second support, rotation |

## Fonctionnement sans Internet

Sur le réseau local de l'hôpital, **tout fonctionne sans Internet** : dossiers, consultations, pharmacie, laboratoire,
facturation, caisse, impressions. Les échanges avec l'extérieur (SEN-CSU, DHIS2, dossier patient partagé, SMS, ancrage
du registre) sont mis en file d'attente et repartent automatiquement à chaque passage horaire, dès qu'Internet revient.
Les tablettes de chevet et l'application des agents communautaires gardent en plus leur propre mode hors ligne.

## Prérequis

- Ubuntu Server 22.04 ou 24.04 ; pour un hôpital régional : 4 processeurs, 8 Go de mémoire, 200 Go de disque (SSD)
- Un second support pour les copies de sauvegarde (disque externe, NAS) ; idéalement une troisième copie hors site
- Un nom sur le réseau local (ex. `sih.hopital.local`) et, si possible, un certificat de l'hôpital pour le HTTPS

## Installation (serveur connecté à Internet)

```bash
cp gravity.conf.exemple gravity.conf     # adapter l'adresse, l'établissement, l'e-mail de l'administrateur
sudo ./installer.sh
```

L'installateur affiche à la fin le **lien d'activation** de l'administrateur : il le transmet à la personne, qui choisit
son mot de passe. Les secrets générés sont dans `/opt/gravity-sante/etc` (lisibles par root uniquement).
**La phrase de chiffrement des sauvegardes** (`etc/sauvegarde.phrase`) doit être recopiée et conservée sous pli
scellé, hors du serveur : sans elle, aucune sauvegarde ne peut être relue.

## Installation sans Internet

Sur un poste connecté : `./paquet-hors-ligne.sh` produit une archive (sources, dépendances, binaires). Sur le serveur,
avec Node 22 et PostgreSQL 16 déjà installés : décompresser, puis dans `gravity.conf` :
`SOURCES_BINAIRES=<dossier>/binaires` et `SANS_APT=1`, puis `sudo ./installer.sh`.

## Exploitation

| Besoin | Commande |
|---|---|
| État des services | `systemctl status 'gravity-*'` |
| Journaux | `journalctl -u gravity-app -f` |
| Sauvegarde immédiate | `sudo -u postgres /opt/gravity-sante/bin/sauvegarde.sh` |
| Test de restauration (sans toucher la base en service) | `sudo -u postgres /opt/gravity-sante/bin/restaurer.sh <fichier.dump.enc>` |
| Restauration réelle | arrêter `gravity-app`, puis `restaurer.sh <fichier> --remplacer` |
| Mise à jour | depuis la nouvelle version des sources : `sudo ./mise-a-jour.sh` (sauvegarde automatique avant) |

Chaque sauvegarde et chaque test de restauration apparaissent dans **Paramètres → Sauvegardes** de chaque
établissement et sont inscrits au **registre d'intégrité**.

## Variante conteneurisée

Pour un datacenter disposant d'un registre d'images : `docker-compose.yml` (même architecture, passerelle Caddy).
Générer les secrets avec `node cles.mjs > .env`, compléter `URL_PUBLIQUE`, `DOMAINE` et `MDP_POSTGRES`, puis
`docker compose up -d` et `docker compose run --rm migrations`. Les tâches planifiées et la sauvegarde se lancent
depuis la crontab de l'hôte (`taches.sh`, `sauvegarde.sh`).
