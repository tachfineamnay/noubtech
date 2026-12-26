# Rapport d’avancement Noubtech

## Identification

- Date : 2026-12-26. Agent : Claude. Dépôt : `tachfineamnay/noubtech`, branche `feat/v2` (part de `fix/p0-lot3`, PR 7 non fusionnée).
- Environnement : Windows 11, Node, PGlite et PostgreSQL 17 (conteneur jetable), Chromium émulé. Staging Coolify déployé le 26/12/2026 (voir « Staging ») ; **aucune production, aucune fusion**.

| Commande | Résultat |
|---|---|
| `npm run lint` | OK |
| `npm test` (PGlite) | 125/125 |
| mêmes tests avec `TEST_DATABASE_URL` (PostgreSQL 17) | 125/125 |
| `npm run build` | OK ; avertissement : bundle JS 1,1 Mo (251 Ko gzip) |
| `npx playwright test` | 13/13 |
| `npm audit --omit=dev` | 0 vulnérabilité |

## Lecture des statuts

`PASS` : code présent et comportement couvert par un test de la suite. `PARTIAL` : un écart est nommé. `BLOCKED` : exige un fournisseur, un appareil ou une infrastructure absents. Les fonctions V1 antérieures à cette branche s’appuient sur la suite existante ; elles n’ont pas été réauditées une par une. Aucun score chiffré n’est donné pour cette raison.

## Détail par fonctionnalité

| IDs | Statut | Preuve (code · test) | Écart |
|---|---|---|---|
| C01–C07, C09 | PASS | `tickets.ts`, `commerce.ts`, `ledger.ts` · `p01`, `p06`, `commerce`, `lot1`, `terrain.spec` | |
| C08 | PASS | `Brand.tsx` · `p05` | |
| C10 | PASS | Hors périmètre respecté : ni panier, ni paiement, ni livraison, ni app native | |
| S01–S07, S09, S10, S12 | PASS | `routes.ts`, `team.ts`, `auth.ts` · `auth`, `p00`, `p07`, `rls`, `commerce` | |
| S08, S11 | PASS | `team.ts`, `planningRoutes.ts` · `v2-planning` | |
| N01–N10 | PASS | `tickets.ts`, `estimate.ts` · `p01`, `p02`, `a01`, `v2-recette` | |
| N11 | PARTIAL | SSE et hors connexion · `terrain.spec`, `states.spec` | Réseau lent et reconnexion sans doublon non simulés |
| N12 | PASS | Affiche QR · `p05` | Scan d’une impression réelle : BLOCKED |
| W01–W08 | PASS | `tickets.ts` · `p03`, `p01`, `p05`, `p0` | |
| R01, R02, R06, R07 | PASS | `bookings.ts` · `bookings`, `p02`, `rls` | |
| R03–R05 | PASS | `bookings.ts`, `planningRoutes.ts` · `v2-planning`, `v2-recette` | |
| R08 | PASS | `jobs.ts` · `p02`, `commerce` | |
| A01–A12 | PASS | `reviews.ts`, `reviewRoutes.ts` · `p04`, `reviews`, `reviews.spec` | |
| V01–V07, V09, V10 | PASS | `vitrineRoutes.ts` · `vitrine`, `p0`, `vitrine.spec` | |
| V08, V11–V13 | PASS | `vitrineRoutes.ts`, `admin.ts` · `v2-vitrine`, `v2`, `v2-qrib` | |
| E01–E06, E08, E12 | PASS | `cod.ts`, `CodOrders.tsx`, `CodFollow.tsx` · `v2-cod` | |
| E07 | PASS | `notifications.ts` · `v2-cod`, `p06` | Envoi réel : BLOCKED |
| E09 | PASS | `waitlist.ts` · `v2-waitlist` | |
| E10 | PARTIAL | `waitlist.ts` · `v2-waitlist` | Message d’attente en français seulement |
| E11 | PASS | Webhooks entrants signés, sans OAuth ni écriture · `integrations.ts` · `v2-integrations` | Non essayé avec une vraie boutique |
| Q01–Q12 | PASS | `qrib.ts`, `Qrib.tsx` · `v2-qrib` | Classement en mémoire, 1000 offres par zone |
| Q13 | PASS | `p05`, `p06`, `a01` | |
| M01, M02, M05–M08, M10–M12 | PASS | `notifications.ts`, `sms.ts`, `ledger.ts` · `p06`, `commerce`, `a05` | |
| M03, M04 | BLOCKED | Adaptateurs et garde de production testés · `p06`, `auth`, `p07` | Aucun fournisseur SMS/OTP réel |
| M09 | PASS | Landing et admin · `a05` | |
| G01–G05, G07, G08 | PASS | `admin.ts`, `shared` · `a05`, `p00`, `v2-loyalty` | |
| G06, G09 | PARTIAL | Onboarding, affiche, checklist du dossier admin | Pas de kit terrain complet |
| G10 | PARTIAL | Cohortes, coût SMS, revenu des packs · `v2-loyalty` | Pas de marge détaillée par pack |
| U01, U02, U11 | PASS | `field.css` · `p05`, `commerce` | |
| U03, U04 | PARTIAL | `shared/dictionary.ts` · `v2-i18n` | Traductions à relire par une personne ; quelques messages serveur avec valeurs restent en français |
| U05 | PARTIAL | RTL · `i18n.spec` (320 et 393 px) | Accueil et admin sans sélecteur de langue ; relance fidélité en français |
| U06, U08, U09 | PASS | `lang.ts`, `states.spec`, `multi-ticket.spec` | Le changement de langue recharge la page (saisie en cours perdue) |
| U07 | BLOCKED | Émulation seulement | Téléphones réels |
| U10 | BLOCKED | `manifest.webmanifest`, `sw.js`, `offline.html` | Installation à vérifier en HTTPS |
| X01, X04–X08 | PASS | zod, `rls`, `p07`, `v2-migration` | |
| X02, X03 | PASS | `.env.example`, README (clés) | Pas de scan de secrets automatisé |
| X09 | PARTIAL | README | Aucune purge : les adresses COD et téléphones sont conservés |
| X10 | PASS | `reviews` (tickets de santé) | |
| D01, D02, D04, D10 | PASS | lockfile, build, PostgreSQL 17, `p06`, README | |
| D03 | PASS | Image construite et six services lancés sur Coolify (staging) | |
| D05 | PARTIAL | Staging : dump quotidien, restauration comparée table par table (39 tables, 0 différence) | Dumps non chiffrés, sur le même disque que la base |
| D06 | BLOCKED | Procédure ci-dessous, non jouée | |
| D07 | PARTIAL | Staging en HTTPS Let’s Encrypt sur un domaine `sslip.io` | Domaine réel et DNS à fournir |
| D08 | PARTIAL | healthchecks · `p00` | Pas d’alertes |
| D09 | PASS | Ce document, README, `docs/NOUBTECH-EXECUTION.md` | |

