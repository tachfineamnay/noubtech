# Noubtech V1 — Contrat commun et journal d’exécution

## 1. Contexte et audit initial (Lot P00)

Date : 22 décembre 2026.

| Domaine | Constat initial | Statut / Action P00 |
| --- | --- | --- |
| **PRD** | `public/assets/aistudio/Noubtech-Prd_ad12eff2.md` (v0.1, 21 déc. 2026). Pas de dossier `docs/` existant. | Lu intégralement. Contrat commun consolidé ci-dessous. |
| **Git** | Aucun dépôt `.git` présent dans le workspace importé (`fatal: not a git repository`). | `git init` local exécuté pour tracer le commit P00 (aucun remote, aucun push, aucun déploiement public). |
| **Dépendances** | `bun.lock` présent mais aucun `package-lock.json`. `package.json` utilise `npm` scripts. Runtime local Node `v22.24.0` ; `Dockerfile` cible `node:24-alpine` et `COPY package-lock.json`. | Aucun nouveau package ajouté. Écart `package-lock.json` / Node 24 consigné en limite d’infrastructure. |
| **Frontend** | React 19 + TypeScript + Vite 7 + Tailwind 4. Interface terrain reliée à l’API sous `src/field/` (`FieldApp.tsx`, `Login.tsx`, `Onboard.tsx`, `Pro.tsx`, `Public.tsx`, `Team.tsx`, `Owner.tsx`, `Admin.tsx`, `Review*.tsx`). Prototype démo séparé sous `src/App.tsx` (`/demo` en dev avec `VITE_DEMO_MODE=1`). | Réutilisé intégralement, aucune refonte ni faux backend. |
| **API & Auth** | Express 4 + TypeScript (`server/`), Zod 4, Helmet, `libphonenumber-js/max`, `qrcode`. Auth sans mot de passe par téléphone normalisé `+212` + OTP 6 chiffres haché HMAC-SHA256 + cookie `HttpOnly` (session stockée uniquement sous forme d’empreinte `digest`). | Réutilisé. Healthchecks `live`/`ready` ajoutés, contrôle `Origin`/`x-forwarded-host` renforcé sous `TRUST_PROXY=1`, cookies `SameSite=None; Secure` sur HTTPS. |
| **Données & Infra** | PostgreSQL (`pg`) + 6 migrations SQL (`server/sql/001..006.sql`) + repli embarqué `@electric-sql/pglite` (utilisé aussi par `server/testing.ts`). `compose.yml` (`postgres:17-alpine`, `migrate`, `app`, `caddy:2-alpine`), `compose.dev.yml`, `Caddyfile`, `Dockerfile`. | Migration additive `007_p00_rls_audit_health.sql` ajoutée (RLS fail-closed + `actions.meta` + trigger d’immuabilité `UPDATE`). Helper transactionnel `withTenant()` ajouté dans `server/db.ts`. |
| **Fixtures isolées** | `server/testing.ts` (PGlite mémoire ou schéma éphémère `nt_test_<uuid>` si `TEST_DATABASE_URL`) et `server/harness.ts`. Démo séparée dans `server/demo.ts` (désactivée hors `DEMO_MODE=1` et en production). | Réutilisées. Suite `server/p00.test.ts` ajoutée. |

---

## 2. Contrat commun V1

### 2.1 Multi-tenant, site et rôles
- **Tenant (`shop`)** : table `shops` identifiée par `id` (UUID) et `slug` unique. Toutes les tables opérationnelles portent `shop_id` avec clés étrangères composites `(shop_id, id)` pour interdire tout croisement inter-commerces.
- **Site / ressource (`resource`)** : table `resources` (chaise, poste, atelier, salle, guichet). Les employés peuvent être affectés à une ressource précise (`members.resource_id`).
- **Identité & sessions** :
  - `pro_users(id, phone)` — le numéro E.164 (`+212...`) est l’identifiant unique.
  - `otp_challenges` — défi 6 chiffres haché HMAC-SHA256, expiration 5 min, max 5 tentatives, cooldown 30 s.
  - `sessions` — jeton aléatoire 32 octets (`base64url`) jamais stocké en clair (seule l’empreinte `digest` est persistée), validité 14 jours, révocation immédiate à la déconnexion.
- **Rôles d’appartenance (`members`)** : `owner`, `manager`, `secretary`, `employee`, `viewer` rattachés à `(shop_id, user_id)`. Un même utilisateur peut détenir des rôles distincts sur plusieurs commerces.
- **Matrice de permissions serveur (`server/model.ts` → `rights()`)** :
  - `numbers`, `pause`, `reservations`, `priority`, `team`, `sms`.
  - `owner` : tous droits, non modifiable ni supprimable par un `manager`.
  - `manager` : droits complets par défaut, mais ne peut ni modifier/retirer `owner`, ni inviter/promouvoir un autre `manager`, ni déléguer une permission qu’il ne détient pas.
  - `secretary` : `numbers`, `reservations` par défaut (masquage appliqué lorsque `numbers=false`).
  - `employee` : confiné à `resource_id` lorsque renseigné (files, tickets, actions, avis, journal).
  - `viewer` : lecture seule (`403` sur toute mutation).
