#!/usr/bin/env bash
# Tâches planifiées (équivalent des « crons » de l'hébergement en ligne) : appelle les routes internes de l'application.
#   taches.sh horaires | quotidiennes
set -euo pipefail
set -a; . "${CONF:-/opt/gravity-sante/etc/taches.env}"; set +a
appel() { curl -fsS -m 120 -H "Authorization: Bearer $CRON_SECRET" "http://127.0.0.1:$PORT_APP$1" >/dev/null && echo "ok $1" || echo "ÉCHEC $1 (nouvel essai au prochain passage)"; }
case "${1:-}" in
  horaires) appel "/api/hie" ;;                                   # file des échanges nationaux (repart dès le retour d'Internet)
  quotidiennes) appel "/api/sante?source=cron"; appel "/api/rappels"; appel "/api/registre"; appel "/api/sauvegarde"
                if [ "$(date +%d)" = "05" ]; then appel "/api/dhis2"; fi ;;
  *) echo "usage : taches.sh horaires|quotidiennes"; exit 1 ;;
esac
