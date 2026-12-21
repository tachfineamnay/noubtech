# PRD Noubtech.ma

**Produit** : file d'attente et réservation par QR code et lien WhatsApp
**Signature** : Ma tb9ach tsenna
**Version** : 0.1
**Date** : 21 décembre 2026
**Statut** : concept verrouillé, maquette interactive disponible, validation terrain à faire

---

## 1. Résumé

Noubtech.ma permet à un commerce ou cabinet de gérer sa file d'attente et ses réservations par tranche horaire, sans application à installer, sans abonnement et sans inscription client.

Le client scanne une affiche QR sur place ou clique un lien WhatsApp, voit l'état réel de la file, prend son tour pour maintenant ou pour une tranche plus tard, puis suit sa position depuis son téléphone. Le professionnel gère sa file en trois gestes : Suivant, Absent, Pause. Le propriétaire ajoute ses utilisateurs à l'intérieur de son commerce, secrétaire, gérant, employés, avec des fonctionnalités différenciées par rôle.

Monétisation : publicité discrète sur la page du client final, puis packs SMS prépayés pour les alertes critiques. White label léger dès le départ, logo du commerce en grand, Noubtech en petit.

## 2. Problème

Dans les commerces et cabinets marocains à forte attente, barbier, lavage auto, garage, dentiste, labo, la file est gérée de tête, sur papier ou par appels répétés.

Conséquences :

- Le client ne sait pas combien de personnes sont devant lui, ni s'il peut partir et revenir
- Le client renonce en voyant du monde, sans laisser de trace, la demande est perdue
- Le professionnel est interrompu en permanence pour répondre à la même question, ch7al ba9i
- Les absents et les retards désorganisent la journée, surtout quand le rendez-vous manqué coûte cher
- Les solutions existantes demandent une application, un abonnement ou un agenda complexe à la minute, inadaptés à ces métiers

## 3. Vision et principes

**Vision** : devenir la file d'attente par défaut des commerces et cabinets marocains, puis des métiers d'attente en général.

Principes non négociables :

- **Zéro friction client** : scan ou clic, prénom, terminé. Aucun compte, aucun mot de passe, aucune application
- **Zéro abonnement** : gratuit à l'entrée, le professionnel paie seulement les SMS qu'il consomme
- **Téléphone et WhatsApp au centre** : le numéro est l'identité, l'email ne sert jamais à se connecter
- **Honnêteté de l'estimation** : position et fourchette de temps, jamais d'heure précise promise
- **Simplicité radicale côté pro** : trois boutons pour gérer la file, le reste est prérempli par modèle de métier
- **White label** : le commerce reste la marque visible, Noubtech est l'infrastructure

## 4. Cibles et secteurs de départ

On démarre avec les métiers les plus courants, un seul produit, seuls les réglages et le vocabulaire changent par modèle de métier.

| Secteur | Besoin dominant | Mode principal |
| --- | --- | --- |
| Barbier et coiffure | File directe, durées courtes | Daba et tranches |
| Lavage auto | Objet déposé, prévenir quand c'est prêt | Statut et SMS prêt |
| Garage et réparation téléphone | Objet déposé, durée incertaine | Statut et SMS prêt |
| Dentiste, kiné, esthétique | Absent coûteux, place à remplir | Tranches et confirmation |
| Labo d'analyses | Volume, guichets, résultats prêts | File par guichet et SMS |

Extension ultérieure : restaurant, agences privées avec checklist documents, administrations privées, tout métier avec attente ou dépôt.

## 5. Personas

### 5.1 Client final

Passant devant la vitrine, client habitué qui reçoit le lien WhatsApp, patient en salle d'attente. Il veut savoir combien de personnes sont devant lui, si la file avance, et quand partir de chez lui ou du café. Il ne veut ni compte, ni application, ni donner plus que son prénom.

### 5.2 Propriétaire

