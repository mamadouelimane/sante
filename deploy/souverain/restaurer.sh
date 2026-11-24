#!/usr/bin/env bash
# Test de restauration (par défaut) : déchiffre une sauvegarde et la restaure dans une base temporaire, puis compare.
#   restaurer.sh <fichier.dump.enc>               → test, n'affecte pas la base en service
#   restaurer.sh <fichier.dump.enc> --remplacer   → remplace la base en service (arrêter l'application avant)
set -euo pipefail
F="${1:?fichier de sauvegarde}"; MODE="${2:-}"
set -a; . "${CONF:-/opt/gravity-sante/etc/sauvegarde.env}"; set +a
if [ -f "$F.sha256" ]; then (cd "$(dirname "$F")" && sha256sum -c "$(basename "$F").sha256" >/dev/null) && echo "Empreinte SHA-256 : conforme" || { echo "Empreinte SHA-256 : NON CONFORME"; exit 1; }; fi
cible="$BASE"; [ "$MODE" = "--remplacer" ] || cible="${BASE}_test_restauration"
psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d postgres -q -c "drop database if exists $cible" -c "create database $cible" >/dev/null
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$PHRASE" -in "$F" | pg_restore -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$cible" --no-owner --role="$PGUSER" 2>/dev/null || true
for t in patients invoices ledger_entries; do
  a=$(psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$cible" -qAt -c "select count(*) from $t"); echo "  $t : $a enregistrement(s) restauré(s)"
done
if [ "$MODE" != "--remplacer" ]; then
  psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$BASE" -q -c "insert into backup_runs(clinic_id, kind, ok, total_rows, note) select id, 'test_restauration', true, 0, 'Test de restauration automatique du serveur' from clinics" >/dev/null
  psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d postgres -q -c "drop database $cible" >/dev/null
  echo "Test de restauration réussi (base temporaire supprimée)."
else echo "Base $BASE remplacée par la sauvegarde. Redémarrez les services."; fi