- **Invitations (`invitations`)** : lien unique lié au numéro vérifié (`phone`), empreinte `digest` uniquement en base, usage unique transactionnel (`DELETE ... RETURNING`), révocable, non applicable si le numéro connecté ne correspond pas, sans écrasement d’un membre existant (`ON CONFLICT DO NOTHING`).
- **Sécurité PostgreSQL (RLS)** : migration `007_p00_rls_audit_health.sql` active `ENABLE ROW LEVEL SECURITY` sur les 14 tables tenant (`resources`, `services`, `members`, `tickets`, `actions`, `advertisements`, `reservations`, `invitations`, `notifications`, `sms_movements`, `scans`, `ticket_requests`, `review_requests`, `private_feedback`). Politique fail-closed : accès autorisé uniquement si `app.rls_bypass = 'on'` ou `shop_id = NULLIF(current_setting('app.shop_id', true), '')::uuid`. Helper `withTenant(db, shopId, fn)` dans `server/db.ts`.

### 2.2 Audit, API, SSE et healthchecks
- **Journal d’audit (`actions`)** : `(id, shop_id, actor_id, ticket_id, action, meta jsonb, created_at)`.
  - `actor_id` référence `pro_users(id) ON DELETE SET NULL` : l’historique survit au retrait d’un membre.
  - Trigger PostgreSQL `actions_no_update` (`ERRCODE '55000'`) : interdiction stricte de modifier une ligne d’audit existante.
  - `meta` contient uniquement des métadonnées techniques non personnelles (ex. `action`, `role`, `target_user_id`, `resource_id`, jamais de téléphone ni de jeton).
- **Healthchecks** :
  - `GET /api/health` → `200 { status: "ok" }` (compatibilité Docker Compose / Caddy).
  - `GET /api/health/live` → `200 { status: "ok" }` (vivacité processus, sans dépendance DB).
  - `GET /api/health/ready` → `200 { status: "ready", db: "ok", migrations: N }` ou `503 { status: "unavailable", db: "error" }`.
- **Conventions API** :
  - Préfixe `/api`, JSON validé par Zod, `Cache-Control: no-store`.
  - Requêtes paramétrées uniquement (`$1`, `$2`, ...).
  - Chiffrement applicatif AES-256-GCM (`DATA_KEY`) avec AAD par usage (`phone:<id>`, `pickup:<id>`, `sms:<id>`, `request:...`, `review:...`).
  - Mises à jour temps réel via SSE (`/api/public/:shop/events`, `/api/pro/:shop/events`) avec revérification périodique des droits sur `/pro/:shop/events`.

### 2.3 Conventions de tests
- Suites unitaires & intégration SQL : `npm test` (`src/utils/*.test.ts` et `server/*.test.ts`).
- Par défaut sur PGlite embarqué en mémoire ; sur PostgreSQL réseau si `TEST_DATABASE_URL` est défini (schéma isolé `nt_test_<uuid>` supprimé en fin de test).
- Vérification statique : `npm run lint` (`tsc --noEmit`).
- Build complet : `npm run build` (`vite build` + `esbuild` bundle serveur).
- E2E mobile Playwright (optionnel selon environnement navigateur) : `npm run test:e2e`.

---

## 3. Écarts PRD ↔ Existant & limites connues (P00)

| Sujet | PRD | État actuel du code | Décision / Limite |
| --- | --- | --- | --- |
| **Durée d’invitation** | 24 h (§7.4) | 48 h (`interval '2 days'` dans `server/team.ts`, UI & README) | Conservé en P00 pour cohérence avec l’existant et les tests ; à aligner sur 24 h si validation produit confirmée. |
| **Droits `manager` sur équipe** | « Inviter seulement » (§8.2) | Peut éditer/suspendre/retirer `secretary`, `employee`, `viewer` (bloqué sur `owner` et `manager`) | Conservé et couvert par `server/p00.test.ts` ; documenté pour arbitrage produit. |
| **SMS offerts à la création** | 20 SMS (§10) | `WELCOME_SMS` par défaut `5` (`server/config.ts`) | Configurable par variable d’environnement sans changement de code. |
| **Rôle DB applicatif RLS** | Isolation stricte multi-tenant | RLS activée (`ENABLE ROW LEVEL SECURITY`) sur 14 tables tenant, testée sous rôle non-propriétaire | En production, le propriétaire des migrations doit être séparé du rôle applicatif (`noubtech_app` sans `BYPASSRLS`) et chaque requête tenant doit exécuter `withTenant()`. |
| **Transfert de propriété / OTP step-up / PIN comptoir** | Prévus (§8.2, §8.4) | Absents de l’API actuelle | Reportés aux lots suivants hors socle P00. |
| **Export/build Docker** | `Dockerfile` requiert `package-lock.json` et `node:24-alpine` | Repo importé contient `bun.lock` et tourne sous Node `v22.24.0` | Générer `package-lock.json` (et aligner version Node) avant tout build Docker VPS. |
| **Stockage local** | Persistance PostgreSQL | Sans `DATABASE_URL`, l’environnement AI Studio utilise PGlite en mémoire (réinitialisé au redémarrage) | Aucun déploiement public. Fournir PostgreSQL 17 pour toute persistance réelle. |
| **Dépôt Git** | Historique source | Importé sans `.git` | Dépôt Git local initialisé au lot P00 sans remote ni push. |

