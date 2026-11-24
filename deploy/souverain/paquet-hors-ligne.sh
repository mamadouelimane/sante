#!/usr/bin/env bash
# Prépare, sur un poste connecté, un paquet complet à installer sur un serveur SANS Internet :
# sources, dépendances (node_modules), binaires PostgREST et GoTrue avec leurs migrations.
#   ./paquet-hors-ligne.sh   →   gravity-sante-hors-ligne-AAAAMMJJ.tar.gz
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"; SRC="$(cd "$ICI/../.." && pwd)"
: "${VERSION_POSTGREST:=v12.2.3}" "${VERSION_AUTH:=v2.169.0}"
t=$(mktemp -d); mkdir -p "$t/gravity-sante" "$t/binaires"
tar --exclude=.git --exclude=.next -C "$SRC" -cf - . | tar -xf - -C "$t/gravity-sante"
( cd "$t/gravity-sante" && npm ci --include=dev --no-audit --no-fund --loglevel=error )
curl -fsSL "https://github.com/PostgREST/postgrest/releases/download/$VERSION_POSTGREST/postgrest-$VERSION_POSTGREST-linux-static-x64.tar.xz" | tar -xJ -C "$t/binaires"
curl -fsSL "https://github.com/supabase/auth/releases/download/$VERSION_AUTH/auth-$VERSION_AUTH-x86.tar.gz" | tar -xz -C "$t/binaires"
out="$PWD/gravity-sante-hors-ligne-$(date +%Y%m%d).tar.gz"
tar -C "$t" -czf "$out" gravity-sante binaires; rm -rf "$t"
echo "Paquet prêt : $out"
echo "Sur le serveur : tar xzf …, puis dans gravity.conf : SOURCES_BINAIRES=<chemin>/binaires et SANS_APT=1 (Node 22 et PostgreSQL 16 préinstallés)."
