# Certification Noubtech V1 — Mission P07

Date : `2026-12-22`
Base commit avant P07 : `11e6fed863959406b2f8e31cc20f38cbf0b05351` (P06)
Environnement d’audit : Node `v22.24.0`, Bun `1.4.5`, PGlite (PostgreSQL embarqué).
**Règle d’honnêteté** : aucun test ignoré silencieusement, aucune certification fictive. Tout gate nécessitant une infrastructure ou des identifiants absents de cet environnement est marqué **`BLOCKED`**.

## 1. Matrice exigences → code → tests → preuves

| Exigence / Scénario | Lots | Code principal | Tests / Vérifications | Statut |
| --- | --- | --- | --- | --- |
| Socle API/DB, migrations idempotentes (12), healthchecks `live`/`ready` | P00, P07 | `server/db.ts`, `server/migrate.ts`, `server/app.ts`, `server/sql/001`–`012` | `server/p00.test.ts`, `server/p07.test.ts` (`migrations=12`) | **PASS** (PGlite) / **BLOCKED** (PostgreSQL externe) |
| Isolation multi-tenant RLS fail-closed (19/19 tables avec `shop_id`), FK composites, audit immuable | P00, P01, P06, P07 | `server/sql/007`–`012`, `server/db.ts` (`withTenant`) | `server/p00.test.ts`, `server/p07.test.ts` (19/19 RLS vérifié) | **PASS** (schéma & PGlite) / **BLOCKED** (rôle `noubtech_app` sur PG prod) |
| RBAC staff, invitations vérifiées, anti-IDOR inter-commerces (T13–T14) | P00, P07 | `server/auth.ts`, `server/team.ts`, `server/commerce.ts`, `server/routes.ts` | `server/auth.test.ts`, `server/p00.test.ts`, `server/p07.test.ts` | **PASS** |
| Ticket universel : états canoniques, présence, versionnement optimiste, `ticket_events` append-only, `ticket_outbox`, liens expirables/révocables | P01 | `shared/templates.ts`, `server/tickets.ts`, `server/sql/008` | `server/p01.test.ts` | **PASS** |
| Nouba Daba + Men be3d, capacité, FIFO, créneaux protégés, retards/absences, ETA honnête, SSE + fallback (T01–T09) | P02 | `server/bookings.ts`, `server/estimate.ts`, `server/tickets.ts`, `src/field/live.ts` | `server/estimate.test.ts`, `server/p02.test.ts`, `server/p07.test.ts` (50 créations concurrentes sans 500) | **PASS** (local API/DB) / **BLOCKED** (reconnaissance réseau réelle Chromium) |
| Wajed dépôt direct/post-Nouba, code retrait unique, lockout 5 essais (`429`), dérogation auditée, garde de dépôt (T10–T11) | P03 | `server/tickets.ts`, `server/jobs.ts`, `server/sql/010` | `server/p03.test.ts` | **PASS** |
| Avis Daba autonome & intégré, validation URL Google stricte, entonnoir 5 étapes, QR dédiés, rate-limit `30/h/membre`, sans gating (T12) | P04 | `server/reviews.ts`, `server/reviewRoutes.ts`, `src/field/Review*.tsx`, `server/sql/011` | `server/reviews.test.ts`, `server/p04.test.ts` | **PASS** |
| UX/UI Premium, tokens `#3B38D1`/`#1E1B5E`/`#F43F5E`/`#F4F5FB`/`#E0F2FE`, 8 templates phares PRD, affiches A4 marque blanche & QR, WCAG AA (T17) | P05 | `shared/templates.ts`, `src/field/field.css`, `src/field/Brand.tsx`, `src/field/Owner.tsx` | `server/p05.test.ts` | **PASS** (unit/API/CSS) / **BLOCKED** (capture visuelle Chromium) |
| Notifications durables (`ticket_outbox`), cascade `Web > Push > WhatsApp > SMS`, baux/reprise crash, retries, deadline, webhooks HMAC replay-safe (T15, T19) | P06 | `server/notifications.ts`, `server/providers.ts`, `server/webhooks.ts`, `server/worker.ts`, `server/sql/012` | `server/p06.test.ts` | **PASS** (logique & simulation explicite) / **BLOCKED** (fournisseurs externes réels) |
| Ledger prépayé entier (`topup`, `reserve`, `capture`, `release`, `adjust`), zéro solde négatif, concurrence 10/3 | P06 | `server/ledger.ts`, `server/admin.ts`, `server/sms.ts`, `server/sql/012` | `server/p06.test.ts` | **PASS** |
| Audit dépendances | P07 | `package.json`, `bun.lock` | `bun audit` → **0 vulnérabilité** (296 paquets vérifiés) | **PASS** |
| Audit secrets, XSS, SQLi, PII logs, headers HTTP | P07 | `server/auth.ts`, `server/http.ts`, `server/app.ts`, `Caddyfile` | Grep exhaustif + correctifs P0/P1 + `server/p07.test.ts` | **PASS** |
| Séparation API/worker (`build/index.js` + `build/worker.js`), `Dockerfile` aligné `bun.lock`, `compose.yml` réseau privé, `Caddyfile` logs expurgés | P07 | `Dockerfile`, `compose.yml`, `Caddyfile`, `server/worker.ts`, `server/index.ts` | `build/` vérifié (`worker.js` généré), `tsc --noEmit` OK | **PASS** (fichiers & build) / **BLOCKED** (daemon Docker absent) |
| Sauvegarde & test de restauration isolé | P07 | `scripts/backup-db.sh`, `scripts/restore-test.sh` | Exécutés le 24/12/2026 sur PostgreSQL 17 (Docker local, données de démo) : dump corrompu refusé, reprise sur serveur neuf aux données identiques | **PASS** (local) / **BLOCKED** (VPS) |
| Tests E2E mobile Playwright (`terrain.spec.ts`, `reviews.spec.ts`) | P07 | `tests/*.spec.ts`, `playwright.config.ts` | `chromium` absent du conteneur | **BLOCKED** |
| Déploiement staging isolé Coolify, smoke tests HTTPS, rollback réel | P07 | `docs/COOLIFY-DEPLOYMENT.md` | Aucun accès Coolify / VPS / SSH / DNS / Docker | **BLOCKED** |
| Mise en production | P07 | — | Gates staging, PG réel, fournisseurs HTTPS et autorisation requis | **BLOCKED** |