---

## 3.bis Contrat P01 — Ticket universel & limites connues

- **Agrégat canonique (`shared/templates.ts`, `server/sql/008_p01_universal_ticket.sql`, `server/tickets.ts`)** :
  - **Transitions autorisées centralisées** : `noubaActions`, `wajedActions`, `isTransitionAllowed(mode, from, to)`. Toute transition interdite retourne `409 Conflict`.
  - **Présence indépendante** : colonne `tickets.presence` (`unknown | on_site | remote | delayed`) découplée du statut de cycle de vie `status`, modifiable indépendamment via `action: 'presence'` (public et pro) sans altérer le statut (refusé `409` sur ticket clôturé).
  - **Templates versionnés** : `template_id` et `template_version` figés à la création du ticket ; une évolution ultérieure du commerce ou du template n’altère pas les tickets existants.
  - **Contrôle de version optimiste** : `tickets.version` incrémenté atomiquement sur chaque mutation (`status`, `presence`, `priority`, rotation/révocation de lien). `expectedVersion` vérifié en SQL (`WHERE version = $n`, `409` en cas de conflit concurrent). Optionnel côté API pour préserver la rétrocompatibilité d’idempotence double-clic, toujours transmis par `src/field/Pro.tsx` et `src/field/Public.tsx`.
  - **Historique append-only (`ticket_events`)** : chaque événement (`ticket.created`, `ticket.status_changed`, `ticket.presence_changed`, `ticket.prioritized`, `ticket.link_renewed`, `ticket.link_revoked`, `ticket.link_recovered`, `review.requested`) est journalisé avec trigger d’immuabilité `ticket_events_no_update` (`ERRCODE '55000'`) et isolation RLS fail-closed.
  - **Outbox transactionnelle (`ticket_outbox`)** : écrite dans la même transaction que chaque mutation du ticket avec `UNIQUE(shop_id, idempotency_key)` et isolation RLS fail-closed (16 tables tenant protégées au total).
  - **Idempotence & unicité active** : replay `requestId` sans doublon d’événement ni de ticket ; un seul ticket actif par numéro (`phone_hash` HMAC propre au commerce) et par commerce garanti par contrôle applicatif **et** index unique partiel PostgreSQL `ticket_one_active_per_phone` (`23505`). Un nouveau ticket est autorisé après clôture du précédent.
- **Identification progressive, accès expirables et récupération sécurisée** :
  - Téléphone facultatif sur place (`counter`, `onsite_qr`), obligatoire à distance (`remote`, `whatsapp`, `instagram` → `400` si absent).
  - Liens privés opaques révocables (`renew`, `revoke` suppriment les replays `ticket_requests`), expirables (`access_expires_at`, 7 jours, renouvelé à `done`/`picked_up`, retourne `410 Gone` après expiration).
  - Récupération `POST /api/public/:shop/tickets/recover` : rate-limitée, réponse `202` générique identique que le numéro existe ou non (anti-énumération), rotation immédiate du jeton (ancien lien → `404`), journalisation `ticket.link_recovered` et file SMS chiffrée `link_recovery:<version>` si consentement actif (les anciens SMS `link_recovery%` encore `pending` sont passés à `disabled` pour garantir la validité de l’AAD AES-GCM et l’unicité `sms_movements.reference`).
- **Continuité ticket unique Nouba / Wajed / Avis Daba** :
  - `server/reviews.ts` rattache `review.requested` à `ticket_events` et `ticket_outbox` sur le même `ticket_id` dans la même transaction, sans donnée personnelle dans `meta` ni `payload`.
  - Les réponses publiques (`customerTicket`) excluent `phone_cipher`, `phone_hash`, `actor_id`, `meta`.
- **Limites connues après P01** :
  - Le worker asynchrone de dépilement de `ticket_outbox` n’est pas encore câblé dans `server/jobs.ts` (la table est prête, transactionnelle et idempotente pour un consommateur dédié).
  - `src/field/TicketForm.tsx` laisse le serveur inférer `origin` (`counter`/`onsite_qr`) pour préserver les parcours existants sans téléphone ; le sélecteur d’origine distante explicite pourra être exposé ultérieurement si besoin produit.

