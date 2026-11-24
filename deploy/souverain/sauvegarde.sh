#!/usr/bin/env bash
# Sauvegarde quotidienne de toute la base : pg_dump compressé, chiffré AES-256 (phrase du serveur), empreinte SHA-256,
# copie sur un second support (DOSSIER_COPIE : disque externe, NAS), rotation, inscription au journal des sauvegardes
# de chaque établissement (et donc au registre d'intégrité).
set -euo pipefail
CONF="${1:-/opt/gravity-sante/etc/sauvegarde.env}"; set -a; . "$CONF"; set +a
: "${CONSERVATION_JOURS:=14}"
mkdir -p "$DOSSIER_SAUVEGARDES"
f="$DOSSIER_SAUVEGARDES/gravity-$(date -u +%Y%m%d-%H%M%S).dump.enc"
pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -Fc -Z 6 "$BASE" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$PHRASE" -out "$f"
sha=$(sha256sum "$f" | cut -d' ' -f1); taille=$(stat -c %s "$f")
echo "$sha  $(basename "$f")" > "$f.sha256"
if [ -n "${DOSSIER_COPIE:-}" ] && [ -d "$DOSSIER_COPIE" ]; then cp "$f" "$f.sha256" "$DOSSIER_COPIE/"; copie="copie sur $DOSSIER_COPIE"; else copie="aucune copie externe configurée"; fi
find "$DOSSIER_SAUVEGARDES" -name 'gravity-*.dump.enc*' -mtime +"$CONSERVATION_JOURS" -delete
lignes=$(psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$BASE" -qAt -c "select coalesce(sum(n_live_tup),0)::bigint from pg_stat_user_tables")
psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$BASE" -q -c "insert into backup_runs(clinic_id, kind, ok, total_rows, sha256, size_bytes, backup_created_at, note)
  select id, 'sauvegarde', true, least($lignes, 2147483647), '$sha', $taille, now(), 'Sauvegarde automatique du serveur ($copie)' from clinics" >/dev/null
echo "Sauvegarde : $f ($((taille / 1024)) Ko, SHA-256 ${sha:0:16}…, $copie)"