## Scénarios T01 à T16

« Local » : PGlite et PostgreSQL 17, API réelle, fournisseurs simulés.

| ID | Exécuté | Environnement | Résultat | Preuve |
|---|---|---|---|---|
| T01 | Oui | Local | PASS | `p01`, `p04`, `terrain.spec` |
| T02 | Oui | Local | PASS | `p03`, `p04`, `terrain.spec` (notification simulée) |
| T03 | Oui | Local | PASS | `p02`, `v2-recette` |
| T04 | Oui | Local | PASS | `v2-planning`, `rls` |
| T05 | Oui | Local | PASS | `v2-recette` |
| T06 | Oui | Local | PASS | `v2-recette`, `p0` (désactivation avec ticket actif) |
| T07 | Oui | Local | PASS | `reviews`, `p04`, `reviews.spec` |
| T08 | Oui | Local | PASS | `vitrine`, `vitrine.spec` |
| T09 | Oui | Local | PASS | `v2-cod`, `v2-waitlist` |
| T10 | Oui | Local | PASS | `v2-qrib` |
| T11 | Oui | Local | PASS | `p07`, `p00`, `v2-planning` |
| T12 | Oui | Local | PASS | `p07`, `rls` |
| T13 | Oui | Local | PASS | `p06`, `a05`, `reviews` |
| T14 | Partiel | Chromium | PARTIAL | `states.spec`, `auth`, `p01` ; réseau lent non simulé |
| T15 | Non | Chromium émulé seulement | BLOCKED | `i18n.spec` ; aucun Android ni iPhone réel |
| T16 | Partiel | Local | PARTIAL | `v2-migration`, sauvegarde et restauration ; rollback non joué |

## Avant un déploiement : retour arrière

Les migrations `016`–`024` ajoutent des colonnes et tables, mais **une ancienne image ne comprend pas les nouvelles données** :

- les tickets `mode='cod'` apparaîtraient dans la file et les statistiques ;
- un SMS de liste d’attente en attente (sans ticket ni avis) ferait échouer l’ancien worker ;
- les offres masquées par l’admin et les ressources archivées redeviendraient visibles.

Le plus sûr : sauvegarder avant la migration et, pour revenir en arrière, restaurer cette sauvegarde avec l’ancienne image. Cela perd ce qui a été saisi depuis.

## Choix pris sans règle produit écrite

- Une commande COD est un ticket `mode='cod'` avec une fiche `cod_orders`.
- Un numéro corrigé par le client depuis son lien sert à la livraison seulement : ni SMS, ni fidélité, ni récupération de lien.
- Shopify : import uniquement si `financial_status=pending` et moyen de paiement à la livraison ; un libellé inhabituel est ignoré et affiché au commerçant.
- L’accord marketing se donne sur la page de suivi ; le commerçant le retire si le client répond STOP.
- Un passage est un ticket terminé ou une commande remise et non retournée ; relance proposée après 30 jours.
- Les messages restent en français tant que le client n’a pas ouvert son lien dans une autre langue.

## Blockers P0

| Blocker | Impact | Responsable probable |
|---|---|---|
| Fournisseur OTP et SMS réel | Pas de connexion pro ni d’envoi en production | PO, fournisseur |
| Domaine, HTTPS, hébergement | Pas de PWA ni de test public | Infra |
| Essai sur Android et iPhone réels | Mobile non certifié | PO |

## Décisions PO encore nécessaires

- Durée de conservation des téléphones et adresses, et purge correspondante.
- Relecture des traductions arabe et darija.

## Prochaine action unique

Relire et fusionner la PR de `feat/v2` (elle contient le commit de la PR 7), puis monter un staging HTTPS avec un fournisseur SMS de test. Rien n’est fusionné ni déployé.

## Staging (26/12/2026)

- URL : https://noubtech-staging.31.97.158.141.sslip.io (Coolify, projet `Noubtech`, environnement `staging`, branche `feat/v2`, commit déployé `1fd897f`).
- PASS en réel : en-têtes et routes, connexion OTP (récepteur de staging), commerce, ticket, temps réel, dépôt, commande COD jusqu’à la note, Qrib, rôle admin, isolation entre commerces, IP client vue par l’API, jetons masqués dans les journaux, ports 5432/3001 fermés, six écrans en français et en arabe à 360 px, données conservées après redéploiement.
- BLOCKED : SMS/OTP réels, téléphones réels, domaine définitif.
- NOT_RUN : suite locale complète après le correctif de sens de lecture (typage seul), retour arrière, alertes, parcours Shopify/WooCommerce, fidélité et liste d’attente en réel.