Patron du salon, médecin, gérant du labo. Il crée le commerce, ajoute ses utilisateurs, achète les packs SMS, voit les statistiques et le journal. Il veut zéro complexité et aucun abonnement.

### 5.3 Secrétaire, gestionnaire de file

Elle gère la file au quotidien, ajoute les clients sans téléphone, prend les réservations par téléphone et envoie le lien WhatsApp, appelle les absents. Elle ne voit ni l'argent, ni les paramètres.

### 5.4 Employé ressource

Coiffeur chaise 2, guichet 3, technicien. Il ne voit que sa file et clique Suivant pour sa ressource.

## 6. Périmètre

### 6.1 V1 incluse

- Page publique du commerce avec état de la file en direct
- Prise de tour immédiate, Noubti daba
- Réservation par tranche horaire, Noubti men be3d, aujourd'hui et demain
- Suivi client : position, présents devant, fourchette de temps, état de la file
- Actions client : Je suis là, Je retarde, J'annule, distance approximative
- Tableau de bord pro : file par ressource, Suivant, Absent, Pause, ajout manuel
- Onboarding propriétaire en 4 écrans, modèle prérempli par métier
- Équipe interne : ajout d'utilisateurs par le propriétaire, rôles et permissions différenciées, invitation WhatsApp
- Affiche QR générée avec le logo du commerce, kit physique remis en main
- Alertes SMS sur pack prépayé, un SMS par ticket
- Publicité discrète sur la page client uniquement
- White label léger : logo, couleurs, adresse noubtech.ma/nomducommerce
- Journal d'actions signées par utilisateur

### 6.2 Hors V1

- Paiement en ligne, caisse, facturation client
- Agenda à la minute et gestion de calendrier complète
- Application native iOS et Android
- WhatsApp automatique par API officielle
- Notifications push obligatoires
- Géolocalisation et suivi de position
- Expéditeur SMS personnalisé par commerce
- Programme de fidélité
- Export de la liste des clients

## 7. Parcours

### 7.1 Client par affiche QR

1. Le passant scanne l'affiche en vitrine, au comptoir ou sur le miroir
2. La page s'ouvre sur l'état réel de la file avant tout formulaire : nombre de personnes, fourchette d'attente, file ouverte ou en pause
3. Il choisit Noubti daba ou Noubti men be3d avec une tranche
4. Prénom, téléphone optionnel pour l'alerte SMS, bouton Prendre mon tour
5. Il reçoit sa carte ticket : position, présents devant, pas encore arrivés, fourchette, état de la file
6. Il indique sa distance approximative, 10, 20 ou 30 minutes, le système répond Pars dans environ X minutes
7. À l'arrivée, il tape Je suis là ou rescanne l'affiche
8. Quand il ne reste qu'une personne devant lui, alerte SMS si numéro fourni
9. À son tour, il est appelé, le professionnel clique Suivant

Commerce fermé : la page affiche les horaires et propose la réservation pour le lendemain. File pleine : proposition de tranche plus tard, la demande est capturée au lieu d'être perdue.

### 7.2 Client par lien WhatsApp

Le commerce met son lien en bio Instagram, statut WhatsApp, fiche Google. La secrétaire envoie le lien prérempli au client qui réserve par téléphone. Même parcours que le scan, source du ticket tracée : vitrine, comptoir, miroir, Instagram, WhatsApp.

### 7.3 Onboarding propriétaire, 4 écrans, moins de 3 minutes

1. **Tu es quoi** : choix du métier, le modèle prérempli se charge, durée moyenne, services, tranches, texte d'affiche
2. **Ton commerce** : nom, ville ou quartier, numéro WhatsApp, code de confirmation. Pas d'email, pas de mot de passe
3. **On a prérempli pour toi** : horaires, durée, tranches, services, correction optionnelle, bouton C'est bon. Logo optionnel, monogramme automatique avec les initiales
4. **Tu es en ligne** : lien du commerce, affiche QR à télécharger, test guidé, scanner sa propre affiche, prendre un ticket test, cliquer Suivant