---

## 3.ter Contrat P02 — Nouba (file hybride, réservation légère, ETA & SSE)

- **Migration additive (`server/sql/009_p02_nouba.sql`)** :
  - `resources.available boolean NOT NULL DEFAULT true` et `resources.skills uuid[]` (`NULL` = tous les services du commerce).
  - Réglages commerce configurables (`shops`) : `delay_positions` (déf. `2`), `max_delays` (déf. `1`), `absent_requeue_positions` (déf. `2`), `max_absences` (déf. `1`, rétrocompatible ; réglable à `2+` pour réinsertion avant annulation), `protect_slots` (déf. `true`).
  - Compteurs `tickets.delay_count` et `tickets.absent_count`.
  - Garde DB contre la double affectation active : index unique partiel `ticket_one_active_per_resource` sur `(shop_id, resource_id) WHERE status = 'active'` (`23505`).
- **Daba, Men be3d, pause serveur et horaires (`server/bookings.ts`, `server/tickets.ts`, `server/routes.ts`)** :
  - En pause (`paused=true`) ou hors horaires : aucun nouveau ticket Daba (`409`), mais les créneaux **Men be3d** futurs restent réservables (fermeture complète `closed=true` bloque Daba et Men be3d).
  - Capacité réelle calculée dynamiquement par ressource et créneau (`Africa/Casablanca`), libérée immédiatement à l’annulation (`cancelled`) ou `no_show`.
  - Transactions PostgreSQL sérialisées (`shops ... FOR UPDATE`) empêchant tout surbooking et toute double affectation active.
- **File hybride, FIFO, créneaux protégés, retards et absences** :
  - Ordre FIFO strict par `(priority DESC, queued_at, id)` mélangeant tickets comptoir et QR.
  - À l’arrivée (`check-in`) dans la fenêtre de tolérance (`confirmWindow`), un créneau `Men be3d` est protégé (`priority=true` lorsque `protect_slots=true`).
  - Retard volontaire (`delay`) : recule le ticket de `delay_positions` derrière les pairs de même priorité en FIFO et journalise `ticket.delayed` ; limité à `max_delays` (`409` au-delà après retour `present`).
  - Absence (`markAbsent`) : si `absent_count + 1 < max_absences`, replace en `late` après `absent_requeue_positions` (`ticket.absent_requeued`) ; sinon clôture `absent` (ou `no_show` sur réservation).
- **Affectation & ETA honnête (`server/estimate.ts`)** :
  - Affectation et génération de créneaux filtrées par `available=true` et compatibilité `skills` avec le service ; rejet `409` si la ressource choisie est indisponible ou incompétente.
  - ETA en fourchette (`start`, `ready`) avec décomposition `presentAhead` / `remoteAhead` et fourchette élargie si historique `< 3` passages.
  - Renvoie `start: null, ready: null, reliable: false` avec `reason` (`paused`, `stale`, `unavailable`) afin d’afficher **« Inconnue »** côté client lorsque l’estimation n’est pas fiable.
- **Temps réel SSE résilient (`src/field/live.ts`)** :
  - Reconnexion SSE avec backoff exponentiel (2 s → 30 s), bascule automatique vers polling de secours (5 s) en cas de déconnexion ou d’événement `unavailable`, et resynchronisation immédiate sur `online` et `visibilitychange`.
- **Limites connues après P02** :
  - Le test de 50 réservations concurrentes s’exécute via l’endpoint pro authentifié (`POST /api/pro/:shop/tickets`) afin que les 50 requêtes atteignent simultanément la transaction PostgreSQL sans être interceptées par le rate-limit IP public (`35/h` par IP).
  - La vérification E2E visuelle Playwright (`npm run test:e2e`) reste à exécuter dans un environnement disposant de Chromium.

---

## 3.quater Contrat P03 — Wajed (sur ticket universel)

- **Migration additive (`server/sql/010_p03_wajed.sql`)** :
  - `tickets.pickup_attempts`, `tickets.pickup_locked_until`, `tickets.pickup_used_at`, `tickets.pickup_override_reason`.
- **Dépôt direct ou après Nouba sur un seul ticket (`server/tickets.ts`, `server/routes.ts`)** :
  - Dépôt direct Wajed avec champs métier configurables validés (`plate`, `device`/`issue`, `pieces`, `animal`).
  - Conversion Nouba → Wajed via `action: 'deposit'` (`depositFromNouba()`) sur le **même** `ticket.id` et le **même** lien privé `/t/<token>`, sans création de second ticket.
  - Transitions canoniques : `deposited` → `waiting` (opt.) → `active` → `soon` (opt.) → `ready` → `picked_up` (ou `unclaimed` en garde prolongée).
