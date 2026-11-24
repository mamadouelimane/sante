# Connecteurs externes : identifiants et mise en service

Tous les secrets sont des **variables d'environnement du serveur** (Vercel : Settings → Environment Variables ; installation souveraine : `gravity.conf`, ligne `VARIABLES_SUPPLEMENTAIRES`). Ils ne sont jamais saisis dans le chat, jamais enregistrés en base en clair, jamais renvoyés au navigateur. Après ajout d'une variable sur Vercel, redéployer.

## Services nationaux

Chaque connecteur accepte soit un jeton fixe, soit OAuth 2.0 « client credentials » (prioritaire s'il est complet).

| Connecteur | Jeton fixe | OAuth 2.0 |
|---|---|---|
| Droits CSU | `GRAVITY_CSU_TOKEN` | `GRAVITY_CSU_CLIENT_ID`, `GRAVITY_CSU_CLIENT_SECRET`, `GRAVITY_CSU_TOKEN_URL`, `GRAVITY_CSU_SCOPE` |
| Registre national des patients (DPP / NUS) | `GRAVITY_DPP_TOKEN` | `GRAVITY_DPP_CLIENT_ID`, `…_CLIENT_SECRET`, `…_TOKEN_URL`, `…_SCOPE` |
| SEN-CSU (bordereaux) | `GRAVITY_SENCSU_TOKEN` | `GRAVITY_SENCSU_CLIENT_ID`, `…` |
| DHIS2 | `GRAVITY_DHIS2_TOKEN` (`d2pat_…` ou `utilisateur:motdepasse`) | `GRAVITY_DHIS2_CLIENT_ID`, `…` |
| OpenHIM | `GRAVITY_OPENHIM_AUTH` (`client:motdepasse`) | — |

Puis, dans Paramètres → Connecteurs nationaux : mode « Service national (API) », adresse HTTPS, **Tester la connexion**. Chaque essai est inscrit au journal des essais (sans secret).

## SMS

- **API SMS Orange** (developer.orange.com) : `ORANGE_SMS_CLIENT_ID`, `ORANGE_SMS_CLIENT_SECRET`, `ORANGE_SMS_SENDER` (numéro expéditeur du contrat, ex. `tel:+2210000`). Paramètres → Rappels : mode « API SMS Orange », puis « Envoyer l'essai ».
- **Autre agrégateur** : `GRAVITY_SMS_TOKEN` et l'adresse de la passerelle.

## Paiement mobile

- Installation d'un seul établissement : `GRAVITY_WAVE_API_KEY`, `GRAVITY_WAVE_WEBHOOK_SECRET` ; `GRAVITY_ORANGE_MONEY_CLIENT_ID`, `GRAVITY_ORANGE_MONEY_CLIENT_SECRET`, `GRAVITY_ORANGE_MONEY_MERCHANT_KEY`.
- Plateforme multi-établissements : chaque établissement saisit ses clés dans Paramètres → Paiement mobile ; elles sont **chiffrées au repos** (AES-256-GCM) avec la clé maîtresse `GRAVITY_SECRETS_KEY` (au moins 32 caractères aléatoires, à définir avant tout passage en mode réel). Bouton « Vérifier les identifiants » pour contrôler la clé auprès de l'opérateur.

## État civil

`GRAVITY_ETATCIVIL_TOKEN`, ou `GRAVITY_ETATCIVIL_CLIENT_ID` / `_CLIENT_SECRET` / `_TOKEN_URL`. Contrat : `POST {adresse}/declarations` → `201 { reference, statut }`.
