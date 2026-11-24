#!/usr/bin/env bash
# =====================================================================================================
#  Gravity Santé — installation sur un serveur de l'hôpital ou du datacenter national (Ubuntu 22.04/24.04)
#  Toutes les données restent sur ce serveur. L'application fonctionne sur le réseau local sans Internet.
#
#  Usage :  sudo ./installer.sh [fichier de configuration]      (par défaut : ./gravity.conf)
#  Le fichier de configuration est décrit dans gravity.conf.exemple.
# =====================================================================================================
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
SOURCES="$(cd "$ICI/../.." && pwd)"
CONF="${1:-$ICI/gravity.conf}"
[ -f "$CONF" ] || { echo "Fichier de configuration introuvable : $CONF (copiez gravity.conf.exemple)"; exit 1; }
set -a; . "$CONF"; set +a

: "${PREFIX:=/opt/gravity-sante}" "${URL_PUBLIQUE:?URL_PUBLIQUE obligatoire (ex. https://sih.hopital.sn)}"
: "${PGHOST:=/var/run/postgresql}" "${PGPORT:=5432}" "${PGSUPERUSER:=postgres}" "${BASE:=gravity}"
: "${PORT_APP:=3000}" "${PORT_REST:=3001}" "${PORT_AUTH:=9999}" "${PORT_PASSERELLE:=8080}"
: "${SANS_SYSTEMD:=0}" "${SANS_APT:=0}" "${SOURCES_BINAIRES:=}"
: "${VERSION_POSTGREST:=v12.2.3}" "${VERSION_AUTH:=v2.169.0}"
: "${DOSSIER_SAUVEGARDES:=/var/backups/gravity-sante}" "${DOSSIER_COPIE:=}"
etape() { printf '\n\033[1;32m▶ %s\033[0m\n' "$*"; }
psql_su() { if [ "$(id -un)" = "$PGSUPERUSER" ]; then psql -h "$PGHOST" -p "$PGPORT" "$@"; else su "$PGSUPERUSER" -s /bin/bash -c "psql -h '$PGHOST' -p '$PGPORT' $(printf '%q ' "$@")"; fi; }

etape "1/9 Prérequis"
if [ "$SANS_APT" != "1" ]; then
  apt-get update -qq
  apt-get install -y -qq postgresql postgresql-contrib curl openssl ca-certificates >/dev/null
  command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null; apt-get install -y -qq nodejs >/dev/null; }
fi
for c in node npm psql pg_dump openssl; do command -v $c >/dev/null || { echo "Commande manquante : $c"; exit 1; }; done
mkdir -p "$PREFIX"/{bin,app,etc,journaux} "$DOSSIER_SAUVEGARDES"

etape "2/9 Secrets (générés une seule fois, conservés dans $PREFIX/etc/secrets.env, lecture root uniquement)"
if [ ! -f "$PREFIX/etc/secrets.env" ]; then node "$ICI/cles.mjs" > "$PREFIX/etc/secrets.env"; chmod 600 "$PREFIX/etc/secrets.env"; fi
set -a; . "$PREFIX/etc/secrets.env"; set +a
[ -f "$PREFIX/etc/sauvegarde.phrase" ] || openssl rand -base64 33 > "$PREFIX/etc/sauvegarde.phrase"
# la sauvegarde tourne sous le compte système de PostgreSQL : il lit la phrase, personne d'autre
chown "root:$PGSUPERUSER" "$PREFIX/etc/sauvegarde.phrase"; chmod 640 "$PREFIX/etc/sauvegarde.phrase"
chown "$PGSUPERUSER" "$DOSSIER_SAUVEGARDES"; chmod 750 "$DOSSIER_SAUVEGARDES"

etape "3/9 Base de données « $BASE »"
psql_su -d postgres -qAt -c "select 1 from pg_database where datname = '$BASE'" | grep -q 1 || psql_su -d postgres -q -c "create database $BASE"
psql_su -d "$BASE" -q -v ON_ERROR_STOP=1 -v mdp_authenticator="$MDP_AUTHENTICATOR" -v mdp_auth="$MDP_AUTH" -f "$ICI/sql/00-roles.sql" 2>&1 | grep -v NOTICE || true

etape "4/9 Services d'API (PostgREST $VERSION_POSTGREST, GoTrue $VERSION_AUTH)"
if [ -n "$SOURCES_BINAIRES" ]; then
  cp "$SOURCES_BINAIRES/postgrest" "$SOURCES_BINAIRES/auth" "$PREFIX/bin/"; rm -rf "$PREFIX/bin/migrations"; cp -r "$SOURCES_BINAIRES/migrations" "$PREFIX/bin/"
else
  t=$(mktemp -d)
  curl -fsSL "https://github.com/PostgREST/postgrest/releases/download/$VERSION_POSTGREST/postgrest-$VERSION_POSTGREST-linux-static-x64.tar.xz" | tar -xJ -C "$t"
  curl -fsSL "https://github.com/supabase/auth/releases/download/$VERSION_AUTH/auth-$VERSION_AUTH-x86.tar.gz" | tar -xz -C "$t"
  cp "$t/postgrest" "$t/auth" "$PREFIX/bin/"; rm -rf "$PREFIX/bin/migrations"; cp -r "$t/migrations" "$PREFIX/bin/"; rm -rf "$t"