- **Sécurité du retrait à usage unique** :
  - Validation temps constant (`equals()`), invalidation immédiate à `picked_up` (`pickup_digest = NULL`, `pickup_cipher = NULL`, `pickup_used_at = now()`).
  - Limitation persistante par ticket en PostgreSQL : **5 essais échoués** → verrouillage **15 min** (`429`), persisté hors rollback de transaction même pour les essais rejetés.
  - Dérogation pro motivée (`override: true`, `reason` min 5 car.) strictement réservée à `owner`/`manager` (`403` sinon, `400` sans motif), auditée dans `ticket_events` (`ticket.pickup_override`), `ticket_outbox` et `actions` sans jamais journaliser le code brut.
  - `expectedVersion` vérifié avant tout retour anticipé d’idempotence dans `wajedAction()` (`[204, 409]` sur double retrait concurrent).
- **Garde de dépôt & événements cycle de vie (`server/jobs.ts`)** :
  - Annulation client (`409`), absence pro (`409`), et expiration du lien privé (`findPublic`) sont **interdites** tant que la garde n’est pas résolue (`status !== 'picked_up'`).
  - Événements émis dans `ticket_events` et `ticket_outbox` : `ticket.deposited`, `ticket.ready`, `ticket.stagnation_reminder` (stades `custody` et `ready`, idempotents dans `maintenance()`), `ticket.pickup_override`, `ticket.completed`.
- **UI client/pro connectée (`src/field/Public.tsx`, `src/field/Pro.tsx`)** :
  - Rendu dynamique selon `ticket.mode` (un ticket converti Nouba → Wajed affiche automatiquement son code de retrait sur le même lien).
  - Bouton **`Déposer (Wajed)`** sur les tickets Nouba `present`/`active`/`late`, affichage des essais/verrouillage et bascule **`Dérogation motivée`** réservée aux responsables.
- **Limites connues après P03** :
  - Le dépilement asynchrone de `ticket_outbox` vers des canaux externes reste à raccorder dans `server/jobs.ts`.
  - L’E2E visuel Playwright (`tests/terrain.spec.ts`) reste à exécuter avec Chromium.

---

## 3.quinquies Contrat P04 — Avis Daba (autonome & intégré)

- **Migration additive (`server/sql/011_p04_avis_daba.sql`)** :
  - `review_requests.whatsapp_opened_at`, `review_requests.observed_at`, `review_requests.observed_by` (`REFERENCES pro_users ON DELETE SET NULL`).
- **Validation Google, QR dédiés et parcours intégré (`server/reviews.ts`, `server/reviewRoutes.ts`)** :
  - Profil Google par commerce validé strictement par `googleDestination()` (HTTPS uniquement, domaines Google/Maps/`g.page` autorisés, rejet des identifiants intégrés, ports personnalisés et redirections ouvertes).
  - Déclenchement automatique unique à la clôture Nouba `done` et Wajed `picked_up`, plus mode autonome via QR caisse (`POST /api/public/:shop/reviews`), lien à copier et demande manuelle WhatsApp/SMS/QR.
  - Endpoints QR PNG : `/api/pro/:shop/reviews/counter/qr`, `/api/pro/:shop/reviews/:id/qr` et `/api/public/:shop/reviews/:token/qr` (`410` après refus ou expiration, rate-limit `120/h/IP`).
  - `publicReview()` expose `qrPath` et `shareUrl` sur l’écran client sans exposer de donnée personnelle.
- **Entonnoir à 5 étapes explicitement distinctes** :
  1. **Invitation créée** (`source='automatic'|'manual'`, `displayed_at`).
  2. **Composeur WhatsApp ouvert** (`POST /api/pro/:shop/reviews/:id/whatsapp-opened` → `whatsapp_opened_at`, jamais assimilé à un envoi).
  3. **Envoi confirmé** (`notifications.state='sent'` pour `event='review_request'`).
  4. **Clic Google mesuré** (`GET /api/public/:shop/reviews/:token/google` → `303` vers URL re-validée, `clicked_at`).
  5. **Avis Google réellement constaté** (`POST /api/pro/:shop/reviews/:id/observed` → déclaration manuelle strictement réservée à `owner`/`manager`, `403` sinon).
- **Déduplication, permissions, limites et continuité ticket** :
  - Déduplication transactionnelle sous verrou `shops FOR UPDATE` (`UNIQUE(shop_id, ticket_id)` + fenêtre glissante 90 jours par `phone_hash`).
  - Limitation de fréquence sur demandes manuelles (`POST /api/pro/:shop/reviews` : `30/h` par couple `(shop, user)` → `429`), après contrôle d’authentification.
  - Événements non-PII rattachés au même ticket dans `ticket_events` et `ticket_outbox` (`review.requested`, `review.whatsapp_opened`, `review.clicked`, `review.observed`).