Le test guidé est le moment d'activation : le propriétaire a vu le produit marcher avec ses mains.

### 7.4 Ajout d'un utilisateur par le propriétaire

1. Onglet Équipe, bouton Ajouter un utilisateur
2. Nom, numéro WhatsApp, modèle de rôle, ressource assignée
3. Personnalisation optionnelle des droits, repliée par défaut
4. Invitation envoyée par WhatsApp, lien unique lié au numéro, valable 24 heures
5. L'utilisateur clique, confirme son numéro par code, statut Actif dans l'équipe
6. Le propriétaire peut suspendre, réactiver ou retirer, accès coupé immédiatement

Personne ne peut rejoindre un commerce sans invitation. Le client final n'est jamais un utilisateur interne.

## 8. Équipe, rôles et permissions

### 8.1 Modèle

Chaque commerce est un espace fermé. Le rôle est attaché à l'appartenance au commerce, pas à la personne : la même personne peut être secrétaire dans un commerce et propriétaire d'un autre, avec des droits différents, et bascule d'espace en espace. Aucun accès aux données d'un commerce sans invitation.

Deux dimensions de droits :

- **Fonctionnalités** : ce que l'utilisateur peut faire
- **Périmètre** : toutes les ressources, ou seulement la sienne

### 8.2 Modèles de rôle

| Fonctionnalité | Propriétaire | Gérant | Secrétaire | Employé |
| --- | --- | --- | --- | --- |
| File, toutes ressources | Oui | Oui | Oui | Non |
| File, sa ressource | Oui | Oui | Oui | Oui |
| Réservations et tranches | Oui | Oui | Oui | Lecture |
| Ajout manuel | Oui | Oui | Oui | Non |
| Numéros clients visibles | Oui | Oui | Masqués | Non |
| Appeler ou WhatsApp client | Oui | Oui | Oui | Non |
| Pause et fermeture | Oui | Oui | Oui | Non |
| Priorité forcée | Oui | Oui | Motif obligatoire | Non |
| Gérer l'équipe | Oui | Inviter seulement | Non | Non |
| Packs SMS et argent | Oui | Non | Non | Non |
| Paramètres et white label | Oui | Non | Non | Non |
| Journal | Complet | Complet | Ses actions | Ses actions |

Cas spéciaux :

- **Lecture seule** : écran de salle d'attente, aucun clic possible
- **Comptoir** : appareil partagé, code PIN du commerce à 4 chiffres, actions limitées attribuées à l'appareil

### 8.3 Personnalisation

Derrière un bouton Personnaliser, le propriétaire ajuste les droits d'un utilisateur par groupes : File, Clients, Réservations, Commerce. Exemples : secrétaire de dentiste autorisée à voir les numéros et envoyer les rappels, employé garage autorisé à marquer Prêt et déclencher le SMS. Les modèles couvrent la majorité des cas, les réglages fins restent cachés.

### 8.4 Règles de sécurité des rôles

- Chaque action est vérifiée côté serveur selon les droits du membre dans ce commerce, cacher un bouton ne suffit pas
- Un gérant ne peut jamais retirer le propriétaire
- Transfert de propriété avec confirmation renforcée par code
- Actions sensibles, achat de pack, retrait d'utilisateur, changement du numéro du propriétaire : nouveau code de confirmation exigé
- Utilisateur retiré : accès et sessions révoqués immédiatement, historique conservé avec son nom
- Aucun export de liste clients en V1, numéros masqués pour les gestionnaires

### 8.5 Limites d'équipe

Proposition à valider : propriétaire plus 2 utilisateurs gratuits, suffisant pour un petit commerce. Utilisateurs illimités dès le premier pack SMS ou le white label avancé, pour les labos et structures à plusieurs guichets.

## 9. Fonctionnalités détaillées