fi
chmod +x "$PREFIX/bin/postgrest" "$PREFIX/bin/auth"
PGURI_HOST=$([ "${PGHOST:0:1}" = "/" ] && echo "localhost" || echo "$PGHOST")
cat > "$PREFIX/etc/postgrest.conf" <<CONF
db-uri = "postgres://authenticator:$MDP_AUTHENTICATOR@$PGURI_HOST:$PGPORT/$BASE"
db-schemas = "public"
db-anon-role = "anon"
db-pool = 20
jwt-secret = "$JWT_SECRET"
server-host = "127.0.0.1"
server-port = $PORT_REST
CONF
cat > "$PREFIX/etc/auth.env" <<CONF
GOTRUE_DB_DRIVER=postgres
DATABASE_URL=postgres://supabase_auth_admin:$MDP_AUTH@$PGURI_HOST:$PGPORT/$BASE?search_path=auth
GOTRUE_DB_NAMESPACE=auth
GOTRUE_DB_MIGRATIONS_PATH=$PREFIX/bin/migrations
GOTRUE_JWT_SECRET=$JWT_SECRET
GOTRUE_JWT_EXP=3600
GOTRUE_JWT_AUD=authenticated
GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated
GOTRUE_JWT_ADMIN_ROLES=service_role
GOTRUE_SITE_URL=$URL_PUBLIQUE
API_EXTERNAL_URL=$URL_PUBLIQUE/auth/v1
GOTRUE_API_HOST=127.0.0.1
PORT=$PORT_AUTH
GOTRUE_DISABLE_SIGNUP=true
GOTRUE_MAILER_AUTOCONFIRM=true
GOTRUE_EXTERNAL_EMAIL_ENABLED=true
GOTRUE_MFA_TOTP_ENROLL_ENABLED=true
GOTRUE_MFA_TOTP_VERIFY_ENABLED=true
GOTRUE_LOG_LEVEL=warn
CONF
chmod 600 "$PREFIX/etc/postgrest.conf" "$PREFIX/etc/auth.env"

etape "5/9 Tables des comptes (GoTrue crée son schéma au premier démarrage)"
( cd "$PREFIX/bin" && set -a && . "$PREFIX/etc/auth.env" && set +a && timeout 40 ./auth migrate >/dev/null 2>&1 ) || ( cd "$PREFIX/bin" && set -a && . "$PREFIX/etc/auth.env" && set +a && (./auth serve > "$PREFIX/journaux/auth-init.log" 2>&1 & echo $! > /tmp/gs-auth.pid); sleep 12; kill "$(cat /tmp/gs-auth.pid)" 2>/dev/null || true )
psql_su -d "$BASE" -qAt -c "select count(*) from information_schema.tables where table_schema='auth' and table_name='users'" | grep -q 1 || { echo "Échec : schéma des comptes non créé (voir $PREFIX/journaux)"; exit 1; }

etape "6/9 Migrations de l'application"
cp "$ICI/migrer.sh" "$PREFIX/bin/"
if [ "$(id -un)" = "$PGSUPERUSER" ]; then PGHOST="$PGHOST" PGPORT="$PGPORT" PGDATABASE="$BASE" "$PREFIX/bin/migrer.sh" "$SOURCES/supabase/migrations"
else su "$PGSUPERUSER" -s /bin/bash -c "PGHOST='$PGHOST' PGPORT='$PGPORT' PGDATABASE='$BASE' '$PREFIX/bin/migrer.sh' '$SOURCES/supabase/migrations'"; fi
psql_su -d "$BASE" -q -c "grant usage on schema gravity_meta to service_role; update platform_settings set registration_open = false;"

etape "7/9 Construction de l'application"
cat > "$PREFIX/etc/app.env" <<CONF
NODE_ENV=production
PORT=$PORT_APP
HOSTNAME=127.0.0.1
NEXT_PUBLIC_SUPABASE_URL=$URL_PUBLIQUE
NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=$SERVICE_KEY
CRON_SECRET=$CRON_SECRET
NEXT_PUBLIC_SITE_URL=$URL_PUBLIQUE
GRAVITY_ENVIRONNEMENT=${ENVIRONNEMENT:-production}
${VARIABLES_SUPPLEMENTAIRES:-}
CONF
chmod 600 "$PREFIX/etc/app.env"
if [ -z "${APPLICATION_CONSTRUITE:-}" ]; then
  ( cd "$SOURCES" && set -a && . "$PREFIX/etc/app.env" && set +a && export GRAVITY_STANDALONE=1 NODE_ENV=production && npm ci --include=dev --no-audit --no-fund --loglevel=error && npx next build >/dev/null )
  APPLICATION_CONSTRUITE="$SOURCES/.next/standalone"