- **UI neutre sans manipulation (`src/field/ReviewClient.tsx`, `src/field/ReviewPro.tsx`)** :
  - Écran client : **Donner mon avis sur Google**, **Signaler un problème au commerce** (côte à côte sans filtre de note), **QR plein écran**, **Copier le lien**, **Plus tard**, **Non merci**.
  - Aucun review gating, aucune récompense/incitation, aucun scraping Google ni faux indicateur.
- **Limites connues après P04** :
  - Aucune collecte automatique via API/scraping Google : la confirmation d’un avis réellement publié reste une attestation manuelle par `owner`/`manager`.
  - L’E2E visuel Playwright (`tests/reviews.spec.ts`) reste à exécuter dans un environnement disposant de Chromium.

---

## 3.sexies Contrat P05 — UX/UI Noubtech Premium

- **Tokens et thème unifié (`src/field/field.css`, `index.html`, `public/manifest.webmanifest`)** :
  - Palette exacte : Primary `#3B38D1`, Dark `#1E1B5E`, Accent `#F43F5E` (CTAs corail renforcés en `#BE123C` pour garantir un contraste WCAG AA ≥ 4,5:1 avec texte blanc), Background `#F4F5FB`, Azure `#E0F2FE`.
  - Bento UI responsive à un seul niveau de profondeur, glassmorphism léger réservé à l’en-tête sticky compact (`< 64px`) et aux cartes/modales, halos subtils azur/corail, ombres douces, chiffres tabulaires (`tabular-nums`), cibles tactiles `≥ 48px`, `:focus-visible`, `prefers-reduced-motion`.
  - Logo : le fichier `noubtech_logo_indigo.webp` n’est pas présent dans le dépôt ; l’emblème vectoriel indigo double-ticket existant (`NoubtechLogo` dans `src/field/Brand.tsx`) est utilisé partout sans référence d’image cassée (remplaçable directement dès que le `.webp` est fourni).
- **Écrans harmonisés sans changement métier** :
  - `FieldApp.tsx` (en-tête glass, accueil Bento, sélecteur commerces avec monogramme), `Login.tsx`, `Onboard.tsx` (grille visuelle des 8 métiers principaux + aperçu marque blanche en direct + `<select>` synchronisé), `Public.tsx` (carte ticket sombre indigo, code de retrait Wajed contrasté), `Pro.tsx` (onglets horizontaux sur une ligne sans débordement), `ReviewClient.tsx` / `ReviewPro.tsx`, `Admin.tsx` (bandeau KPI tabulaire).
  - Tous les libellés accessibles et parcours Playwright (`terrain.spec.ts`, `reviews.spec.ts`) sont préservés.
- **8 templates métiers du PRD et affiches A4 marque blanche (`shared/templates.ts`, `src/field/Owner.tsx`)** :
  - Les 8 templates phares (`coiffeur`, `lavage`, `garage`, `reparation`, `pressing`, `cabinet`, `laboratoire`, `opticien`) sont marqués `featured: true` avec `posterHeadline`, `posterSub`, `posterCta`, `posterPlacements` et `defaultAccent` (les 5 templates étendus existants restent intacts : 13 au total).
  - Affiche A4 imprimable marque blanche : logo commerce ou monogramme initiales automatique en grand, sélecteur ressource / emplacement / langue (`auto`, `fr`, `darija`), QR haute lisibilité, URL courte et mention discrète `Propulsé par Noubtech.ma` en pied d’affiche (`@media print`).
- **Limites connues après P05** :
  - Le fichier `noubtech_logo_indigo.webp` reste à fournir si vous souhaitez remplacer le SVG indigo double-ticket par l’image bitmap exacte.
  - Les tests visuels E2E Playwright (`terrain.spec.ts`, `reviews.spec.ts`) restent à exécuter dans un environnement disposant de Chromium.

---

## 3.septies Contrat P06 — Notifications et freemium

- **Migration `server/sql/012_p06_notifications_freemium.sql` (additive, idempotente, RLS fail-closed)** :
  - `shops.sms_reserved` (`integer NOT NULL DEFAULT 0 CHECK (sms_reserved >= 0)`) et contrainte `shops_sms_balance_covers_reserved` (`CHECK (sms_balance >= sms_reserved)`) garantissant l’impossibilité d’un solde négatif ou d’une sur-réservation.
  - `ledger_entries` append-only (`entry_type IN ('topup','reserve','capture','release','adjust')`, `amount <> 0`, `balance_after`/`reserved_after` bornés, `UNIQUE (shop_id, idempotency_key)`, trigger `ledger_entries_no_update` interdisant toute mutation).
  - `notification_preferences` (consentements explicites par ticket : Web toujours gratuit, Push / WhatsApp / SMS opt-in, heures calmes).
  - `notification_intents` (consommateur durable de `ticket_outbox`, idempotent par `(shop_id, idempotency_key)`, bail `leased_at`/`lease_owner`, `deadline_at`, retries exponentiels, `attempted_channels`, coûts entiers, drapeau honnête `simulated`, états canoniques dont `blocked`, `expired`, `unknown`, `skipped_no_consent`, `no_balance`).
  - `notification_webhook_events` (déduplication globale replay-safe sur `(provider, event_id)`).
