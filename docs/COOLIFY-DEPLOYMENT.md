# Déploiement Docker & Coolify — Noubtech

Staging exécuté le 26/12/2026 sur Coolify avec `compose.coolify.yml`. La production n’est pas déployée.

## 1. Architecture des services (`compose.yml`)

- **`db`** (`postgres:17-alpine`) : réseau privé `backend` (`internal: true`), aucun port exposé vers Internet. Volume persistant `postgres`.
- **`migrate`** : exécute `node build/migrate.js` une seule fois avec verrou consultatif PostgreSQL (`pg_advisory_xact_lock`).
- **`app`** (`RUN_JOBS=0`) : API HTTP + SPA Vite compilée (`dist/`), santé via `/api/health/ready`.
- **`worker`** (`node build/worker.js`) : consommateur `ticket_outbox`, cascade notifications, maintenance, reprise des baux expirés. Relié à `frontend` pour joindre les fournisseurs. Healthcheck : dernier cycle réussi il y a moins de 10 minutes. Docker signale un worker `unhealthy` mais ne le redémarre pas : brancher une alerte dessus.
- **`caddy`** (`caddy:2-alpine`) : HTTPS automatique, en-têtes de sécurité, logs JSON expurgés (`Cookie`, `Authorization`, `X-Noubtech-Signature`, jetons des liens, y compris dans les erreurs).

**Deux fichiers :** `compose.coolify.yml` pour Coolify, dont le proxy occupe déjà les ports 80/443 ; `compose.yml` (avec Caddy) pour un VPS sans Coolify. Reporter dans les deux tout changement de service ou de variable.

### Services Coolify (`compose.coolify.yml`)

| Service | Rôle | Santé |
| --- | --- | --- |
| `frontend` | Caddy : SPA et relais `/api` (`Caddyfile.frontend`), seul service avec un domaine | page `/` |
| `api` | API HTTP (`RUN_JOBS=0`), non publique | `/api/health/ready` |
| `worker` | notifications et maintenance | cycle réussi < 10 min |
| `migrate` | migrations puis arrêt (code 0) | — |
| `db` | PostgreSQL 17, volume `postgres` | `pg_isready` |
| `backup` | dump au démarrage puis chaque jour, 14 jours, volume `backups` | dump < 25 h |

Coolify relie ces services par un réseau propre à la pile ; aucun port n’est publié sur l’hôte.

### Déployer

1. Nouvelle ressource → dépôt public `tachfineamnay/noubtech`, branche voulue, build pack **Docker Compose**, fichier `/compose.coolify.yml`.
2. Renseigner les variables obligatoires (section 2 ; `NOUBTECH_DOMAIN` est inutile ici), sans les exposer au build. `POSTGRES_PASSWORD` et `APP_DB_PASSWORD` en hexadécimal, car ils entrent dans une URL.
3. Domaine `https://<domaine>` sur le service `frontend` seulement. `APP_URL` vaut la même origine.
4. Déployer.
5. Garder désactivés les journaux d’accès du proxy Coolify : ils contiendraient les jetons des liens clients, que seuls nos fichiers Caddy masquent.

### OTP de staging

La production refuse de démarrer sans fournisseur OTP. Sur le staging seulement, `scripts/staging-otp-sink.Dockerfile` (application Coolify distincte, port 8080, variable `OTP_HTTP_TOKEN`) accepte les codes et les écrit dans ses journaux : `OTP_HTTP_URL=https://<domaine-du-recepteur>/otp`. Numéros fictifs uniquement. Ne jamais le déployer en production.

## 2. Variables d’environnement requises (Coolify Secrets)

