# API d'interopérabilité HL7 FHIR R4

Gravity Santé expose un serveur FHIR R4 **en lecture** pour échanger avec le dossier patient partagé, les districts, les laboratoires de référence, les organismes payeurs et les applications partenaires.

- Adresse : `https://<serveur>/api/fhir`
- Format : `application/fhir+json`
- Déclaration des capacités : `GET /api/fhir/metadata` (sans authentification)

## Authentification

Chaque application cliente reçoit une **clé d'API** créée par l'administrateur de l'établissement (Paramètres → Interopérabilité). La clé n'est affichée qu'une fois ; la base n'en garde que l'empreinte SHA-256. Elle se révoque à tout moment.

```http
GET /api/fhir/Patient?identifier=https://sante.gouv.sn/fhir/NamingSystem/nin|1234567890123
Authorization: Bearer <clé>
```

Une clé ne donne accès qu'aux données de l'établissement qui l'a créée. Chaque lecture d'un dossier est inscrite au journal des accès de l'établissement, comme une consultation par un agent.

## Consentement

Un patient qui a refusé le partage (`share_consent = refuse`) est **invisible** pour l'API : la lecture renvoie 404 et la recherche l'omet.

## Ressources

| Ressource | Lecture | Recherche | Notes |
|---|---|---|---|
| `Patient` | `/Patient/{id}` | `identifier`, `family`, `birthdate` | Au moins un critère ; 50 résultats au plus |
| `Patient/{id}/$summary` | — | — | Résumé international du patient (IPS) : problèmes, allergies, traitements, vaccinations, résultats |
| `Encounter` | — | `patient` | Consultations (AMB), hospitalisations (IMP), urgences (EMER) |
| `Observation` | — | `patient` | Constantes (codes LOINC) et résultats de laboratoire |
| `Condition` | — | `patient` | Diagnostics CIM-10, avec correspondance SNOMED CT quand elle existe |
| `MedicationRequest` | — | `patient` | Ordonnances (codes ATC) |
| `Immunization` | — | `patient` | Vaccinations |
| `AllergyIntolerance` | — | `patient` | Allergies |
| `Claim` | `/Claim/{id}` | `patient`, `created` | Factures prises en charge par un organisme payeur |
| `Organization` | `/Organization/{id}` | — | L'établissement |
| `Location` | — | — | Services et unités |
| `Practitioner` | — | — | Professionnels (profession, spécialité, ordre) |
| `CodeSystem/$lookup` | — | `system`, `code` | CIM-10, LOINC, ATC, SNOMED CT |
| `ConceptMap/$translate` | — | `system`, `code` | Correspondances CIM-10 ↔ SNOMED CT |

## Identifiants et terminologies

| Système | URI |
|---|---|
| Numéro d'identification national (NIN) | `https://sante.gouv.sn/fhir/NamingSystem/nin` |
| Numéro de dossier de l'établissement | `https://gravity-sante.sn/fhir/NamingSystem/dossier` |
| CIM-10 | `http://hl7.org/fhir/sid/icd-10` |
| LOINC | `http://loinc.org` |
| ATC | `http://www.whocc.no/atc` |
| SNOMED CT | `http://snomed.info/sct` |

L'URI du NIN est provisoire : elle sera alignée sur celle que publiera le ministère pour le Numéro unique de santé.

## Erreurs

Les erreurs sont des `OperationOutcome` : 401 (clé absente, invalide ou révoquée), 404 (introuvable ou partage refusé), 400 (paramètres manquants ou système non pris en charge).

## Autres interfaces

| Interface | Adresse | Usage |
|---|---|---|
| Automates de laboratoire | `POST /api/automates` | Messages HL7 v2 (ORU) ou ASTM ; clé de l'automate dans `X-Instrument-Key` ; réponse ACK |
| Imagerie | `/api/dicom` | Réception des examens et comptes rendus |
| Échange d'informations de santé | `/api/hie` | File des échanges avec le dossier partagé national (via OpenHIM) |
| DHIS2 | `/api/dhis2` | Envoi des données agrégées mensuelles |
| USSD et WhatsApp | `/api/ussd`, `/api/whatsapp` | Services aux patients par téléphone |

## Exemple : résumé d'un patient

```bash
curl -H "Authorization: Bearer $CLE" \
  https://<serveur>/api/fhir/Patient/<id>/\$summary
```

Réponse : un `Bundle` de type `document` conforme à l'esprit du profil IPS (HL7 International Patient Summary), avec une `Composition` et les ressources citées.
