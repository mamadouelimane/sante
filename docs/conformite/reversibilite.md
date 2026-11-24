# Réversibilité

L'établissement reste propriétaire de ses données. Il peut les récupérer **à tout moment, sans intervention de l'éditeur**, dans un format ouvert et documenté, pour changer de logiciel ou pour les archiver.

## Trois moyens de récupérer les données

| Moyen | Contenu | Format | Où |
|---|---|---|---|
| Export complet | Toutes les tables de l'établissement (environ 250), y compris journaux et registre d'intégrité | JSON (`gravity-sante/1`) | Sécurité → Exporter toutes les données (administrateur) |
| Sauvegarde | Même contenu, chiffré | Archive chiffrée, déchiffrable dans l'application avec la clé ou la phrase secrète | Paramètres → Sauvegardes |
| API FHIR | Dossiers patients, rencontres, observations, diagnostics, ordonnances, factures | HL7 FHIR R4 | [api-fhir.md](api-fhir.md) |
| Installation souveraine | La base PostgreSQL elle-même | `pg_dump` standard | Serveur de l'établissement |

Chaque export complet est inscrit au journal des accès.

## Format de l'export complet

```json
{
  "exported_at": "2026-11-24T21:00:00.000Z",
  "format": "gravity-sante/1",
  "table_count": 246,
  "row_count": 86518,
  "tables": {
    "patients": [ { "id": "…", "file_number": "…", "first_name": "…", … } ],
    "opd_visits": [ … ],
    …
  }
}
```

- Une clé par table, chaque ligne avec toutes ses colonnes, sous le nom de la base.
- Identifiants : UUID stables ; les liens entre tables utilisent ces identifiants (par exemple `opd_visits.patient_id` → `patients.id`).
- Dates : ISO 8601 avec fuseau. Montants : en francs CFA, nombres.
- Codes : CIM-10 pour les diagnostics, LOINC pour les analyses, ATC pour les médicaments.
- Le schéma de chaque table est décrit par les migrations SQL du dépôt (`supabase/migrations`), lisibles par tout informaticien.

## Procédure de fin de contrat

1. L'établissement fait un export complet et un test de lecture.
2. L'éditeur fournit, si demandé, une assistance à la reprise par le nouveau prestataire (correspondance des tables).
3. L'établissement confirme par écrit la bonne récupération.
4. L'éditeur supprime les données de l'établissement de l'hébergement géré et ses sauvegardes à l'expiration de la rotation (14 jours), et le confirme par écrit.
5. Le registre d'intégrité exporté permet de prouver ultérieurement que les documents cliniques n'ont pas été modifiés après la reprise.

## Logiciel

Le code source est versionné ; en installation souveraine, l'établissement dispose de l'ensemble du logiciel installé sur son serveur et peut continuer à l'exploiter sans l'éditeur. Les conditions de licence et d'entiercement (dépôt du code source chez un tiers de confiance) sont fixées par le contrat.