| Variable | Rôle | Exigence production |
| --- | --- | --- |
| `NOUBTECH_DOMAIN` | Domaine HTTPS public | Obligatoire |
| `APP_URL` | Origine exacte (`https://...`) | HTTPS obligatoire |
| `POSTGRES_PASSWORD` | Mot de passe du propriétaire `noubtech` (service `migrate` seul) | Fort, aléatoire |
| `APP_DB_PASSWORD` | Mot de passe du rôle `noubtech_app` (`app`, `worker`) | Fort, aléatoire, distinct |
| `DATABASE_URL` / `MIGRATE_DATABASE_URL` | Connexion applicative / propriétaire | Fournies par `compose.yml` ; à définir hors Compose |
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
2. Déployer comme indiqué en section 1.
3. Vérifier :
   - `GET https://staging.<domaine>/api/health/live` → `200 {"status":"ok"}`
   - `GET https://staging.<domaine>/api/health/ready` → `200 {"status":"ready","db":"ok","migrations":24}`
   - Vérifier que le webhook sans signature retourne `401` (ou `503` si désactivé).
   - Lancer `npx playwright test` (avec Chromium) contre `staging.<domaine>`.

## 4. Sauvegarde, test de restauration et rollback

**Sur Coolify** (service `backup`, depuis le VPS) :

```bash
bk=$(docker ps -q --filter name=backup-<uuid-application>)
docker exec $bk bash /scripts/backup-db.sh
docker exec $bk sh -c 'bash /scripts/restore-test.sh "$(ls -t /backups/noubtech_*.dump | head -1)"'
```

Le volume `backups` est sur le même disque que la base : prévoir une copie chiffrée hors site avant la production. Avant toute migration de données existantes : sauvegarde, puis test de restauration réussi.

**Hors Coolify** (`compose.yml`) :

Le service `backup` (profil `ops`) fournit les outils PostgreSQL 17 et l’accès propriétaire sur le réseau privé ; la RLS bloque `pg_dump` sous `noubtech_app`.

- **Sauvegarde** : `docker compose run --rm backup` écrit `backups/noubtech_<stamp>.dump` et sa somme SHA-256. À planifier chaque jour (cron du VPS ou tâche Coolify), avec une copie chiffrée hors-site. Les secrets, dont `DATA_KEY`, se sauvegardent séparément : sans elle, les téléphones restaurés sont illisibles.
- **Test de restauration isolé** : `docker compose run --rm backup bash /scripts/restore-test.sh /backups/noubtech_<stamp>.dump`. Restaure dans une base temporaire, échoue si la somme, les migrations ou la RLS ne sont pas conformes, puis supprime cette base.
- **Reprise sur un serveur neuf** (volume `postgres` vide, mêmes secrets) :
  1. `docker compose run --rm backup bash -c 'pg_restore --exit-on-error --no-owner --no-privileges --dbname="$DATABASE_URL" /backups/noubtech_<stamp>.dump'`
  2. `docker compose up -d --build --wait` : `migrate` recrée `noubtech_app` et ses droits.
- **Rollback applicatif** : redéployer le tag précédent via `NOUBTECH_IMAGE_TAG=<sha-précédent> docker compose up -d app worker`. Les migrations `001`–`012` sont additives et idempotentes.

## 5. Rôle PostgreSQL non-superuser (RLS runtime)

`migrate` est le seul service connecté en propriétaire. À chaque exécution, il crée au besoin `noubtech_app` (`NOSUPERUSER NOBYPASSRLS`), lui accorde les droits DML sur les tables du schéma (`server/sql/app_role.sql`) et applique `APP_DB_PASSWORD`. `app` et `worker` se connectent sous ce rôle.

- **Mise à jour d’une installation existante** : ajouter `APP_DB_PASSWORD`, puis `docker compose up -d --build`. Aucune donnée n’est modifiée.
- **Contexte commerce** : `shopBySlug`, `access` et `withTenant` posent `app.shop_id` pour la transaction courante. Une lecture d’une table tenant hors transaction renvoie 0 ligne.
- **Bypass** : `bypassRls` couvre le worker, `/admin`, la recherche d’un envoi par webhook, l’acceptation d’une invitation et la liste des commerces d’un compte. Le contexte commerce le referme dès que le commerce est connu.
- **Limite** : `shops`, `pro_users`, `sessions`, `otp_challenges` et `rate_windows` n’ont pas de policy ; leur accès dépend des requêtes de l’application.
- **Retour arrière** : une image antérieure ne pose pas de contexte et ne fonctionne pas sous `noubtech_app`. Redéployer aussi l’ancien `compose.yml`.
