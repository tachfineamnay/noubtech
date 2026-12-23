# Déploiement Docker & Coolify — Noubtech V1

Ce guide documente le déploiement reproductible **staging** et **production** (non exécuté depuis cet environnement isolé sans accès VPS/Coolify).

## 1. Architecture des services (`compose.yml`)

- **`db`** (`postgres:17-alpine`) : réseau privé `backend` (`internal: true`), aucun port exposé vers Internet. Volume persistant `postgres`.
- **`migrate`** : exécute `node build/migrate.js` une seule fois avec verrou consultatif PostgreSQL (`pg_advisory_xact_lock`).
- **`app`** (`RUN_JOBS=0`) : API HTTP + SPA Vite compilée (`dist/`), santé via `/api/health/ready`.
- **`worker`** (`node build/worker.js`) : consommateur `ticket_outbox`, cascade notifications, maintenance, reprise des baux expirés.
- **`caddy`** (`caddy:2-alpine`) : HTTPS automatique, en-têtes de sécurité, logs JSON expurgés (`Cookie`, `Authorization`, `X-Noubtech-Signature`, `/t|r|invitation/[REDACTED]`).

## 2. Variables d’environnement requises (Coolify Secrets)

| Variable | Rôle | Exigence production |
| --- | --- | --- |
| `NOUBTECH_DOMAIN` | Domaine HTTPS public | Obligatoire |
| `APP_URL` | Origine exacte (`https://...`) | HTTPS obligatoire |
| `POSTGRES_PASSWORD` | Mot de passe DB | Fort, aléatoire |
| `DATABASE_URL` | Connexion PostgreSQL (rôle applicatif dédié sans superuser recommandé) | Obligatoire |
| `APP_SECRET` | Signature sessions/HMAC/CSRF | ≥ 32 chars, ≥ 12 uniques |
| `DATA_KEY` | Chiffrement AES-256-GCM PII (téléphones, codes) | 64 hex, ≥ 12 uniques |
| `ADMIN_PHONES` | Numéros admin (E.164 séparés par `,`) | Obligatoire |
| `OTP_HTTP_URL` / `OTP_HTTP_TOKEN` | Fournisseur OTP | HTTPS + jeton obligatoires |
| `SMS_HTTP_URL` / `SMS_HTTP_TOKEN` | Fournisseur SMS | HTTPS + jeton (sinon `BLOCKED`) |
| `WA_HTTP_URL` / `WA_HTTP_TOKEN` | API WhatsApp officielle | HTTPS + jeton (sinon `BLOCKED`) |
| `PUSH_HTTP_URL` / `PUSH_HTTP_TOKEN` | Fournisseur Web Push | HTTPS + jeton (sinon `BLOCKED`) |
| `WEBHOOK_SECRET` | Vérification HMAC webhooks | ≥ 24 chars, ≥ 12 uniques |

## 3. Staging isolé & smoke tests

1. Créer un projet staging séparé dans Coolify avec sa propre base `postgres`, son propre domaine `staging.<domaine>` et ses propres secrets.
2. Déployer avec `docker compose -f compose.yml up -d --build`.
3. Vérifier :
   - `GET https://staging.<domaine>/api/health/live` → `200 {"status":"ok"}`
   - `GET https://staging.<domaine>/api/health/ready` → `200 {"status":"ready","db":"ok","migrations":12}`
   - Vérifier que le webhook sans signature retourne `401` (ou `503` si désactivé).
   - Lancer `npx playwright test` (avec Chromium) contre `staging.<domaine>`.

## 4. Sauvegarde, test de restauration et rollback

- **Sauvegarde quotidienne** : `DATABASE_URL=... ./scripts/backup-db.sh` (produit `.dump` + `.sha256`). Conserver une copie chiffrée hors-site.
- **Test de restauration isolé** : `DATABASE_URL=... ./scripts/restore-test.sh ./backups/noubtech_<stamp>.dump` (vérifie SHA-256, `schema_migrations`, nombre de tables RLS actives, puis supprime la base temporaire).
- **Rollback applicatif** : redéployer le tag précédent via `NOUBTECH_IMAGE_TAG=<sha-précédent> docker compose up -d app worker`. Les migrations `001`–`012` sont additives et idempotentes.

## 5. Rôle PostgreSQL non-superuser (RLS runtime)

En production, après la première migration exécutée par le rôle propriétaire, créer un rôle applicatif dédié `noubtech_app` (`NOSUPERUSER NOBYPASSRLS`) avec droits DML uniquement, et pointer `app` et `worker` sur ce rôle.