### 9.1 File directe, Noubti daba

- Ticket créé avec prénom, téléphone optionnel, service optionnel, source, heure, statut
- Statuts ticket : émis, en route, arrivé, en cours, terminé, absent, annulé, en pause
- Ressources multiples : chaise, guichet, box, médecin. Choix premier disponible ou ressource précise selon le modèle de métier
- Ajout manuel par le pro en 5 secondes pour le client sans téléphone, même ordre chronologique que les tickets numériques

### 9.2 Réservation par tranche, Noubti men be3d

- Tranches d'une heure par défaut, configurables par modèle
- Capacité par tranche selon le nombre de ressources et la durée moyenne
- Listes Aujourd'hui et Demain côté pro, pas d'agenda à la minute
- À l'heure de la tranche, le client confirme son arrivée et entre dans la file directe avec sa priorité de tranche
- Place libérée par une annulation : proposition automatique aux clients en attente compatibles, par SMS

### 9.3 Position et estimation

Affichage client, toujours ces quatre informations :

- Position dans la file
- Personnes présentes devant, et pas encore arrivées
- Fourchette de temps, jamais d'heure précise
- État de la file : en mouvement, en pause, estimation non confirmée, avec fraîcheur, dernier passage il y a X minutes

Calcul :

- Durée réelle médiane des derniers passages, par service et par ressource, la durée déclarée ne sert qu'au démarrage
- Estimation basse : les absents et non arrivés sont sautés
- Estimation haute : tout le monde présent passe avant
- Service en cours : temps restant estimé, sans faire semblant qu'un dépassement va finir dans 2 minutes
- Plusieurs ressources en premier disponible : simulation de la première ressource libre
- Aucun événement depuis trop longtemps : affichage honnête estimation non confirmée, rappel discret au pro

Objectif qualité : 80 pour cent des clients passent dans la fourchette annoncée. En dessous, on élargit la fourchette.

Distance et départ : boutons Je suis à 10, 20 ou 30 minutes, réponse Pars dans environ X minutes, recalculée si la file accélère ou bloque. Pas de géolocalisation en V1.

### 9.4 Actions pro

- **Suivant** : termine le service en cours, appelle le prochain présent, déclenche l'alerte du client suivant concerné
- **Absent** : met le ticket en pause, réinsertion après 2 passages, deuxième absence égale annulation selon réglage du commerce
- **Pause** : file en pause visible côté client, reprise en un tap
- **Priorité forcée** : possible, motif obligatoire, visible dans le journal du propriétaire
- **Prêt** pour les métiers objet déposé : déclenche le SMS de retrait

Le clic Suivant déclenche la valeur, alerte au client suivant. C'est l'incitation naturelle à cliquer.

### 9.5 Affiche QR

- Emplacements : vitrine pour le passant, comptoir pour l'arrivant, miroir ou salle d'attente pour le client assis
- Un seul QR par emplacement avec source tracée, même page de destination
- Texte bénéfice en darija, exemple barbier : MA TB9ACH TSENNA, Chouf ch7al ba9i 9oddamk, Khoud noubtek daba wla men be3d, Scan b telephonek, bla application
- Logo et nom du commerce bien visibles, URL courte imprimée sous le QR, pied Propulsé par Noubtech.ma en gratuit
- QR de 8 cm minimum, hauteur des yeux, contraste fort
- Kit de lancement remis en main : affiche A4 plastifiée, 2 stickers, 1 chevalet comptoir, générés avec le logo du commerce
- Sécurité : le client doit reconnaître le nom du commerce sur la page avant de laisser son numéro, protection contre les stickers QR frauduleux collés par-dessus

Langue de l'affiche selon secteur, à trancher : darija latin pour barbier et jeunes commerces, arabe et français pour médecin, labo et agences.

### 9.6 Téléphone et WhatsApp

