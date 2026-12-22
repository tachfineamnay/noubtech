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
  sha256sum -c "${DUMP_FILE}.sha256"
fi

TMP_DB="noubtech_restore_test_$(date -u +%s)"
trap 'psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"${TMP_DB}\";" >/dev/null 2>&1 || true' EXIT

psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"${TMP_DB}\";"
RESTORE_URL="${DATABASE_URL%/*}/${TMP_DB}"
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${RESTORE_URL}" "${DUMP_FILE}"

MIGRATIONS="$(psql "${RESTORE_URL}" -Atc "SELECT count(*) FROM schema_migrations;")"
TABLES_RLS="$(psql "${RESTORE_URL}" -Atc "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname='public' AND c.relrowsecurity;")"
echo "Restauration vérifiée sur ${TMP_DB} · migrations=${MIGRATIONS} · tables_rls=${TABLES_RLS}"