## 2. Correctifs P0/P1 appliqués durant P07

1. **P0 — `Dockerfile` cassé face au lockfile réel (`bun.lock`)** : passage du stage de build sur `oven/bun:1-alpine` avec `bun install --frozen-lockfile` (et runtime `node:24-alpine` non-root `USER node`).
2. **P1 — Séparation API / worker** : création de `server/worker.ts` (bundlé dans `build/worker.js`), ajout de `RUN_JOBS` dans `server/config.ts` et `server/index.ts`, service `worker` dédié dans `compose.yml`.
3. **P1 — Durcissement conteneurs & réseau** : réseau privé `backend` (`internal: true`) isolant PostgreSQL, `no-new-privileges:true`, `cap_drop: [ALL]`, `stop_grace_period: 15s`, healthcheck `/api/health/ready` sur `app`, rollback via `NOUBTECH_IMAGE_TAG`.
4. **P1 — Logs expurgés & en-têtes** : masquage du téléphone dans le log OTP de dev (`server/auth.ts`), attribut `partitioned: isHttps` sur le cookie HTTPS cross-site, `Caddyfile` expurgeant `Cookie`, `Authorization`, `X-Noubtech-Signature` et les jetons `/t|r|invitation/[REDACTED]`.
5. **P1 — Sauvegarde & restauration** : ajout de `scripts/backup-db.sh`, `scripts/restore-test.sh` et `docs/COOLIFY-DEPLOYMENT.md`.

## 3. Preuves locales exécutées

- `npm test` : **83/83 PASS** (0 échec, 0 ignoré).
- `bun audit` : **0 vulnérabilité** (296 paquets).
- `compile_applet` (Vite + esbuild `index.js`, `worker.js`, `migrate.js`, `seed.js`) : **PASS**.
- `lint_applet` (`tsc --noEmit`) : **PASS**.
- `bash -n scripts/backup-db.sh scripts/restore-test.sh` : **PASS**.

## 4. Risques résiduels avant passage en production

- **Infrastructure externe non vérifiée** : PostgreSQL 17 réel (avec rôle `noubtech_app` non-superuser), build/runtime Docker, Coolify, HTTPS/Caddy, `pg_dump`/`pg_restore` effectifs et smoke tests staging restent à exécuter sur le VPS cible.
- **E2E navigateur mobile** : `tests/terrain.spec.ts` et `tests/reviews.spec.ts` doivent être exécutés avec Chromium contre le staging isolé.
- **Fournisseurs externes** : OTP, SMS, Push et WhatsApp officiel ne sont pas connectés (`BLOCKED`) ; aucun envoi payant réel n’est activé sans identifiants HTTPS et autorisation.
- **Logo bitmap** : `noubtech_logo_indigo.webp` absent du dépôt ; l’emblème vectoriel indigo double-ticket (`NoubtechLogo`) assure le rendu sans image cassée.
