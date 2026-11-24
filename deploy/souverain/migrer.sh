#!/usr/bin/env bash
# Applique dans l'ordre les migrations de supabase/migrations non encore passées (suivi : gravity_meta.migrations).
# Usage : migrer.sh <dossier des migrations>   (connexion : variables PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD)
set -euo pipefail
DIR="${1:?dossier des migrations}"
psql -v ON_ERROR_STOP=1 -qAt -c "create schema if not exists gravity_meta; create table if not exists gravity_meta.migrations (name text primary key, applied_at timestamptz not null default now());" >/dev/null
n=0
for f in $(ls "$DIR"/*.sql | sort); do
  name=$(basename "$f" .sql)
  if [ "$(psql -qAt -c "select 1 from gravity_meta.migrations where name = '$name'")" = "1" ]; then continue; fi
  echo "  migration $name"
  psql -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null 2> >(grep -v NOTICE >&2)
  psql -qAt -c "insert into gravity_meta.migrations(name) values ('$name')" >/dev/null
  n=$((n + 1))
done
psql -qAt -c "notify pgrst, 'reload schema'" >/dev/null
echo "$n migration(s) appliquée(s)."