fi
rm -rf "$PREFIX/app" && mkdir -p "$PREFIX/app"
cp -r "$APPLICATION_CONSTRUITE/." "$PREFIX/app/"
mkdir -p "$PREFIX/app/.next" && cp -r "$SOURCES/.next/static" "$PREFIX/app/.next/static" && cp -r "$SOURCES/public" "$PREFIX/app/public"
cp "$ICI/passerelle.mjs" "$ICI/sauvegarde.sh" "$ICI/restaurer.sh" "$ICI/taches.sh" "$ICI/amorcer.mjs" "$PREFIX/bin/"
chmod +x "$PREFIX/bin/"*.sh
cat > "$PREFIX/etc/passerelle.env" <<CONF
PORT_APP=$PORT_APP
PORT_REST=$PORT_REST
PORT_AUTH=$PORT_AUTH
PORT_PASSERELLE=$PORT_PASSERELLE
PASSERELLE_CERT=${PASSERELLE_CERT:-}
PASSERELLE_CLE=${PASSERELLE_CLE:-}
CONF
cat > "$PREFIX/etc/sauvegarde.env" <<CONF
PGHOST=$PGHOST
PGPORT=$PGPORT
PGUSER=$PGSUPERUSER
BASE=$BASE
DOSSIER_SAUVEGARDES=$DOSSIER_SAUVEGARDES
DOSSIER_COPIE=$DOSSIER_COPIE
PHRASE=$PREFIX/etc/sauvegarde.phrase
CONSERVATION_JOURS=${CONSERVATION_JOURS:-14}
CONF
cat > "$PREFIX/etc/taches.env" <<CONF
PORT_APP=$PORT_APP
CRON_SECRET=$CRON_SECRET
CONF

etape "8/9 Services et tâches planifiées"
if [ "$SANS_SYSTEMD" = "1" ]; then
  cat > "$PREFIX/bin/demarrer.sh" <<SH
#!/usr/bin/env bash
cd "$PREFIX/bin"
(set -a; . "$PREFIX/etc/auth.env"; set +a; nohup ./auth serve > "$PREFIX/journaux/auth.log" 2>&1 & echo \$! > "$PREFIX/journaux/auth.pid")
(nohup ./postgrest "$PREFIX/etc/postgrest.conf" > "$PREFIX/journaux/postgrest.log" 2>&1 & echo \$! > "$PREFIX/journaux/postgrest.pid")
(cd "$PREFIX/app" && set -a && . "$PREFIX/etc/app.env" && set +a && nohup node server.js > "$PREFIX/journaux/app.log" 2>&1 & echo \$! > "$PREFIX/journaux/app.pid")
(set -a; . "$PREFIX/etc/passerelle.env"; set +a; nohup node passerelle.mjs > "$PREFIX/journaux/passerelle.log" 2>&1 & echo \$! > "$PREFIX/journaux/passerelle.pid")
SH
  cat > "$PREFIX/bin/arreter.sh" <<SH
#!/usr/bin/env bash
for s in passerelle app postgrest auth; do [ -f "$PREFIX/journaux/\$s.pid" ] && kill "\$(cat "$PREFIX/journaux/\$s.pid")" 2>/dev/null; rm -f "$PREFIX/journaux/\$s.pid"; done; true
SH
  chmod +x "$PREFIX/bin/demarrer.sh" "$PREFIX/bin/arreter.sh"
  "$PREFIX/bin/arreter.sh"; "$PREFIX/bin/demarrer.sh"
else
  id gravity >/dev/null 2>&1 || useradd --system --home "$PREFIX" --shell /usr/sbin/nologin gravity
  chown -R gravity:gravity "$PREFIX/app" "$PREFIX/journaux"; chgrp gravity "$PREFIX/etc"/*.env "$PREFIX/etc/postgrest.conf"; chmod 640 "$PREFIX/etc"/*.env "$PREFIX/etc/postgrest.conf"
  for f in "$ICI"/systemd/*; do sed -e "s#@PREFIX@#$PREFIX#g" "$f" > "/etc/systemd/system/$(basename "$f")"; done
  systemctl daemon-reload
  systemctl enable --now gravity-auth gravity-postgrest gravity-app gravity-passerelle >/dev/null
  systemctl enable --now gravity-sauvegarde.timer gravity-taches-quotidiennes.timer gravity-taches-horaires.timer >/dev/null
fi
for i in $(seq 1 40); do curl -fsS "http://127.0.0.1:$PORT_PASSERELLE/api/sante" >/dev/null 2>&1 && break; sleep 2; done

etape "9/9 Premier accès"
( set -a; . "$PREFIX/etc/secrets.env"; set +a; PASSERELLE="http://127.0.0.1:$PORT_PASSERELLE" URL_PUBLIQUE="$URL_PUBLIQUE" \
  ETABLISSEMENT="${ETABLISSEMENT:-}" ADMIN_NOM="${ADMIN_NOM:-}" ADMIN_EMAIL="${ADMIN_EMAIL:-}" OPERATEUR_EMAIL="${OPERATEUR_EMAIL:-}" node "$PREFIX/bin/amorcer.mjs" )
echo
echo "Installation terminée. Adresse : $URL_PUBLIQUE"
echo "Phrase de chiffrement des sauvegardes : $PREFIX/etc/sauvegarde.phrase — à recopier sous pli scellé, hors du serveur."
