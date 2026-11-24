#!/usr/bin/env bash
# Mise à jour d'un serveur : sauvegarde préalable, nouvelles migrations, reconstruction, redémarrage.
#   sudo ./mise-a-jour.sh [gravity.conf]   (à lancer depuis la nouvelle version des sources)
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; CONF="${1:-$ICI/gravity.conf}"
set -a; . "$CONF"; set +a; : "${PREFIX:=/opt/gravity-sante}"
echo "▶ Sauvegarde avant mise à jour"; su postgres -s /bin/bash -c "$PREFIX/bin/sauvegarde.sh $PREFIX/etc/sauvegarde.env"
exec "$ICI/installer.sh" "$CONF"