- **Ledger prépayée en entiers (`server/ledger.ts`)** :
  - `topupCredits`, `reserveCredits`, `captureCredits`, `releaseCredits`, `adjustCredits`, `getLedgerSummary`, tous sérialisés sous `SELECT ... FROM shops ... FOR UPDATE`.
  - Aucun envoi payant sans réservation atomique préalable ; `dispatchOne` hérité respecte également `sms_balance - sms_reserved`.
  - Compatibilité totale avec `sms_movements` (`pack` / `envoi` / `adjust`) et l’existant (`commerce.test.ts`, `reviews.test.ts`, `p04.test.ts`).
- **Adaptateurs honnêtes, cascade & worker durable (`server/providers.ts`, `server/notifications.ts`, `server/webhooks.ts`, `server/jobs.ts`)** :
  - Cascade `Web > Push > WhatsApp officiel > SMS` selon nécessité et consentement.
  - Fournisseur non configuré = `BLOCKED` honnête (aucun faux `sent`) ; simulation explicite uniquement via `simulatedAdapter` (marqué `simulated: true`).
  - Timeout ou crash worker (`recoverStaleIntents`) : les envois payants passent en `unknown` en conservant leur réservation (zéro double envoi, zéro perte de crédit) ; les envois gratuits sont replanifiés `pending`.
  - Webhooks `POST /api/webhooks/notifications/:provider` authentifiés HMAC-SHA256 sur le `rawBody` (`timingSafeEqual`), `503` si `WEBHOOK_SECRET` absent, `401` si signature absente/invalide, anti-rejeu garanti.
- **Administration & visibilité Pro (`server/admin.ts`, `server/routes.ts`, `src/field/Admin.tsx`, `src/field/Owner.tsx`)** :
  - Intégration dans le Bento UI P05 existant sans refonte graphique : statuts des canaux (`Gratuit` / `Configuré` / `BLOCKED`), solde brut / réservés / disponibles, coût cumulé en DH, ajustement comptable manuel admin (`/admin/ledger/adjust`), réconciliation des intents (`/admin/reconcile-intent`) et journal prépayé.
- **Limites connues après P06** :
  - Les fournisseurs externes Push, WhatsApp officiel et SMS ne sont pas configurés dans cet environnement (`BLOCKED`) ; aucun achat ni envoi payant réel n’a été exécuté.
  - Les tests visuels E2E Playwright (`terrain.spec.ts`, `reviews.spec.ts`) restent à exécuter avec Chromium.

---

## 4. Journal des lots

