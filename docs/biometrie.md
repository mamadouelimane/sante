# Identification des patients par empreinte digitale

Gravity Santé ne pilote pas directement les lecteurs d'empreintes : chaque fabricant fournit son propre kit de développement. Un **agent local**, installé sur le poste équipé du lecteur, fait le lien. Le navigateur appelle l'agent sur `http://127.0.0.1:7755` ; l'agent capture l'empreinte, en extrait le gabarit et fait la comparaison. Aucune image de doigt n'est transmise ni conservée.

## Protocole de l'agent

| Appel | Corps | Réponse |
|---|---|---|
| `POST /capture` | `{ "doigt": "index_droit" }` | `200 { "template": "<base64>", "quality": 0-100 }` |
| `POST /verify` | `{ "doigt": "index_droit", "format": "ISO19794-2", "template": "<base64>" }` | `200 { "match": true, "score": 0-100 }` |

- Format de gabarit recommandé : ISO/IEC 19794-2 (minuties), pour pouvoir changer de lecteur.
- L'agent doit autoriser l'origine de la plateforme (en-têtes CORS) et n'écouter que sur 127.0.0.1.
- La politique de sécurité du contenu de l'application autorise le port 7755 ; un autre port demande d'ajuster `next.config.ts`.

## Ce qui est conservé

- Un seul gabarit par patient, chiffré (AES-256-GCM, clé maîtresse `GRAVITY_SECRETS_KEY`). Sans clé maîtresse, l'enregistrement d'empreintes réelles est refusé.
- La date du consentement, qui est obligatoire avant l'enregistrement.
- Chaque enregistrement, vérification et suppression est inscrit au journal des accès du dossier.

## Mode simulation

Pour la formation sans lecteur : aucune empreinte réelle n'est lue, un gabarit fictif est enregistré, chaque écran affiche « simulation ».

## Protection des données

L'empreinte est une donnée biométrique : son traitement suppose une autorisation de la CDP. Ajouter ce traitement au registre (Sécurité → Protection des données) avant d'activer le lecteur réel, et le réserver aux patients qui ne peuvent pas être identifiés autrement.
