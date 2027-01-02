# Noubtech.ma

Noubtech gère les files **Nouba** et le suivi des dépôts **Wajed**. Le client ouvre le QR du commerce, sans compte. Le professionnel se connecte par téléphone et code à usage unique. Les variantes Commande prête et Résultat prêt utilisent le moteur Wajed.

## Démarrage local

Prérequis Node.js 24, npm et Docker avec Compose.

1. Copier `.env.example` vers `.env`.
2. Générer deux valeurs indépendantes avec la commande ci-dessous. Affecter la première à `APP_SECRET` et la seconde à `DATA_KEY`.
3. Choisir `POSTGRES_PASSWORD` (propriétaire) et `APP_DB_PASSWORD` (application), puis renseigner `MIGRATE_DATABASE_URL=postgresql://noubtech:<POSTGRES_PASSWORD>@localhost:5432/noubtech` et `DATABASE_URL=postgresql://noubtech_app:<APP_DB_PASSWORD>@localhost:5432/noubtech`.
4. Lancer PostgreSQL, puis appliquer les migrations. `npm run migrate` crée le rôle `noubtech_app`.
5. Lancer l’API et Vite dans deux terminaux, puis ouvrir [l’espace professionnel](http://localhost:3000/pro).

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm ci
docker compose -f compose.dev.yml up -d --wait
npm run migrate
npm run dev:api
# Deuxième terminal
npm run dev
```

Sans fournisseur OTP, le code aléatoire expire après cinq minutes et apparaît uniquement dans les logs de l’API de développement. En production, l’API exige un fournisseur OTP HTTPS. `APP_URL` est l’origine exacte utilisée dans le navigateur. Modifier `DATABASE_URL` si le port ou le mot de passe local change.

### Démonstration séparée

Utiliser une base de développement dédiée. Appliquer les migrations, activer `DEMO_MODE=1`, redémarrer l’API et lancer `npm run seed -- +212612345678` en remplaçant le numéro par celui du propriétaire de la démo. Se connecter par OTP avec ce numéro. Le seed crée **Salon Yassine** (2 chaises) et **Lavage Atlas** (3 postes, dont un dépôt bientôt prêt). Le propriétaire peut réinitialiser les tickets depuis le tableau de bord. Les notifications des commerces de démonstration sont désactivées hors tests. Le seed refuse l’exécution en production. Les données de démonstration existent uniquement après une commande explicite.

Le prototype historique est accessible en développement via `VITE_DEMO_MODE=1` et `/demo`. Le build VPS contient uniquement l’interface reliée à l’API.

## Avis Daba

- Dans **Avis**, le propriétaire ou le gérant enregistre le lien **Demander des avis** de la fiche Google, un lien Maps contenant un Place ID ou le Place ID lui-même. **Tester le lien Google** ouvre la destination enregistrée. Pour un raccourci Maps sans Place ID, récupérer le lien d’avis depuis la fiche. [Guide Google Business Profile](https://support.google.com/business/answer/16816815?hl=fr)
- L’affichage automatique est activé par défaut. Dès que le lien est configuré, **Terminé + Avis** en Nouba ou **Récupéré + Avis** en Wajed clôture le ticket et ouvre le même écran client via SSE. Le lien du ticket fonctionne pendant la fenêtre d’avis de sept jours. Le client choisit librement Google ou le retour privé. Les éléments proposés pour préparer son texte proviennent du ticket et les modèles de santé en sont exclus. [Bonnes pratiques Google](https://support.google.com/business/answer/3474122?hl=fr)
- Sur un ticket clos joignable, **Demander un avis** propose les canaux disponibles. **Nouvelle demande d’avis** accepte un client sans ticket. WhatsApp ouvre un message prérempli que le pro envoie lui-même. Le SMS passe par la file d’envoi existante et consomme un crédit après acceptation du fournisseur. Un QR individuel mène directement à la demande. Le QR réutilisable de caisse permet d’en ouvrir une depuis un scan.
- Une demande par ticket et un délai de 90 jours par numéro normalisé et par commerce. La comparaison utilise une empreinte propre au commerce. Sans numéro, l’unicité du ticket s’applique. La relance sur la page du ticket intervient au plus une fois après le délai configuré (deux heures par défaut), avec consentement et en l’absence de clic Google ou de refus. Le SMS de relance est facultatif et désactivé par défaut.
- Le tableau distingue les demandes, les ouvertures de l’écran, les clics Google et les retours privés non lus. La note et le nombre d’avis de départ sont des références saisies manuellement. Un clic Google mesure l’ouverture du formulaire, sans mesure de la publication d’un avis.

## Usage sur le terrain

- Créer le commerce depuis `/pro`. Choisir le métier, les ressources, les services, les durées et les horaires. Renseigner un numéro WhatsApp public.
- Ajouter le logo et choisir la palette dans **Réglages**. Dans **Affiche QR**, choisir le commerce ou un poste, télécharger le QR ou imprimer la page en A4. Le QR contient l’origine configurée dans `APP_URL`. Scanner l’affiche depuis un autre appareil avant de la poser.
- En Nouba, **Suivant** termine le service actif et appelle le prochain client présent par défaut. Le réglage du commerce permet de demander une confirmation avant d’appeler un client en route. **Absent** cible une personne précise.
- Pour Wajed, saisir le dépôt au comptoir, puis partager le lien privé. Activer l’auto-dépôt si le commerce souhaite recevoir les dépôts depuis le QR. Le code apparaît côté client et reste requis pour confirmer le retrait.
- Les réservations **Men be3d** proviennent des horaires de Casablanca et des capacités du commerce. Le check-in ouvre dix minutes avant le créneau. Modifier le délai d’absence et le rappel dans **Réglages**.
- Inviter l’équipe depuis **Équipe**. Chaque lien est lié au numéro vérifié, expire en 48 heures et est à usage unique. La suspension et le retrait prennent effet sur les requêtes suivantes.
- Les mises à jour passent par SSE. Les horaires et estimations sont rafraîchis aussi périodiquement. La PWA s’installe depuis un navigateur compatible en HTTPS ou sur localhost. En cas de coupure, l’application affiche l’état hors connexion. Les mutations nécessitent une connexion serveur.

## Fournisseurs et crédits SMS

L’adaptateur HTTP générique envoie un JSON au fournisseur ou à sa passerelle. Les API fournisseurs peuvent être intégrées derrière ce contrat.

- OTP, `OTP_HTTP_URL` reçoit `{to, message}` et renvoie un HTTP 2xx avec `{"accepted":true}`.
- Alertes, `SMS_HTTP_URL` reçoit `{to, message, idempotencyKey}` et l’en-tête `Idempotency-Key`. Réponse acceptée `{"accepted":true,"id":"référence-fournisseur"}`. Réponse explicitement refusée `{"accepted":false}`. Les jetons d’accès sont transmis en `Authorization: Bearer …`.
- Le fournisseur doit associer la clé d’idempotence à un seul envoi. Chaque événement de ticket est unique. L’acceptation du fournisseur déclenche la comptabilisation de l’envoi et un mouvement de −1. En cas de résultat indéterminé, le crédit correspondant reste réservé. Vérifier la référence chez le fournisseur avant de rapprocher l’envoi dans l’administration. Acquittement fournisseur et livraison au téléphone sont deux événements distincts.
- Désigner les administrateurs par numéro international dans `ADMIN_PHONES`, puis ouvrir `/admin` après OTP. Après paiement hors ligne, sélectionner le commerce, le pack et saisir la référence du paiement. La même référence ne crédite le commerce qu’une fois. L’écran permet d’ajuster les packs et de consulter les événements échoués.
- Packs initiaux de 100 SMS à 99 DH, 300 à 249 DH et 1 000 à 699 DH. `WELCOME_SMS` fixe le crédit offert à un nouveau commerce.
- Les liens WhatsApp ouvrent la conversation. L’utilisateur décide d’envoyer le message. Les SMS de résultat ne contiennent aucun détail médical ni champ de dépôt.

## VPS avec Docker Compose

Faire pointer le DNS du domaine vers le VPS, ouvrir les ports TCP 80 et 443, puis renseigner `.env`.

- Utiliser `NODE_ENV=production`, `APP_URL=https://votre-domaine` et `NOUBTECH_DOMAIN=votre-domaine`.
- Générer un secret de session, une clé AES-256 et deux mots de passe PostgreSQL indépendants : `POSTGRES_PASSWORD` (propriétaire, migrations seules) et `APP_DB_PASSWORD` (rôle `noubtech_app` de l’app et du worker, soumis à la RLS). Pour ces mots de passe, utiliser la génération hexadécimale ci-dessus afin qu’ils soient directement utilisables dans les URL Compose.
- Configurer le fournisseur OTP HTTPS et son jeton. Renseigner les paramètres d’alertes SMS et les administrateurs si le service est activé.
- Restreindre l’accès au fichier `.env` et conserver les clés dans la sauvegarde des secrets. Remplacer `DATA_KEY` sans migration rend les anciens champs chiffrés illisibles. Remplacer `APP_SECRET` révoque les sessions, les anciens tickets et les invitations.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose logs migrate
curl -fsS "https://votre-domaine/api/health"
```

Compose démarre PostgreSQL, exécute les migrations versionnées, puis démarre Node derrière Caddy. PostgreSQL et Node restent sur le réseau privé Compose. Le proxy HTTPS transmet les flux SSE. Appliquer les mises à jour avec la commande Compose ci-dessus après une sauvegarde et vérifier les migrations puis un parcours client. [Documentation Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy#streaming)

### Sauvegarde et restauration

Créer un dump personnalisé dans un emplacement protégé et chiffré. Conserver les secrets hors du dump et les sauvegarder séparément. [Documentation pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) · [Documentation pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

```sh
docker compose run --rm backup
docker compose run --rm backup bash /scripts/restore-test.sh /backups/noubtech_<stamp>.dump
```

La seconde commande restaure le dump dans une base temporaire, vérifie somme, migrations et RLS, puis la supprime. La reprise sur un serveur neuf est décrite dans [docs/COOLIFY-DEPLOYMENT.md](docs/COOLIFY-DEPLOYMENT.md). Conserver `DATA_KEY` avec les secrets : sans elle, les champs chiffrés restaurés sont illisibles.

## Modules V2

- **Commandes à la livraison** (réglage « Commandes COD ») : saisie manuelle ou webhooks Shopify/WooCommerce, suivi client, huit statuts. Noubtech n’encaisse rien et ne livre pas.
- **Boutiques en ligne** : créer un webhook « nouvelle commande » avec l’adresse affichée dans les réglages, puis y coller sa clé de signature. Seules les commandes à payer à la livraison, en MAD, sont importées. Réception seule.
- **Listes d’attente** restock et précommande sur une offre.
- **Qrib** (`/qrib`) : le commerce se déclare (quartier, position, note datée) ; l’administration ouvre chaque zone. Mise en avant payée hors ligne, affichée « Sponsorisé ».
- **Fidélité** : carte de passages, relance WhatsApp seulement avec accord marketing.
- **Langues** : français, darija latine et arabe (droite à gauche) côté client ; français et arabe côté commerçant ; administration en français. La page d’accueil existe en français et en arabe, chacun avec une touche de darija. Les textes sont dans `shared/dictionary.ts`, la phrase française servant de clé ; `server/v2-i18n.test.ts` échoue si une traduction manque. **Arabe et darija à faire relire par une personne avant diffusion.** Les messages partent en français tant que le client n’a pas ouvert son lien de suivi.

## Vérification

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

La CI GitHub (`.github/workflows/ci.yml`) exécute types, suite et e2e sur PostgreSQL 17, build et image Docker à chaque PR et sur `main`.

Les tests SQL s’exécutent par défaut avec PostgreSQL embarqué PGlite. Pour vérifier aussi PostgreSQL 17 via le pilote réseau, créer un fichier ignoré `.env.test.local` contenant `TEST_DATABASE_URL` vers une **base de test**. L’URL doit être celle d’un superutilisateur : il migre, puis l’application testée agit sous `noubtech_app`. Les tests y créent des schémas dédiés et les nettoient en fin d’exécution. Les scénarios Chromium couvrent les parcours lavage, coiffeur et pressing avec un profil mobile et un adaptateur SMS mémoire. Le fournisseur d’envoi réel et les certificats du domaine se vérifient sur le VPS cible.

Les scénarios Avis Daba vérifient aussi la clôture Nouba et Wajed, le retour sur le lien du ticket, la redirection Google, le vrai contenu du QR individuel et le presse-papiers. Les tests d’intégration couvrent l’acceptation et le refus SMS, les permissions, la déduplication et la relance unique.

## Limites V1

- Paiement des packs hors ligne et activation administrative. Pas de paiement par carte dans l’app.
- Les créneaux utilisent une plage quotidienne commune aux jours cochés. Les horaires de nuit traversant minuit et les exceptions de jours fériés ne sont pas pris en charge.
- La capacité est définie par tranche et appliquée à chaque ressource. Les durées sont configurées dans l’onboarding et modifiables dans les réglages. Les estimations sont des fourchettes, calculées par ressource avec l’historique disponible.
- Les scans comptent les ouvertures issues d’un QR, y compris les visites répétées. Les statistiques couvrent 30 jours.
- Les données client, les historiques et les justificatifs de paiement doivent suivre la politique de conservation du commerce. Les sauvegardes et le remplacement de clés sont des opérations d’exploitation.
- La PWA affiche un écran hors ligne pour les nouvelles navigations. Une action pro hors ligne peut être relancée après vérification de l’état courant.