| Lot | Périmètre | Statut | Preuves / Fichiers clés |
| --- | --- | --- | --- |
| **P00** | Audit complet, contrat commun, socle React/TS + API TS + PostgreSQL/PGlite, migration `007` (RLS fail-closed + `actions.meta` + immuabilité `UPDATE`), `withTenant()`, healthchecks `live`/`ready`, métadonnées d’audit équipe, tests FK/RLS/T13–T14 | **Fait (local)** | `docs/NOUBTECH-EXECUTION.md`, `server/sql/007_p00_rls_audit_health.sql`, `server/db.ts`, `server/app.ts`, `server/commerce.ts`, `server/team.ts`, `server/p00.test.ts` — Commit `3b5e1dd` |
| **P01** | Agrégat ticket universel : transitions canoniques, présence indépendante, snapshot template versionné, `expectedVersion` optimiste, `ticket_events` append-only, `ticket_outbox` transactionnelle, déduplication active `ticket_one_active_per_phone`, identification progressive, liens expirables (`410`) / révocables, récupération anti-énumération (`202`) + SMS chiffré versionné, continuité Nouba/Wajed/Avis Daba | **Fait (local)** | `shared/templates.ts`, `server/sql/008_p01_universal_ticket.sql`, `server/model.ts`, `server/tickets.ts`, `server/reviews.ts`, `server/routes.ts`, `src/field/types.ts`, `src/field/Public.tsx`, `src/field/Pro.tsx`, `server/p01.test.ts` — Commit `3690384` |
| **P02** | Nouba complet : migration `009`, Daba + Men be3d (réservation ouverte en pause), capacité réelle, file hybride FIFO, créneaux protégés, retards/absences avec repositionnement configurable, affectation par compétence/disponibilité/préférence, garde DB `ticket_one_active_per_resource`, ETA fourchette/inconnue (`presentAhead`/`remoteAhead`/`stale`/`unavailable`), SSE avec fallback polling & reconnexion backoff, UI client/pro/réglages | **Fait (local)** | `server/sql/009_p02_nouba.sql`, `server/model.ts`, `server/estimate.ts`, `server/bookings.ts`, `server/commerce.ts`, `server/tickets.ts`, `server/routes.ts`, `src/field/live.ts`, `src/field/types.ts`, `src/field/Public.tsx`, `src/field/Pro.tsx`, `src/field/Owner.tsx`, `server/estimate.test.ts`, `server/p02.test.ts` — Commit `cf5083f` |
| **P03** | Wajed sur ticket universel : migration `010`, dépôt direct et après Nouba (même ticket), champs métier, garde de dépôt (anti-expiration/anti-annulation), code de retrait unique invalidé à usage, limitation persistante 5 essais (`429`), dérogation pro motivée/auditée (`owner`/`manager`), événements `ready`/`stagnation_reminder`/`completed`, UI client/pro connectée | **Fait (local)** | `server/sql/010_p03_wajed.sql`, `server/model.ts`, `server/tickets.ts`, `server/jobs.ts`, `server/routes.ts`, `src/field/types.ts`, `src/field/Public.tsx`, `src/field/Pro.tsx`, `server/p03.test.ts` — Commit `35ca652` |
| **P04** | Avis Daba autonome & intégré : migration `011`, validation URL Google stricte, QR dédiés (caisse/pro/public), entonnoir distinct (invitation, composeur WhatsApp ouvert, envoi SMS confirmé, clic Google, avis constaté manuel), rate-limit `30/h/membre`, déduplication concurrente/90 j, continuité `ticket_events`/`ticket_outbox` non-PII, UI client (`QR plein écran`, `Copier le lien`, `Plus tard`) & pro sans gating | **Fait (local)** | `server/sql/011_p04_avis_daba.sql`, `server/reviews.ts`, `server/reviewRoutes.ts`, `src/field/ReviewClient.tsx`, `src/field/ReviewPro.tsx`, `server/p04.test.ts` — Commit `86e8bac` |
| **P05** | UX/UI Noubtech Premium : tokens `#3B38D1`/`#1E1B5E`/`#F43F5E`/`#F4F5FB`/`#E0F2FE`, Bento UI & glassmorphism léger, logo indigo vectoriel, harmonisation Nouba/Wajed/Avis Daba/Onboarding/Dashboard/Admin, 8 templates PRD phares + affiches A4 marque blanche & QR, contrastes WCAG AA, accessibilité & T17 | **Fait (local)** | `shared/templates.ts`, `src/field/field.css`, `src/field/Brand.tsx`, `src/field/FieldApp.tsx`, `src/field/Onboard.tsx`, `src/field/Owner.tsx`, `src/field/Public.tsx`, `src/field/Pro.tsx`, `src/field/Admin.tsx`, `src/field/Login.tsx`, `index.html`, `public/manifest.webmanifest`, `server/p05.test.ts` — Commit `c3ed517` |
| **P06** | Notifications durables & freemium : migration `012` (RLS fail-closed, `sms_reserved`, `ledger_entries` immuable, `notification_intents`, `notification_preferences`, `notification_webhook_events`), worker `ticket_outbox`, cascade `Web > Push > WhatsApp officiel > SMS`, adaptateurs honnêtes (`BLOCKED` si non configuré), webhooks HMAC-SHA256 replay-safe, reprise crash/timeout, ledger entier (`topup`/`reserve`/`capture`/`release`/`adjust`), packs & UI admin/pro, tests T15/T19 | **Fait (local)** | `server/sql/012_p06_notifications_freemium.sql`, `server/ledger.ts`, `server/providers.ts`, `server/notifications.ts`, `server/webhooks.ts`, `server/admin.ts`, `server/jobs.ts`, `server/sms.ts`, `server/routes.ts`, `server/config.ts`, `server/app.ts`, `src/field/Admin.tsx`, `src/field/Owner.tsx`, `src/field/types.ts`, `server/p06.test.ts` — Commit `11e6fed` |
| **P07** | Certification V1, audit sécurité/RBAC/RLS/dépendances (`bun audit` 0 vulnérabilité), séparation API/worker (`server/worker.ts`, `RUN_JOBS`), `Dockerfile` aligné `bun.lock`, `compose.yml` réseau privé & durci, `Caddyfile` logs expurgés, scripts backup/restauration, runbook Coolify & matrice `docs/P07-CERTIFICATION.md` | **Fait (local) / Gates externes BLOCKED** | `docs/P07-CERTIFICATION.md`, `docs/COOLIFY-DEPLOYMENT.md`, `server/worker.ts`, `server/auth.ts`, `server/config.ts`, `server/index.ts`, `Dockerfile`, `compose.yml`, `Caddyfile`, `scripts/backup-db.sh`, `scripts/restore-test.sh`, `server/p07.test.ts` — 83/83 tests, build & `tsc --noEmit` OK ; Docker/PG externe/Chromium/Coolify/fournisseurs `BLOCKED` |