- Le numéro de téléphone est l'identité du propriétaire et des utilisateurs internes, confirmation par code
- Numéros marocains normalisés automatiquement, 06 et 07 convertis en +212
- WhatsApp manuel gratuit en V1 : liens préremplis envoyés par un humain, invitation d'utilisateur, lien de file envoyé par la secrétaire, bouton WhatsApp sur ticket absent avec message déjà écrit, partage du ticket
- WhatsApp automatique hors V1 : API officielle, modèles approuvés, coût par conversation, accord du client. Jamais d'automatisation sauvage sur numéro personnel, risque de bannissement
- Téléphone client optionnel, requis seulement pour recevoir l'alerte SMS. Aucun code de confirmation client par défaut. Option par secteur : confirmation du numéro exigée pour réserver une tranche quand l'absence coûte cher

### 9.7 Notifications

Hiérarchie :

1. Page web en direct, gratuite, position et fourchette en temps réel
2. SMS, alerte critique automatique, plus qu'une personne devant toi, objet prêt, résultats prêts, payée par les packs
3. WhatsApp automatique, plus tard si rentable et approuvé
4. Email, propriétaire seulement, factures et récapitulatif hebdomadaire
5. Push, plus tard si installation de la web app, jamais obligatoire

Côté pro, alertes limitées : file pleine, nouvelle réservation de tranche, pack SMS bas pour le propriétaire, file sans clic depuis trop longtemps. Jamais une notification par ticket.

SMS : expéditeur NOUBTECH au début, nom du commerce dans le texte, sans accents pour tenir en un segment, un seul SMS par ticket par défaut.

### 9.8 White label et publicité

- Gratuit : logo du commerce, page Noubtech, publicité discrète en bas de la page client, jamais sur l'écran pro, jamais un concurrent direct du commerce
- Dès le premier pack SMS : logo en grand, couleurs du commerce, adresse noubtech.ma/nomducommerce, affiche au logo du commerce
- White label total ultérieur : domaine propre, zéro publicité, pied Noubtech retiré
- Le pied Propulsé par Noubtech.ma sur l'affiche gratuite est le canal d'acquisition : chaque affiche recrute des clients et le commerçant voisin

### 9.9 Journal et statistiques

- Journal signé : qui a cliqué Suivant, Absent, ajouté, fait passer en priorité, fermé la file, et quand
- Statistiques propriétaire : tickets par jour et par source, durée réelle médiane, taux d'absence, tranches demandées, SMS consommés
- Aucune statistique pour secrétaire et employé

## 10. Monétisation

Hypothèses à valider sur le terrain :

- Publicité côté client final dès le départ, le professionnel ne voit jamais la pub
- 20 SMS offerts à la création
- Packs prépayés : 100 SMS à 99 DH, 300 SMS à 249 DH, 1 000 SMS à 699 DH
- Utilisateurs d'équipe illimités et white label avancé dès le premier pack
- Aucun abonnement, le pack ne périme pas rapidement, règle exacte à trancher

Le SMS est le produit payant naturel : il a un coût réel, une valeur visible, et les métiers objet déposé et résultats prêts le consomment sans éducation.

## 11. Design system

Logo : ticket violet avec flèche blanche, ticket corail derrière, noubtech en violet, .ma en corail. Le ticket dit le tour, la flèche dit l'avancement.

| Couleur | Code | Usage |
| --- | --- | --- |
| Violet Noubtech | #4B1245 | Titres, en-têtes, confiance |
| Violet profond | #2E0A2B | Fonds sombres, pied d'affiche |
| Corail Noubtech | #F0563F | Accent, grands éléments, avancement |
| Corail foncé | #C93A2A | Boutons d'action, texte blanc dessus |
| Fond lavande | #FAF6FA | Fond de page |
| Violet clair | #EFE6F0 | Encadrés, chips inactives |
| Encre | #24101F | Texte principal |
| Texte secondaire | #6B5A68 | Informations secondaires |
| Bordures | #E7DCE7 | Séparations |
| Succès, présent | #0E7C5B sur #E3F4EE | File en mouvement, présent |
| En route, info | #2F5D8A sur #E8F0F8 | Client en route |
| Attention, pause | #9A6206 sur #FFF3D6 | Pause, attente longue, invité |
| Absent, danger | #B3261E sur #FDECEA | Absent, annulation |

