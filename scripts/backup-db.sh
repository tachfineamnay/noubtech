#!/usr/bin/env bash
set -euo pipefail
umask 077

# Sauvegarde PostgreSQL expurgée (aucun mot de passe en argument).
BACKUP_DIR="${BACKUP_DIR:-./backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="${BACKUP_DIR}/noubtech_${STAMP}.dump"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERREUR: DATABASE_URL doit être définie." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
pg_dump --format=custom --no-owner --no-privileges --file="${TARGET}" "${DATABASE_URL}"
# Nom relatif : la somme reste vérifiable après copie du dump ailleurs.
(cd "${BACKUP_DIR}" && sha256sum "${TARGET##*/}" > "${TARGET##*/}.sha256")
echo "Sauvegarde créée: ${TARGET}"
