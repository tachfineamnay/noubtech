#!/usr/bin/env bash
set -euo pipefail

# Test de restauration isolé dans une base temporaire (aucun impact sur la base active).
DUMP_FILE="${1:-}"
if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: DATABASE_URL=... $0 <fichier.dump>" >&2
  exit 1
fi
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERREUR: DATABASE_URL (admin PostgreSQL) doit être définie." >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  (cd "$(dirname "${DUMP_FILE}")" && sha256sum -c "$(basename "${DUMP_FILE}").sha256")
fi

TMP_DB="noubtech_restore_test_$(date -u +%s)"
trap 'psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${TMP_DB}\";" >/dev/null 2>&1 || true' EXIT

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${TMP_DB}\";"
# libpq : `dbname` en paramètre remplace la base de l'URL et conserve sslmode, etc.
SEP="?"; [[ "${DATABASE_URL}" == *\?* ]] && SEP="&"
RESTORE_URL="${DATABASE_URL}${SEP}dbname=${TMP_DB}"
pg_restore --exit-on-error --no-owner --no-privileges --dbname="${RESTORE_URL}" "${DUMP_FILE}"

MIGRATIONS="$(psql "${RESTORE_URL}" -Atc "SELECT count(*) FROM schema_migrations;")"
TABLES_RLS="$(psql "${RESTORE_URL}" -Atc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity;")"
SANS_RLS="$(psql "${RESTORE_URL}" -Atc "SELECT string_agg(c.relname, ', ') FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'shop_id' WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND NOT c.relrowsecurity AND c.relname NOT LIKE '%\_archive';")"
if (( MIGRATIONS == 0 || TABLES_RLS == 0 )) || [[ -n "${SANS_RLS}" ]]; then
  echo "ERREUR: restauration incomplète · migrations=${MIGRATIONS} · tables_rls=${TABLES_RLS} · sans RLS: ${SANS_RLS:-aucune}" >&2
  exit 1
fi
echo "Restauration vérifiée sur ${TMP_DB} · migrations=${MIGRATIONS} · tables_rls=${TABLES_RLS}"