Règles :

- Jamais de petit texte blanc sur corail vif, contraste insuffisant, boutons pleins en corail foncé
- Le violet porte la confiance, le corail porte l'action
- Carte ticket client avec encoches latérales comme l'icône du logo, coins arrondis, boutons en pilule, gros boutons tactiles
- Titres arrondis et gras dans l'esprit du logo, texte courant simple et lisible
- Déclinaisons logo à produire : fond transparent, icône ticket seule pour favicon et avatar, version blanche pour fonds violets
- Langue interface : darija latin et français simple, arabe à prévoir selon secteur

## 12. Modèle de données

Entités principales :

- **Commerce** : nom, slug, métier, ville, quartier, logo, couleurs, horaires, durée moyenne, tranches, statut file
- **Utilisateur** : numéro de téléphone normalisé, nom
- **MembreCommerce** : utilisateur, commerce, rôle, permissions personnalisées, ressources assignées, statut invité, actif, suspendu, retiré
- **Invitation** : membre visé, numéro, jeton unique, expiration, statut
- **Ressource** : commerce, nom, chaise, guichet, box, active ou en pause
- **Ticket** : commerce, ressource, prénom, téléphone optionnel, service, source, type daba ou tranche, statut, horodatages de chaque statut, position calculée
- **Réservation** : ticket de tranche, date, tranche, capacité consommée
- **Événement journal** : commerce, membre auteur, action, ticket concerné, motif si priorité, horodatage
- **Pack SMS** : commerce, solde, mouvements, alertes envoyées
- **Affiche** : commerce, emplacement, source QR, version du visuel

## 13. Règles métier

- Ordre de file strictement chronologique, tickets manuels et numériques mélangés par heure de création, sauf priorité de tranche et priorité forcée journalisée
- Ticket daba non confirmé présent : garde sa position, si appelé absent il passe en pause et revient après 2 passages
- Deuxième absence : annulation, réglable par le commerce
- Client qui retarde : recul volontaire de 2 positions, une fois par ticket
- Doublon : même numéro, un seul ticket actif par commerce, proposition de retrouver le ticket existant
- File fermée ou en pause : aucun nouveau ticket daba, réservation de tranche toujours possible
- Capacité de tranche pleine : tranche affichée complète, proposition des tranches suivantes
- Noms publics masqués : numéro de ticket et initiale, jamais le nom complet ni le téléphone en public
- Photo du QR partagée : acceptée comme distribution, le statut non confirmé et la règle d'absence protègent la file. Code de présence quotidien seulement si abus constaté

## 14. Exigences non fonctionnelles

- **Performance** : page client légère, ouverture rapide sur connexion mobile faible, mise à jour de position quasi temps réel
- **Disponibilité** : le service doit tenir les heures de pointe du samedi, dégradation honnête plutôt que fausse information
- **Sécurité** : codes de confirmation à usage unique, limitation des tentatives, liens d'invitation uniques et expirants, sessions révocables, vérification des droits côté serveur à chaque action
- **Données personnelles** : numéros clients utilisés uniquement pour la file et les alertes du commerce concerné, pas de revente, pas d'export en V1, conformité loi marocaine 09-08 à cadrer
- **Accessibilité** : gros boutons, contraste vérifié, utilisable les mains occupées, lisible en plein soleil pour l'affiche
- **Coûts** : codes de confirmation et SMS sont le coût variable principal, limitation anti-abus dès le départ

## 15. Métriques et validation

Validation terrain proposée :

- 20 barbiers équipés en main propre, kit collé avec eux, aucune relance
- Jour 14 : si 10 utilisent encore seuls, on continue. Sinon on corrige l'usage avant de coder plus

Métriques d'activation :

- Affiche collée, premier ticket réel sous 24 heures
- 5 tickets la première semaine
- Encore actif au jour 7 sans relance
- Clics Suivant réguliers, fraîcheur de la file

Métriques produit :

- Tickets par commerce et par source, vitrine, comptoir, WhatsApp, Instagram
- Part de clients laissant leur téléphone
- Écart estimation et réel, objectif 80 pour cent dans la fourchette
- Taux d'absence et de remplissage des places libérées
- Conversion pack SMS après les 20 offerts, réachat
- Utilisateurs d'équipe ajoutés par commerce

## 16. Risques

- **Le pro ne clique pas Suivant** : atténué par l'alerte déclenchée par le clic, l'écran comptoir à un bouton, la confirmation client Je passe, la dégradation honnête de l'estimation
- **Estimation fausse, confiance perdue** : fourchette large et vraie plutôt que précise et fausse, durées réelles médianes
- **Injustice perçue** : client sans téléphone oublié, priorité d'ami, atténué par ajout manuel rapide, journal et motif obligatoire
- **Abus de tickets à distance** : statut non confirmé, règle d'absence, un ticket actif par numéro
- **Coût SMS et codes** : limitation des envois, un SMS par ticket, packs prépayés
- **Homonyme** : un NOUBtech existe en Égypte dans le logiciel, domaine noubtech.com pris. Vérifier domaine .ma, handles réseaux et marque OMPIC avant impression en quantité
- **Dépendance WhatsApp** : manuel gratuit en V1, aucune automatisation sauvage, API officielle seulement plus tard

## 17. Roadmap

- **Phase 0, verrouillage** : réserver noubtech.ma et variantes, handles, vérification marque, déclinaisons du logo, choix du fournisseur SMS
- **Phase 1, preuve barbier** : V1 file directe, tranches, affiche, équipe et rôles, alertes SMS, test 20 barbiers
- **Phase 2, métiers objet et rendez-vous** : statut Prêt, confirmation de tranche, remplissage de place libérée, modèles lavage, garage, dentiste, labo
- **Phase 3, monétisation** : packs SMS en libre-service, publicité client structurée, white label avancé
- **Phase 4, extension** : WhatsApp automatique si rentable, push optionnel, nouveaux secteurs, autres villes

## 18. Critères d'acceptation V1

- Un passant scanne l'affiche et prend son tour en moins de 10 secondes sans créer de compte
- Le propriétaire crée son commerce en moins de 3 minutes et voit son affiche générée
- Le propriétaire ajoute sa secrétaire par numéro, elle entre par invitation WhatsApp et code, sans mot de passe
- La secrétaire gère toute la file, numéros masqués, aucun accès argent ni équipe
- L'employé ne voit que sa ressource et ne peut cliquer Suivant que pour elle
- Un clic Suivant met à jour la position du client en quasi temps réel
- Quand il reste une personne devant le client avec téléphone, un seul SMS part et le solde baisse de 1
- File en pause ou sans clic prolongé : le client voit un état honnête, pas une fausse estimation
- Commerce fermé : réservation pour demain possible depuis l'affiche
- Toute action interne est signée dans le journal

## 19. Questions ouvertes

- Domaine noubtech.ma réservé ou non, variantes noubti.ma et nouba.ma, handles Instagram et TikTok, marque OMPIC
- Prix définitifs des packs SMS et durée de validité du solde
- Fournisseur SMS et codes de confirmation, coût réel par message au Maroc
- Langue de l'affiche par secteur, darija latin, arabe, bilingue
- Ville et commerces exacts du premier test terrain
- Source des annonceurs publicité client et règles d'exclusion par secteur
- Limite exacte d'utilisateurs gratuits par commerce
- Cadre données personnelles, consentement SMS, mentions sur la page client
