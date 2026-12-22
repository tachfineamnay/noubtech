import type {
  Chair,
  DemoState,
  FlashOffer,
  JournalEntry,
  Member,
  MessageLang,
  MetierPreset,
  PaymentMethod,
  PaymentTransaction,
  Perms,
  Person,
  PersonStatus,
  ReviewEntry,
  RoleModel,
  ShopProfile,
  SmsPack,
  TicketProof,
} from '../types';
import { defaultPatternForMetier, defaultWajedSeq, seedWajedItems } from './patternLogic';

export const STORAGE_KEY = 'noubtech_demo_state_v4';
export const CLIENT_CHAIR_ID = 'chaise1';

export const LOGO_URL = '/assets/aistudio/ae230055117cd01d-img-u7540878738995245355-1_23a0d37d.png';
export const QR_URL = '/assets/aistudio/b369a8e782877e40-noubtech_qr_yassine_cb174208.png';

export const METIER_PRESETS: MetierPreset[] = [
  /* ===================== TIER A — Cibles terrain prioritaires ===================== */
  {
    name: 'Réparation téléphone',
    shortName: 'SAV Mobile',
    tier: 'A',
    tierNote: 'Objet déposé · écran ~30 min, batterie ~20 min',
    resourceLabel: 'Atelier',
    defaultShopName: 'Atelier Ofon Tech',
    defaultQuartier: 'Maârif, Casablanca',
    ownerName: 'Yassine',
    staffName: 'Mehdi',
    secretaryName: 'Sara',
    duree: 30,
    heureDebut: '10h',
    heureFin: '21h',
    tranche: '1 heure',
    services: ['Écran (30 min)', 'Batterie (20 min)', 'Diagnostic', 'Port charge'],
    headlineDarija: 'SMS melli ykoun wajed',
    headlineFr: 'Suivez la réparation en direct',
    clientSub: 'Objet déposé · diagnostic & retrait sur SMS',
    workflowHint: 'Dépôt, diagnostic et SMS « prêt » en 1 clic',
    workflowSteps: ['Objet déposé', 'Diagnostic / réparation', 'SMS prêt'],
    waitingLabel: 'En file atelier',
    inProgressLabel: 'Sur l’établi',
    reservationLabel: 'Dépôts prévus',
    reservationSub: 'RDV SAV',
    primaryActionLabel: 'Prêt / Suivant',
    absentActionLabel: 'Non récupéré',
    activeStatusLabel: 'En cours',
    readyNoticeLabel: 'SMS « prêt » envoyé au client',
    detailLabel: 'Appareil / panne',
    detailPlaceholder: 'Ex: iPhone 15 · Écran',
    modeNowLabel: 'Déposer maintenant',
    modeNowSub: 'Ticket SAV immédiat',
    modeLaterLabel: 'Réserver un dépôt',
    modeLaterSub: 'Créneau express',
    smsTriggerLabel: 'SMS auto quand l’appareil est prêt',
    smsTemplate: 'NOUBTECH : {shop}, votre {detail} est prêt pour retrait.',
    priorityMotifs: ['Écran express (30 min)', 'Pro / urgent', 'Garantie SAV', 'Batterie rapide'],
    posterPlacements: ['Comptoir SAV', 'Vitrine', 'Atelier'],
    adTitle: 'Accessoires Tech à côté :',
    adBody: 'verre trempé posé en 2 min offert avec votre ticket retrait.',
    seedQueue1: [
      { name: 'Omar', detail: 'iPhone 15 Pro · Écran (30 min)', service: 'Écran (30 min)', status: 'en_cours', since: 14, phone: '06 61 12 34 56' },
      { name: 'Youssef', detail: 'Samsung S24 · Batterie (20 min)', service: 'Batterie (20 min)', status: 'present', phone: '06 70 12 45 12', source: 'vitrine' },
      { name: 'Salim', detail: 'Xiaomi 13 · Diagnostic', service: 'Diagnostic', status: 'present', phone: '06 71 88 03 90', source: 'comptoir' },
    ],
    seedQueue2: [
      { name: 'Karim', detail: 'iPhone 13 · Port charge', service: 'Port charge', status: 'en_cours', since: 9, phone: '06 64 55 21 09' },
      { name: 'Adam', detail: 'MacBook Air · Diagnostic', service: 'Diagnostic', status: 'en_route', phone: '06 66 40 21 77', source: 'whatsapp' },
    ],
    seedReservations: [
      { name: 'Nabil', slot: "Aujourd'hui 18h à 19h", detail: 'iPhone 14 · Écran', phone: '06 66 14 52 38' },
      { name: 'Rami', slot: "Aujourd'hui 19h à 20h", detail: 'S23 Ultra · Batterie', phone: '06 67 71 09 84' },
    ],
    seedLog1: 'a démarré iPhone 15 Pro · Écran (Atelier 1)',
    seedLog2: 'a planifié le dépôt de Nabil (18h à 19h)',
  },
  {
    name: 'Lavage auto & detailing',
    shortName: 'Lavage auto',
    tier: 'A',
    tierNote: 'Rush week-end · mode 1 tap sans réceptionniste',
    resourceLabel: 'Box',
    defaultShopName: 'Aqua Shine Detailing',
    defaultQuartier: 'Anfa, Casablanca',
    ownerName: 'Tariq',
    staffName: 'Badr',
    secretaryName: 'Amine',
    duree: 30,
    heureDebut: '9h',
    heureFin: '20h',
    tranche: '1 heure',
    services: ['Lavage ext.', 'Complet', 'Intérieur', 'Detailing'],
    headlineDarija: 'Melli twejed ngoulo lik',
    headlineFr: 'Récupérez votre véhicule dès qu’il brille',
    clientSub: 'Véhicule déposé · SMS prêt même sans accueil',
    workflowHint: 'Mode rapide 1 tap — pensé sans réceptionniste',
    workflowSteps: ['Véhicule déposé', 'Lavage en box', 'SMS véhicule prêt'],
    waitingLabel: 'En file lavage',
    inProgressLabel: 'Dans les box',
    reservationLabel: 'Créneaux detailing',
    reservationSub: 'À venir',
    primaryActionLabel: 'Véhicule prêt',
    absentActionLabel: 'Non présenté',
    activeStatusLabel: 'En lavage',
    readyNoticeLabel: 'SMS « véhicule prêt » envoyé',
    detailLabel: 'Véhicule / formule',
    detailPlaceholder: 'Ex: Golf 8 · Complet',
    modeNowLabel: 'Déposer mon véhicule',
    modeNowSub: 'Rush sans attente',
    modeLaterLabel: 'Réserver un créneau',
    modeLaterSub: 'Soin ou detailing',
    smsTriggerLabel: '1 SMS auto dès la sortie du box',
    smsTemplate: 'NOUBTECH : {shop}, votre {detail} est prêt à récupérer.',
    priorityMotifs: ['Client abonné', 'Formule express', 'Retard rattrapé', 'Livraison pro'],
    posterPlacements: ['Entrée lavage', 'Zone dépôt', 'Salle d’attente'],
    adTitle: 'Café du Boulevard à 1 min :',
    adBody: 'espresso offert pendant que votre véhicule passe au box.',
    seedQueue1: [
      { name: 'Hamza', detail: 'Golf 8 · Complet', service: 'Complet', status: 'en_cours', since: 18, phone: '06 61 44 21 09' },
      { name: 'Sami', detail: 'Dacia Duster · Lavage ext.', service: 'Lavage ext.', status: 'present', phone: '06 72 19 88 31', source: 'vitrine' },
      { name: 'Walid', detail: 'Peugeot 3008 · Intérieur', service: 'Intérieur', status: 'en_route', phone: '06 65 90 12 45', source: 'comptoir' },
    ],
    seedQueue2: [
      { name: 'Rania', detail: 'Audi Q3 · Detailing', service: 'Detailing', status: 'en_cours', since: 25, phone: '06 63 87 10 22' },
      { name: 'Oussama', detail: 'BMW X1 · Complet', service: 'Complet', status: 'present', phone: '06 68 54 11 90', source: 'whatsapp' },
    ],
    seedReservations: [
      { name: 'Nour', slot: "Aujourd'hui 17h à 18h", detail: 'Mercedes GLC · Detailing', phone: '06 66 32 10 98' },
      { name: 'Yanis', slot: "Aujourd'hui 18h à 19h", detail: 'Tiguan · Complet', phone: '06 61 77 43 21' },
    ],
    seedLog1: 'a lancé le lavage de Golf 8 · Complet (Box 1)',
    seedLog2: 'a validé le créneau detailing de Nour (17h)',
  },
  {
    name: 'Restaurant & brunch',
    shortName: 'Resto & brunch',
    tier: 'A',
    tierNote: 'Liste d’attente table · annulation anti no-show',
    resourceLabel: 'Zone',
    defaultShopName: 'Maison Atlas Brunch',
    defaultQuartier: 'Guéliz, Marrakech',
    ownerName: 'Salma',
    staffName: 'Ilyas',
    secretaryName: 'Lina',
    duree: 25,
    heureDebut: '9h',
    heureFin: '22h',
    tranche: '30 minutes',
    services: ['Table 2 pers.', 'Table 4 pers.', 'Terrasse', 'Brunch'],
    headlineDarija: 'Ta table sans attendre debout',
    headlineFr: 'Liste d’attente en direct, zéro attente debout',
    clientSub: 'Annulation en 1 tap proposée tout de suite',
    workflowHint: 'Anti no-show · libération immédiate de table',
    workflowSteps: ['Inscrit à l’entrée', 'Table se libère', 'SMS + confirm.'],
    waitingLabel: 'Groupes en attente',
    inProgressLabel: 'Appelés / en cours',
    reservationLabel: 'Tables réservées',
    reservationSub: 'À confirmer',
    primaryActionLabel: 'Appeler table',
    absentActionLabel: 'No-show',
    activeStatusLabel: 'Installée',
    readyNoticeLabel: 'SMS « table prête » envoyé',
    detailLabel: 'Couverts / zone',
    detailPlaceholder: 'Ex: 4 pers. · Terrasse',
    modeNowLabel: 'Liste d’attente',
    modeNowSub: 'Prochaine table libre',
    modeLaterLabel: 'Réserver une table',
    modeLaterSub: 'Tranche brunch / soir',
    cancelHint: 'Empêchement ? Libère ta table en 1 tap pour les prochains clients.',
    smsTriggerLabel: '1 SMS auto dès qu’une table se libère',
    smsTemplate: 'NOUBTECH : {shop}, votre table ({detail}) est prête ! Merci de confirmer sous 10 min.',
    priorityMotifs: ['Famille / poussette', 'Table libérée', 'Réservation confirmée', 'VIP terrasse'],
    posterPlacements: ['Entrée terrasse', 'Comptoir', 'Menu QR'],
    adTitle: 'Librairie & Concept Store :',
    adBody: 'à 80 m — parcourez la sélection pendant qu’on prépare votre table.',
    seedQueue1: [
      { name: 'Chloé & Adam', detail: '2 pers. · Terrasse brunch', service: 'Terrasse', status: 'en_cours', since: 11, phone: '06 61 92 40 11' },
      { name: 'Mehdi (famille)', detail: '4 pers. · Terrasse', service: 'Table 4 pers.', status: 'present', phone: '06 70 33 19 82', source: 'vitrine' },
      { name: 'Inès', detail: '2 pers. · Brunch', service: 'Brunch', status: 'en_route', phone: '06 71 45 22 08', source: 'comptoir' },
    ],
    seedQueue2: [
      { name: 'Yacine', detail: '3 pers. · Intérieur', service: 'Table 4 pers.', status: 'en_cours', since: 6, phone: '06 64 21 90 33' },
      { name: 'Sofia', detail: '2 pers. · Intérieur', service: 'Table 2 pers.', status: 'present', phone: '06 66 18 77 50', source: 'whatsapp' },
    ],
    seedReservations: [
      { name: 'Kenza', slot: "Aujourd'hui 13h à 14h", detail: '4 pers. · Brunch', phone: '06 66 90 12 11' },
      { name: 'Omar B.', slot: "Aujourd'hui 20h à 21h", detail: '6 pers. · Terrasse', phone: '06 67 22 89 40' },
    ],
    seedLog1: 'a appelé Chloé & Adam · 2 pers. (Zone 1)',
    seedLog2: 'a noté une annulation libérée instantanément',
  },
  {
    name: 'Opticien en chaîne',
    shortName: 'Opticien',
    tier: 'A',
    tierNote: 'Examen sur RDV · lunettes prêtes 24–72h',
    resourceLabel: 'Pôle',
    defaultShopName: 'Lapaire Studio Maârif',
    defaultQuartier: 'Maârif, Casablanca',
    ownerName: 'Dr. Kenza',
    staffName: 'Ayoub',
    secretaryName: 'Hiba',
    duree: 20,
    heureDebut: '9h',
    heureFin: '20h',
    tranche: '30 minutes',
    services: ['Examen de vue', 'Retrait lunettes', 'Ajustage', 'Lentilles'],
    headlineDarija: 'Examen w retrait bla intidar',
    headlineFr: 'Examens de vue & retrait lunettes sur SMS',
    clientSub: 'Lunettes prêtes sous 24 à 72h · notification WhatsApp / SMS',
    workflowHint: 'Examens sur RDV & retraits prêts sous 24–72h',
    workflowSteps: ['Examen / commande', 'Montage 24–72h', 'SMS retrait'],
    waitingLabel: 'Patients en attente',
    inProgressLabel: 'En examen / retrait',
    reservationLabel: 'Examens & retraits',
    reservationSub: '24–72h',
    primaryActionLabel: 'Appeler / Prêt',
    absentActionLabel: 'Absent',
    activeStatusLabel: 'En cours',
    readyNoticeLabel: 'SMS / WhatsApp retrait envoyé',
    detailLabel: 'Motif / dossier',
    detailPlaceholder: 'Ex: Examen vue · Myopie',
    modeNowLabel: 'Retrait / ajustage',
    modeNowSub: 'Passage rapide comptoir',
    modeLaterLabel: 'Réserver un examen',
    modeLaterSub: 'Bilan vue 20 min',
    smsTriggerLabel: 'SMS / WhatsApp auto dès lunettes prêtes',
    smsTemplate: 'NOUBTECH : {shop}, votre commande ({detail}) est prête au retrait (valable 30 j).',
    priorityMotifs: ['Retrait express', 'RDV confirmé', 'Enfant / senior', 'Casse monture'],
    posterPlacements: ['Comptoir retrait', 'Vitrine', 'Salle examen'],
    adTitle: 'Partenaire santé Maârif :',
    adBody: 'contrôle tension gratuit à la pharmacie voisine en attendant.',
    seedQueue1: [
      { name: 'Mouna', detail: 'Examen de vue complet', service: 'Examen de vue', status: 'en_cours', since: 12, phone: '06 61 55 81 02' },
      { name: 'Reda', detail: 'Correction progressive · 20 min', service: 'Examen de vue', status: 'present', phone: '06 70 88 23 19', source: 'vitrine' },
      { name: 'Saloua', detail: 'Essai lentilles', service: 'Lentilles', status: 'en_route', phone: '06 71 22 90 15', source: 'comptoir' },
    ],
    seedQueue2: [
      { name: 'Amine', detail: 'Lunettes prêtes (48h)', service: 'Retrait lunettes', status: 'en_cours', since: 4, phone: '06 64 11 76 44' },
      { name: 'Nadia', detail: 'Ajustage monture', service: 'Ajustage', status: 'present', phone: '06 66 31 09 28', source: 'whatsapp' },
    ],
    seedReservations: [
      { name: 'Zakaria', slot: "Aujourd'hui 16h à 17h", detail: 'Examen de vue', phone: '06 66 14 52 38' },
      { name: 'Meryem', slot: 'Demain 10h à 11h', detail: 'Retrait lunettes (24–72h)', phone: '06 67 71 09 84' },
    ],
    seedLog1: 'a envoyé le SMS retrait lunettes à Amine (Pôle 2)',
    seedLog2: 'a confirmé l’examen de vue de Zakaria (16h)',
  },
  {
    name: 'Clinique vétérinaire',
    shortName: 'Vétérinaire',
    tier: 'A',
    tierNote: 'RDV + urgences sans RDV · secrétariat',
    resourceLabel: 'Salle',
    defaultShopName: 'Clinique Vétérinaire Anfa',
    defaultQuartier: 'Anfa, Casablanca',
    ownerName: 'Dr. Salma',
    staffName: 'Dr. Karim',
    secretaryName: 'Mina',
    duree: 25,
    heureDebut: '9h',
    heureFin: '19h',
    tranche: '30 minutes',
    services: ['Consultation', 'Vaccin', 'Urgence', 'Contrôle'],
    headlineDarija: 'Bla intidar m3a l’animal',
    headlineFr: 'Rendez-vous & urgences suivis en direct',
    clientSub: 'Attente calme dehors ou en voiture avant l’appel',
    workflowHint: 'RDV + tri urgences sans RDV au secrétariat',
    workflowSteps: ['Accueil / tri', 'Urgence prioritaire', 'Appel salle'],
    waitingLabel: 'Patients en attente',
    inProgressLabel: 'En consultation',
    reservationLabel: 'Rendez-vous',
    reservationSub: 'À venir',
    primaryActionLabel: 'Patient suivant',
    absentActionLabel: 'Absent',
    activeStatusLabel: 'En salle',
    readyNoticeLabel: 'SMS d’appel salle envoyé',
    detailLabel: 'Animal / motif',
    detailPlaceholder: 'Ex: Milo (chat) · Vaccin',
    modeNowLabel: 'Sans RDV / Urgence',
    modeNowSub: 'Ticket secrétariat',
    modeLaterLabel: 'Prendre un RDV',
    modeLaterSub: 'Vaccin ou contrôle',
    smsTriggerLabel: '1 SMS auto pour éviter le stress en salle',
    smsTemplate: 'NOUBTECH : {shop}, vous pouvez entrer en salle pour {detail}.',
    priorityMotifs: ['Urgence vitale', 'Douleur aiguë', 'Animal senior', 'RDV confirmé'],
    posterPlacements: ['Accueil', 'Vitrine', 'Salle calme'],
    adTitle: 'Animalerie du Parc à 3 min :',
    adBody: '10 % sur les friandises de récompense après la visite.',
    seedQueue1: [
      { name: 'Sara', detail: 'Milo (chat) · Vaccin', service: 'Vaccin', status: 'en_cours', since: 10, phone: '06 61 12 34 56' },
      { name: 'Youssef', detail: 'Rex (chien) · Urgence patte', service: 'Urgence', status: 'present', phone: '06 70 12 45 12', source: 'comptoir', priorityReason: 'Urgence' },
      { name: 'Camille', detail: 'Luna (chat) · Contrôle', service: 'Contrôle', status: 'en_route', phone: '06 71 88 03 90', source: 'whatsapp' },
    ],
    seedQueue2: [
      { name: 'Taha', detail: 'Max (chien) · Consultation', service: 'Consultation', status: 'en_cours', since: 16, phone: '06 64 55 21 09' },
      { name: 'Dounia', detail: 'Simba (chat) · Rappel', service: 'Vaccin', status: 'present', phone: '06 66 40 21 77', source: 'vitrine' },
    ],
    seedReservations: [
      { name: 'Nabil', slot: "Aujourd'hui 17h à 18h", detail: 'Rocky · Vaccin annuel', phone: '06 66 14 52 38' },
      { name: 'Amina', slot: "Aujourd'hui 18h à 19h", detail: 'Nala · Contrôle post-op', phone: '06 67 71 09 84' },
    ],
    seedLog1: 'a passé Rex · Urgence en priorité (Salle 1)',
    seedLog2: 'a confirmé le RDV de Nabil (17h à 18h)',
  },
  {
    name: 'Auto-école',
    shortName: 'Auto-école',
    tier: 'A',
    tierNote: 'Moniteurs & véhicules · élèves absents & rappels',
    resourceLabel: 'Véhicule',
    defaultShopName: 'Auto-École Horizon',
    defaultQuartier: 'Agdal, Rabat',
    ownerName: 'Hassan',
    staffName: 'Mehdi',
    secretaryName: 'Asmae',
    duree: 45,
    heureDebut: '8h',
    heureFin: '19h',
    tranche: '1 heure',
    services: ['Conduite ville', 'Créneau / parking', 'Code', 'Simulation examen'],
    headlineDarija: 'Ta séance w rappel auto',
    headlineFr: 'Planning moniteurs, véhicules & rappels élèves',
    clientSub: 'Suivi clair de ta séance + rappel anti-absence',
    workflowHint: 'Ressources véhicules/moniteurs & rappels élèves',
    workflowSteps: ['Rappel élève', 'Départ véhicule', 'Fin / absent'],
    waitingLabel: 'Élèves prévus',
    inProgressLabel: 'En circulation',
    reservationLabel: 'Créneaux conduite',
    reservationSub: 'À confirmer',
    primaryActionLabel: 'Séance suivante',
    absentActionLabel: 'Élève absent',
    activeStatusLabel: 'En leçon',
    readyNoticeLabel: 'Rappel SMS envoyé à l’élève',
    detailLabel: 'Leçon / examen',
    detailPlaceholder: 'Ex: Conduite ville · Permis B',
    modeNowLabel: 'Confirmer ma présence',
    modeNowSub: 'Je suis au point RDV',
    modeLaterLabel: 'Réserver une heure',
    modeLaterSub: 'Avec moniteur dispo',
    smsTriggerLabel: 'Rappel SMS automatique avant la leçon',
    smsTemplate: 'NOUBTECH : {shop}, rappel pour votre séance ({detail}) dans 15 min.',
    priorityMotifs: ['Examen proche', 'Rattrapage absence', 'Créneau urgence', 'Moniteur remplacé'],
    posterPlacements: ['Bureau accueil', 'Vitrine', 'Salle de code'],
    adTitle: 'Papeterie Agdal :',
    adBody: 'livret de code révisé & photocopies dossier à 2 min.',
    seedQueue1: [
      { name: 'Yasmine', detail: 'Clio 5 · Conduite ville', service: 'Conduite ville', status: 'en_cours', since: 22, phone: '06 61 30 98 11' },
      { name: 'Othmane', detail: 'Clio 5 · Créneau / parking', service: 'Créneau / parking', status: 'present', phone: '06 70 41 22 09', source: 'comptoir' },
      { name: 'Salma', detail: 'Clio 5 · Simulation examen', service: 'Simulation examen', status: 'en_route', phone: '06 71 19 88 04', source: 'whatsapp' },
    ],
    seedQueue2: [
      { name: 'Anas', detail: 'Peugeot 208 · Conduite ville', service: 'Conduite ville', status: 'en_cours', since: 15, phone: '06 64 90 12 31' },
      { name: 'Ghita', detail: 'Peugeot 208 · Code', service: 'Code', status: 'present', phone: '06 66 28 77 45', source: 'vitrine' },
    ],
    seedReservations: [
      { name: 'Rami', slot: "Aujourd'hui 17h à 18h", detail: 'Simulation examen', phone: '06 66 14 52 38' },
      { name: 'Houda', slot: 'Demain 9h à 10h', detail: 'Conduite ville', phone: '06 67 71 09 84' },
    ],
    seedLog1: 'a envoyé le rappel SMS à Othmane (Clio 5)',
    seedLog2: 'a marqué une séance précédente en rattrapage',
  },

  /* ===================== TIER B — Porteurs, phase suivante ===================== */
  {
    name: 'Padel & foot à 5',
    shortName: 'Padel / Foot',
    tier: 'B',
    tierNote: 'Liste d’attente annulation terrain',
    resourceLabel: 'Terrain',
    defaultShopName: 'Urban Padel Club',
    defaultQuartier: 'Bouskoura, Casablanca',
    ownerName: 'Ziad',
    staffName: 'Karim',
    secretaryName: 'Rim',
    duree: 60,
    heureDebut: '9h',
    heureFin: '22h',
    tranche: '1 heure',
    services: ['Padel 1h', 'Padel 1h30', 'Foot à 5', 'Liste annulation'],
    headlineDarija: 'Terrain khwa ? Khoud blastek',
    headlineFr: 'Liste d’attente sur créneaux annulés',
    clientSub: 'Complément idéal lorsqu’un créneau se libère',
    workflowHint: 'Liste d’attente annulation sur créneaux pleins',
    workflowSteps: ['Complet', 'Annulation', 'SMS groupe suivant'],
    waitingLabel: 'Équipes en attente',
    inProgressLabel: 'Terrains joués',
    reservationLabel: 'Créneaux demandés',
    reservationSub: 'À confirmer',
    primaryActionLabel: 'Proposer terrain',
    absentActionLabel: 'Refusé',
    activeStatusLabel: 'En match',
    readyNoticeLabel: 'SMS « terrain libre » envoyé',
    detailLabel: 'Format / niveau',
    detailPlaceholder: 'Ex: Padel · 4 joueurs',
    modeNowLabel: 'Attente annulation',
    modeNowSub: 'Alerte si un terrain libère',
    modeLaterLabel: 'Créneau soir',
    modeLaterSub: 'Selon dispo',
    smsTriggerLabel: '1 SMS dès qu’un terrain se libère',
    smsTemplate: 'NOUBTECH : {shop}, un créneau {detail} vient de se libérer !',
    priorityMotifs: ['Membre club', 'Tournoi', 'Créneau payé', 'Groupe prêt'],
    posterPlacements: ['Accueil club', 'Terrains', 'Vestiaires'],
    adTitle: 'Bar Sportif du Club :',
    adBody: 'boissons fraîcheur prêtes après le match.',
    seedQueue1: [
      { name: 'Team Atlas', detail: 'Padel · 4 joueurs', service: 'Padel 1h', status: 'en_cours', since: 35, phone: '06 61 10 20 30' },
      { name: 'Team Anfa', detail: 'Padel · niveau 3', service: 'Liste annulation', status: 'present', phone: '06 70 40 50 60', source: 'whatsapp' },
    ],
    seedQueue2: [
      { name: 'Club 5v5', detail: 'Foot à 5 · 10 joueurs', service: 'Foot à 5', status: 'en_cours', since: 20, phone: '06 64 70 80 90' },
      { name: 'Amine & Co', detail: 'Foot à 5 · attente', service: 'Liste annulation', status: 'en_route', phone: '06 66 15 25 35', source: 'comptoir' },
    ],
    seedReservations: [
      { name: 'Léo', slot: "Aujourd'hui 19h à 20h", detail: 'Padel 1h', phone: '06 66 14 52 38' },
    ],
    seedLog1: 'a alerté Team Anfa suite à une annulation',
    seedLog2: 'a enregistré une demande soir (19h)',
  },
  {
    name: 'Location auto aéroport',
    shortName: 'Location auto',
    tier: 'B',
    tierNote: 'Flux comptoir & préparation documents',
    resourceLabel: 'Guichet',
    defaultShopName: 'Atlas Rent CMN',
    defaultQuartier: 'Aéroport Mohammed V',
    ownerName: 'Rachid',
    staffName: 'Simo',
    secretaryName: 'Kenza',
    duree: 15,
    heureDebut: '8h',
    heureFin: '22h',
    tranche: '30 minutes',
    services: ['Retrait contrat', 'Vérif. documents', 'Retour clé', 'Upgrade'],
    headlineDarija: 'Guichet bla zham',
    headlineFr: 'File comptoir fluide dès la sortie d’avion',
    clientSub: 'Préparez permis & passeport avant l’appel',
    workflowHint: 'Flux comptoir, documents & remise de clés',
    workflowSteps: ['Arrivée vol', 'Vérif. contrat', 'Remise clés'],
    waitingLabel: 'Voyageurs en attente',
    inProgressLabel: 'Au guichet',
    reservationLabel: 'Vols attendus',
    reservationSub: 'À venir',
    primaryActionLabel: 'Client suivant',
    absentActionLabel: 'Absent',
    activeStatusLabel: 'Au guichet',
    readyNoticeLabel: 'SMS d’appel guichet envoyé',
    detailLabel: 'Vol / catégorie',
    detailPlaceholder: 'Ex: Vol AT750 · Compacte',
    modeNowLabel: 'Prendre un ticket',
    modeNowSub: 'Retrait ou retour',
    modeLaterLabel: 'Signaler mon vol',
    modeLaterSub: 'Arrivée prévue',
    smsTriggerLabel: '1 SMS auto pour se présenter au guichet',
    smsTemplate: 'NOUBTECH : {shop}, présentez-vous au guichet avec vos documents ({detail}).',
    priorityMotifs: ['Vol retardé', 'VIP / Famille', 'Contrat prêt', 'Retour urgent'],
    posterPlacements: ['Hall arrivées', 'Comptoir', 'Parking'],
    adTitle: 'Café Hall Terminal :',
    adBody: 'patientez assis en attendant votre appel au guichet.',
    seedQueue1: [
      { name: 'Marc D.', detail: 'Vol AF1496 · SUV', service: 'Retrait contrat', status: 'en_cours', since: 7, phone: '06 61 44 09 12' },
      { name: 'Sanae', detail: 'Vol AT750 · Citadine', service: 'Vérif. documents', status: 'present', phone: '06 70 81 33 21', source: 'vitrine' },
    ],
    seedQueue2: [
      { name: 'Thomas', detail: 'Retour clé · Clio 5', service: 'Retour clé', status: 'en_cours', since: 4, phone: '06 64 12 87 05' },
    ],
    seedReservations: [
      { name: 'Nadia', slot: "Aujourd'hui 18h à 19h", detail: 'Vol IB330 · Berline', phone: '06 66 14 52 38' },
    ],
    seedLog1: 'a appelé Marc D. (Guichet 1)',
    seedLog2: 'a validé les documents en avance pour Nadia',
  },
  {
    name: 'Pressing premium',
    shortName: 'Pressing',
    tier: 'B',
    tierNote: 'Retrait commande prête sur SMS',
    resourceLabel: 'Comptoir',
    defaultShopName: 'Maison Pressing Soie',
    defaultQuartier: 'Racine, Casablanca',
    ownerName: 'Imane',
    staffName: 'Fatima',
    secretaryName: 'Nour',
    duree: 15,
    heureDebut: '9h',
    heureFin: '20h',
    tranche: '1 heure',
    services: ['Costume', 'Caftan / Soie', 'Express 24h', 'Retrait'],
    headlineDarija: 'Hwayjek wajdin ? SMS yjik',
    headlineFr: 'Notification simple dès que votre commande est prête',
    clientSub: 'Zéro passage inutile au pressing',
    workflowHint: 'Suivi dépôt et notification commande prête',
    workflowSteps: ['Dépôt', 'Traitement', 'SMS retrait'],
    waitingLabel: 'Commandes en cours',
    inProgressLabel: 'En traitement',
    reservationLabel: 'Retraits attendus',
    reservationSub: 'À venir',
    primaryActionLabel: 'Prêt / Retrait',
    absentActionLabel: 'Reporté',
    activeStatusLabel: 'Prêt',
    readyNoticeLabel: 'SMS « commande prête » envoyé',
    detailLabel: 'Pièce / commande',
    detailPlaceholder: 'Ex: Costume 2 pièces',
    modeNowLabel: 'Suivre un dépôt',
    modeNowSub: 'Ticket retrait',
    modeLaterLabel: 'Prévoir un passage',
    modeLaterSub: 'Retrait ou dépôt',
    smsTriggerLabel: '1 SMS dès que la commande est prête',
    smsTemplate: 'NOUBTECH : {shop}, votre commande ({detail}) est prête pour retrait.',
    priorityMotifs: ['Événement / mariage', 'Express 24h', 'Client fidèle', 'Retouche'],
    posterPlacements: ['Comptoir', 'Vitrine', 'Ticket'],
    adTitle: 'Couture & Retouches :',
    adBody: 'ourlet express dans la rue voisine.',
    seedQueue1: [
      { name: 'Yassir', detail: 'Costume 2 pièces', service: 'Costume', status: 'en_cours', since: 15, phone: '06 61 72 34 11' },
      { name: 'Soukaina', detail: 'Caftan soie · délicat', service: 'Caftan / Soie', status: 'present', phone: '06 70 61 43 22', source: 'comptoir' },
    ],
    seedQueue2: [
      { name: 'Kamal', detail: '3 chemises · express', service: 'Express 24h', status: 'en_cours', since: 8, phone: '06 64 33 19 88' },
    ],
    seedReservations: [
      { name: 'Meryem', slot: "Aujourd'hui 18h à 19h", detail: 'Retrait manteau', phone: '06 66 14 52 38' },
    ],
    seedLog1: 'a marqué Costume prêt pour Yassir',
    seedLog2: 'a planifié le retrait de Meryem',
  },
  {
    name: 'Banques & agences',
    shortName: 'Agences / Admin',
    tier: 'B',
    tierNote: 'Flux long · multi-guichets & RDV',
    resourceLabel: 'Guichet',
    defaultShopName: 'Agence Centre-Ville',
    defaultQuartier: 'Boulevard Mohammed V',
    ownerName: 'Directeur',
    staffName: 'Conseiller',
    secretaryName: 'Accueil',
    duree: 20,
    heureDebut: '8h',
    heureFin: '17h',
    tranche: '30 minutes',
    services: ['Conseiller', 'Caisse', 'Retrait carte', 'Dossier pro'],
    headlineDarija: 'Guichet bla zham',
    headlineFr: 'Suivi de ticket multi-guichets sans salle bondée',
    clientSub: 'Attente estimée en direct avant d’arriver',
    workflowHint: 'Architecture multi-guichets & flux long',
    workflowSteps: ['Ticket pris', 'Orientation', 'Appel guichet'],
    waitingLabel: 'Tickets en attente',
    inProgressLabel: 'En entretien',
    reservationLabel: 'RDV conseillers',
    reservationSub: 'Planifiés',
    primaryActionLabel: 'Ticket suivant',
    absentActionLabel: 'Absent',
    activeStatusLabel: 'Au guichet',
    readyNoticeLabel: 'SMS d’appel guichet envoyé',
    detailLabel: 'Objet / dossier',
    detailPlaceholder: 'Ex: Retrait carte',
    modeNowLabel: 'Prendre un ticket',
    modeNowSub: 'Passage guichet',
    modeLaterLabel: 'Prendre RDV',
    modeLaterSub: 'Conseiller dédié',
    smsTriggerLabel: '1 SMS auto à 1 personne devant',
    smsTemplate: 'NOUBTECH : {shop}, présentez-vous au guichet ({detail}).',
    priorityMotifs: ['PMR / Senior', 'RDV confirmé', 'Compte pro', 'Urgence carte'],
    posterPlacements: ['Hall entrée', 'Borne', 'Bureau RDV'],
    adTitle: 'Espace d’attente calme :',
    adBody: 'Wi-Fi visiteur offert pendant votre suivi de ticket.',
    seedQueue1: [
      { name: 'Ticket A-14', detail: 'Retrait carte', service: 'Retrait carte', status: 'en_cours', since: 9, phone: '06 61 00 11 22' },
      { name: 'Ticket A-15', detail: 'Caisse / dépôt', service: 'Caisse', status: 'present', phone: '06 70 00 33 44', source: 'vitrine' },
    ],
    seedQueue2: [
      { name: 'Ticket B-08', detail: 'Conseiller · dossier pro', service: 'Dossier pro', status: 'en_cours', since: 18, phone: '06 64 00 55 66' },
    ],
    seedReservations: [
      { name: 'Hicham', slot: "Aujourd'hui 15h à 16h", detail: 'Rendez-vous crédit', phone: '06 66 14 52 38' },
    ],
    seedLog1: 'a appelé Ticket A-14 (Guichet 1)',
    seedLog2: 'a confirmé le RDV conseiller de Hicham',
  },
];

export const TIER_A_PRESETS = METIER_PRESETS.filter((p) => p.tier === 'A');
export const TIER_B_PRESETS = METIER_PRESETS.filter((p) => p.tier === 'B');

export const SMS_PACKS: SmsPack[] = [
  {
    id: 'pack-100',
    credits: 100,
    priceDh: 99,
    label: '100 SMS',
    subtitle: 'Pour démarrer en douceur',
  },
  {
    id: 'pack-300',
    credits: 300,
    priceDh: 249,
    label: '300 SMS',
    subtitle: 'Le plus choisi en atelier & commerce',
    popular: true,
  },
  {
    id: 'pack-1000',
    credits: 1000,
    priceDh: 699,
    label: '1 000 SMS',
    subtitle: 'Pour chaînes et gros volumes',
  },
];

export const ROLE_LABEL: Record<RoleModel, string> = {
  proprietaire: 'Propriétaire',
  gerant: 'Gérant',
  secretaire: 'Accueil / Secrétaire',
  employe: 'Opérateur',
  lecture: 'Écran TV / Lecture',
};

export const ROLE_SUMMARY: Record<RoleModel, string> = {
  proprietaire: 'Accès complet, équipe, SMS et journal',
  gerant: 'File complète, réservations et invitations',
  secretaire: 'File complète, numéros masqués, pause',
  employe: 'Sa ressource uniquement, action rapide',
  lecture: 'Écran salle d’attente, aucun bouton d’action',
};

export const PRIORITY_MOTIFS = [
  'Urgence',
  'Réservation tranche',
  'Client âgé / PMR',
  'Retard rattrapé',
];

export function defaultPerms(role: RoleModel): Perms {
  switch (role) {
    case 'proprietaire':
    case 'gerant':
      return { voirNumeros: true, pause: true, reservations: true, priorite: true };
    case 'secretaire':
      return { voirNumeros: false, pause: true, reservations: true, priorite: false };
    default:
      return { voirNumeros: false, pause: false, reservations: false, priorite: false };
  }
}

export function getPreset(metier: string): MetierPreset {
  return METIER_PRESETS.find((p) => p.name === metier) ?? METIER_PRESETS[0];
}

export function formatSmsMessage(preset: MetierPreset, shopName: string, detail?: string): string {
  return preset.smsTemplate
    .replace('{shop}', shopName)
    .replace('{detail}', detail?.trim() || 'ticket');
}

export interface PaymentMethodMeta {
  id: PaymentMethod;
  label: string;
  shortLabel: string;
  subtitle: string;
  instant: boolean;
  prefix: string;
  instructions: string;
}

export const PAYMENT_METHODS: PaymentMethodMeta[] = [
  {
    id: 'cash_plus',
    label: 'Cash Plus',
    shortLabel: 'Cash Plus',
    subtitle: 'Code à régler en agence',
    instant: false,
    prefix: 'CP',
    instructions: 'Présente ce code dans n’importe quelle agence Cash Plus sous 48h.',
  },
  {
    id: 'wafacash',
    label: 'Wafacash',
    shortLabel: 'Wafacash',
    subtitle: 'Paiement espèces sécurisé',
    instant: false,
    prefix: 'WF',
    instructions: 'Présente ce code en agence Wafacash ou sur Jibi pour valider.',
  },
  {
    id: 'virement',
    label: 'Virement instantané',
    shortLabel: 'Virement',
    subtitle: 'CIH · Attijari · BCP',
    instant: false,
    prefix: 'VIR',
    instructions: 'RIB démo : 230 780 0000123456789012 45 — indique la référence en motif.',
  },
  {
    id: 'carte',
    label: 'Carte bancaire (CMI)',
    shortLabel: 'Carte CMI',
    subtitle: 'Validation immédiate',
    instant: true,
    prefix: 'CMI',
    instructions: 'Paiement carte marocaine simulé et crédité instantanément.',
  },
];

export function getPaymentMethodMeta(id: PaymentMethod): PaymentMethodMeta {
  return PAYMENT_METHODS.find((m) => m.id === id) ?? PAYMENT_METHODS[0];
}

export function generatePaymentRef(method: PaymentMethod): string {
  const prefix = getPaymentMethodMeta(method).prefix;
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${num}`;
}

export function depositAmountForMetier(metierName: string): number {
  switch (metierName) {
    case 'Restaurant & brunch':
      return 100;
    case 'Padel & foot à 5':
      return 150;
    case 'Auto-école':
      return 100;
    case 'Clinique vétérinaire':
      return 80;
    default:
      return 0;
  }
}

export function buildMapsUrls(shopName: string, quartier: string): {
  googleMaps: string;
  waze: string;
} {
  const q = encodeURIComponent(`${shopName} ${quartier} Maroc`.trim());
  return {
    googleMaps: `https://www.google.com/maps/search/?api=1&query=${q}`,
    waze: `https://waze.com/ul?q=${q}`,
  };
}

export function formatWhatsAppMessage(
  preset: MetierPreset,
  shopName: string,
  detail: string | undefined,
  lang: MessageLang,
  mode: 'ticket' | 'ready' | 'review' | 'offer' = 'ready',
): string {
  const item = detail?.trim() || 'ticket';
  if (mode === 'review') {
    if (lang === 'darija') {
      return `Chokran bzaf ! Kifach kanet l’expérience f ${shopName} ? 3tina ra2yek f 5 secondes.`;
    }
    if (lang === 'bilingue') {
      return `Merci pour votre visite chez ${shopName} ! Chokran — note ton expérience en 5 secondes.`;
    }
    return `Merci pour votre visite chez ${shopName} ! Comment s’est passé votre passage (${item}) ?`;
  }
  if (mode === 'offer') {
    if (lang === 'darija') {
      return `Forsa ! Wahed l’blassa tkhwat f ${shopName} (${item}). Awal wahed ycliqui yakhoudha daba !`;
    }
    if (lang === 'bilingue') {
      return `Créneau libéré chez ${shopName} (${item}) — blassa tkhwat, 1er qui clique la récupère !`;
    }
    return `Bonne nouvelle : une place vient de se libérer chez ${shopName} (${item}). Acceptez en 1 clic pour passer en tête.`;
  }
  if (mode === 'ticket') {
    if (lang === 'darija') {
      return `Salam ! Noubtek f ${shopName} (${item}) tsejlat. Ghadin nsiftou lik WhatsApp melli y9erreb dourk.`;
    }
    if (lang === 'bilingue') {
      return `Salam ! Votre ticket ${shopName} (${item}) est confirmé. Alerte WhatsApp envoyée dès que votre tour approche.`;
    }
    return `Bonjour ! Votre ticket chez ${shopName} (${item}) est confirmé. Confirmez ou libérez votre place en 1 clic ici.`;
  }
  // ready
  if (lang === 'darija') {
    return `${shopName} : ${item} wajed daba ! Confirmi l’arrivée awla chouf l’itinéraire.`;
  }
  if (lang === 'bilingue') {
    return `${shopName} : ${item} est prêt (wajed) ! Merci de confirmer votre venue ou d’ouvrir l’itinéraire.`;
  }
  return formatSmsMessage(preset, shopName, detail).replace(/^NOUBTECH\s*:\s*/i, '');
}

export function computeReviewStats(reviews: ReviewEntry[]): {
  average: number;
  googleCount: number;
  privateCount: number;
  total: number;
} {
  if (reviews.length === 0) {
    return { average: 4.8, googleCount: 0, privateCount: 0, total: 0 };
  }
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  return {
    average: Math.round((sum / reviews.length) * 10) / 10,
    googleCount: reviews.filter((r) => r.channel === 'google_maps').length,
    privateCount: reviews.filter((r) => r.channel === 'prive_patron').length,
    total: reviews.length,
  };
}

export function updateTicketProof(
  state: DemoState,
  chairId: string,
  personId: string,
  proof: TicketProof,
  actor: Member,
  time = formatTimeNow(),
): { next: DemoState; message: string } {
  let targetName = 'client';
  const chairs = state.chairs.map((c) => {
    if (c.id !== chairId) return c;
    return {
      ...c,
      queue: c.queue.map((p) => {
        if (p.id !== personId) return p;
        targetName = p.name;
        return { ...p, proof: { ...proof, updatedAt: time } };
      }),
    };
  });
  const quoteLabel =
    proof.quoteAmountDh && proof.quoteAmountDh > 0
      ? ` · devis ${proof.quoteAmountDh} DH`
      : '';
  return {
    next: {
      ...state,
      chairs,
      journal: pushJournal(
        state.journal,
        actor,
        `a mis à jour le dossier photo de ${targetName}${quoteLabel}`,
        'devis',
        undefined,
        time,
      ),
    },
    message: `Dossier de ${targetName} enregistré${quoteLabel}.`,
  };
}

export function respondToQuote(
  state: DemoState,
  personId: string,
  accepted: boolean,
  time = formatTimeNow(),
): { next: DemoState; message: string; tone: 'success' | 'warning' } {
  let targetName = state.visitorName || 'Client';
  let amount = 0;
  const chairs = state.chairs.map((c) => ({
    ...c,
    queue: c.queue.map((p) => {
      if (p.id !== personId || !p.proof) return p;
      targetName = p.name;
      amount = p.proof.quoteAmountDh ?? 0;
      return {
        ...p,
        proof: {
          ...p.proof,
          quoteStatus: (accepted ? 'accepte' : 'refuse') as 'accepte' | 'refuse',
          stage: accepted ? 'diagnostic' : p.proof.stage,
          updatedAt: time,
        },
      };
    }),
  }));
  return {
    next: {
      ...state,
      chairs,
      journal: pushJournal(
        state.journal,
        { name: targetName, role: 'lecture' },
        accepted
          ? `a accepté le devis${amount ? ` de ${amount} DH` : ''} en 1 clic`
          : `a refusé le devis${amount ? ` de ${amount} DH` : ''}`,
        'devis',
        undefined,
        time,
      ),
    },
    message: accepted
      ? `Devis validé${amount ? ` (${amount} DH)` : ''} ! L’atelier lance la suite.`
      : `Devis refusé. L’équipe va vous recontacter.`,
    tone: accepted ? 'success' : 'warning',
  };
}

export function createFlashOfferFromCancellation(
  state: DemoState,
  chairId: string,
  fromName: string,
  slot: string,
  detail: string | undefined,
  time = formatTimeNow(),
): { offer: FlashOffer | null; journal: JournalEntry[] } {
  const chair = state.chairs.find((c) => c.id === chairId) ?? state.chairs[0];
  const candidate = chair?.queue.find((p) => p.status !== 'en_cours' && !p.priorityReason) ?? chair?.queue.find((p) => p.status !== 'en_cours') ?? null;
  const offer: FlashOffer = {
    id: uid(),
    chairId: chair?.id ?? CLIENT_CHAIR_ID,
    slot,
    detail,
    fromName,
    targetPersonId: candidate?.id ?? null,
    targetName: candidate?.name ?? null,
    createdAt: time,
  };
  const journal = pushJournal(
    state.journal,
    { name: 'Système anti no-show', role: 'secretaire' },
    candidate
      ? `a proposé le créneau libéré par ${fromName} à ${candidate.name}`
      : `a ouvert le créneau libéré par ${fromName} en offre flash`,
    'offre',
    undefined,
    time,
  );
  return { offer, journal };
}

export function claimFlashOffer(
  state: DemoState,
  offerId: string,
  claimerName: string,
  claimerId: string | null,
  time = formatTimeNow(),
): { next: DemoState; message: string } {
  const offer = state.flashOffer;
  if (!offer || offer.id !== offerId) {
    return { next: state, message: 'Cette offre flash a déjà été récupérée.' };
  }
  const chairs = state.chairs.map((c) => {
    if (c.id !== offer.chairId) return c;
    const enCours = c.queue.filter((p) => p.status === 'en_cours');
    const waiting = c.queue.filter((p) => p.status !== 'en_cours');
    const matchIdx = claimerId ? waiting.findIndex((p) => p.id === claimerId) : -1;
    if (matchIdx >= 0) {
      const target = { ...waiting[matchIdx], priorityReason: 'Créneau libéré' };
      const rest = waiting.filter((_, i) => i !== matchIdx);
      return { ...c, queue: [...enCours, target, ...rest] };
    }
    if (offer.targetPersonId) {
      const tIdx = waiting.findIndex((p) => p.id === offer.targetPersonId);
      if (tIdx >= 0) {
        const target = { ...waiting[tIdx], priorityReason: 'Créneau libéré' };
        const rest = waiting.filter((_, i) => i !== tIdx);
        return { ...c, queue: [...enCours, target, ...rest] };
      }
    }
    return c;
  });

  return {
    next: {
      ...state,
      chairs,
      flashOffer: null,
      recoveredSlotsCount: state.recoveredSlotsCount + 1,
      journal: pushJournal(
        state.journal,
        { name: claimerName, role: 'lecture' },
        `a récupéré instantanément la place libérée par ${offer.fromName}`,
        'offre',
        undefined,
        time,
      ),
    },
    message: `${claimerName} a récupéré la place libérée !`,
  };
}

export function submitReview(
  state: DemoState,
  author: string,
  rating: number,
  comment: string,
  time = formatTimeNow(),
): { next: DemoState; routedToGoogle: boolean; message: string } {
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
  const channel: ReviewEntry['channel'] = safeRating >= 4 ? 'google_maps' : 'prive_patron';
  const entry: ReviewEntry = {
    id: uid(),
    author: author.trim() || 'Client',
    rating: safeRating,
    comment: comment.trim(),
    channel,
    time,
  };
  const routedToGoogle = channel === 'google_maps';
  return {
    next: {
      ...state,
      reviews: [entry, ...state.reviews].slice(0, 30),
      visitorReviewSubmitted: true,
      journal: pushJournal(
        state.journal,
        { name: entry.author, role: 'lecture' },
        routedToGoogle
          ? `a laissé ${safeRating}★ (orienté vers Google Maps)`
          : `a envoyé un retour privé ${safeRating}★ au patron`,
        'avis',
        routedToGoogle ? undefined : entry.comment || 'À recontacter',
        time,
      ),
    },
    routedToGoogle,
    message: routedToGoogle
      ? `Merci ! Note ${safeRating}★ prête à être publiée sur Google Maps.`
      : `Retour privé ${safeRating}★ transmis au patron (non public).`,
  };
}

export function createPaymentTransaction(
  state: DemoState,
  label: string,
  amountDh: number,
  method: PaymentMethod,
  actor: Member,
  credits?: number,
  time = formatTimeNow(),
): { next: DemoState; tx: PaymentTransaction; message: string } {
  const meta = getPaymentMethodMeta(method);
  const reference = generatePaymentRef(method);
  const isInstant = meta.instant;
  const tx: PaymentTransaction = {
    id: uid(),
    label,
    amountDh,
    method,
    reference,
    credits,
    status: isInstant ? 'valide' : 'en_attente_agence',
    time,
  };
  const addedCredits = isInstant && credits ? credits : 0;
  return {
    next: {
      ...state,
      smsRemaining: state.smsRemaining + addedCredits,
      smsTotalPurchased: state.smsTotalPurchased + addedCredits,
      transactions: [tx, ...state.transactions].slice(0, 12),
      journal: pushJournal(
        state.journal,
        actor,
        isInstant
          ? `a réglé ${label} (${amountDh} DH · ${meta.shortLabel} ${reference})`
          : `a généré le code ${meta.shortLabel} ${reference} pour ${label} (${amountDh} DH)`,
        'paiement',
        undefined,
        time,
      ),
    },
    tx,
    message: isInstant
      ? `Paiement ${meta.shortLabel} validé (${reference})${addedCredits ? ` · +${addedCredits} crédits` : ''}.`
      : `Code ${meta.shortLabel} généré : ${reference}.`,
  };
}

export function confirmPendingTransaction(
  state: DemoState,
  txId: string,
  actor: Member,
  time = formatTimeNow(),
): { next: DemoState; message: string } {
  const target = state.transactions.find((t) => t.id === txId);
  if (!target || target.status === 'valide') {
    return { next: state, message: 'Transaction déjà validée.' };
  }
  const addedCredits = target.credits ?? 0;
  return {
    next: {
      ...state,
      smsRemaining: state.smsRemaining + addedCredits,
      smsTotalPurchased: state.smsTotalPurchased + addedCredits,
      transactions: state.transactions.map((t) =>
        t.id === txId ? { ...t, status: 'valide' } : t,
      ),
      journal: pushJournal(
        state.journal,
        actor,
        `a confirmé le paiement ${getPaymentMethodMeta(target.method).shortLabel} ${target.reference} (+${addedCredits} crédits)`,
        'paiement',
        undefined,
        time,
      ),
    },
    message: `Paiement ${target.reference} confirmé${addedCredits ? ` · +${addedCredits} crédits ajoutés.` : '.'}`,
  };
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function slugify(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'salon-yassine';
}

export function shopShortSlug(name: string): string {
  const stripped = name
    .replace(/^(salon|cabinet|garage|labo|atelier|centre)\s+/i, '')
    .trim();
  return slugify(stripped || name);
}

export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'NT';
  return parts
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

export function waitRange(devant: number, avgDuration = 20): [number, number] {
  if (devant <= 0) return [0, Math.min(10, Math.max(5, Math.round(avgDuration / 2)))];
  const lowStep = Math.max(8, Math.round(avgDuration * 0.45));
  const highStep = Math.max(12, Math.round(avgDuration * 0.72));
  const low = devant * lowStep + 4;
  const high = devant * highStep + 10;
  return [low, Math.max(low + 5, high)];
}

export function ordinal(n: number): string {
  return n <= 1 ? '1er' : `${n}e`;
}

export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.length < 4) return '06 ** ** ** **';
  const prefix = d.startsWith('212') && d.length >= 11 ? `+212 ${d.charAt(3)} ** **` : `${d.slice(0, 2)} ** **`;
  return `${prefix} ${d.slice(-4, -2)} ${d.slice(-2)}`;
}

export function normalizeMoroccanPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('00212') && digits.length >= 14) {
    return `+212${digits.slice(5)}`;
  }
  if (digits.startsWith('212') && digits.length >= 12) {
    return `+${digits}`;
  }
  if ((digits.startsWith('06') || digits.startsWith('07') || digits.startsWith('05')) && digits.length === 10) {
    return `+212${digits.slice(1)}`;
  }
  return input.trim();
}

export function computeDepartureAdvice(waitLow: number, distanceMinutes: number): {
  minutesUntilLeave: number;
  message: string;
  urgent: boolean;
} {
  const diff = waitLow - distanceMinutes;
  if (diff <= 0) {
    return {
      minutesUntilLeave: 0,
      message: 'Pars daba, ton tour approche !',
      urgent: true,
    };
  }
  return {
    minutesUntilLeave: diff,
    message: `Pars dans environ ${diff} minute${diff > 1 ? 's' : ''}.`,
    urgent: false,
  };
}

export function buildSlots(heureDebut: string, heureFin: string, tranche: string): string[] {
  const start = parseInt(heureDebut, 10) || 10;
  const end = parseInt(heureFin, 10) || 21;
  const stepHours = tranche.includes('2') ? 2 : 1;
  const firstToday = Math.max(start, Math.min(end - stepHours, 18));
  const secondToday = Math.min(end, firstToday + stepHours);
  const thirdToday = Math.min(end, secondToday + stepHours);

  const slots: string[] = [];
  if (firstToday < secondToday) {
    slots.push(`Aujourd'hui ${firstToday}h à ${secondToday}h`);
  }
  if (secondToday < thirdToday) {
    slots.push(`Aujourd'hui ${secondToday}h à ${thirdToday}h`);
  }
  const tomorrowEnd = Math.min(end, start + stepHours);
  slots.push(`Demain ${start}h à ${tomorrowEnd}h`);
  return slots;
}

export function roleLabel(m: Member): string {
  if (m.role === 'employe' && m.resource !== 'Toutes') return `Employé · ${m.resource}`;
  return ROLE_LABEL[m.role];
}

export function formatTimeNow(): string {
  try {
    return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '18:05';
  }
}

export function pushJournal(
  journal: JournalEntry[],
  author: Member | { name: string; role: RoleModel },
  message: string,
  tag?: JournalEntry['tag'],
  motif?: string,
  time = formatTimeNow(),
): JournalEntry[] {
  const entry: JournalEntry = {
    id: uid(),
    time,
    author: author.name,
    role: author.role,
    message,
    tag,
    motif,
  };
  return [entry, ...journal].slice(0, 24);
}

/** SMS rule: trigger exactly once when visitor has strictly 1 person waiting ahead of them. */
export function checkAndTriggerSms(
  chairs: Chair[],
  base: Pick<DemoState, 'visitorId' | 'smsSent' | 'smsVisible' | 'smsRemaining' | 'visitorDone'>,
): {
  smsRemaining: number;
  smsSent: boolean;
  smsVisible: boolean;
  triggered: boolean;
} {
  if (base.visitorId && !base.smsSent && !base.visitorDone) {
    const chair = chairs.find((c) => c.id === CLIENT_CHAIR_ID);
    const waiting = chair ? chair.queue.filter((p) => p.status !== 'en_cours') : [];
    const idx = waiting.findIndex((p) => p.id === base.visitorId);
    if (idx === 1) {
      return {
        smsRemaining: Math.max(0, base.smsRemaining - 1),
        smsSent: true,
        smsVisible: true,
        triggered: true,
      };
    }
  }
  return {
    smsRemaining: base.smsRemaining,
    smsSent: base.smsSent,
    smsVisible: base.smsVisible,
    triggered: false,
  };
}

export function advanceChairQueue(
  state: DemoState,
  chairId: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string; tone: 'success' | 'info' } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.', tone: 'info' };

  const current = chair.queue.find((p) => p.status === 'en_cours');
  const nextWaiting = chair.queue.filter((p) => p.status !== 'en_cours');
  if (!current && nextWaiting.length === 0) {
    return {
      next: state,
      message: `${chair.label} : file vide, personne à appeler.`,
      tone: 'info',
    };
  }

  const promoted = nextWaiting[0] ?? null;
  const newQueue: Person[] = nextWaiting.map((p, i) =>
    i === 0 ? { ...p, status: 'en_cours' as PersonStatus, since: 0, retarde: false } : p,
  );
  const chairs = state.chairs.map((c) => (c.id === chairId ? { ...c, queue: newQueue } : c));
  const visitorDone = current?.visitor ? true : state.visitorDone;
  const smsVisibleBase = current?.visitor ? false : state.smsVisible;
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: smsVisibleBase,
    smsRemaining: state.smsRemaining,
    visitorDone,
  });

  let message = promoted
    ? `${chair.label} : au tour de ${promoted.name}.`
    : `${chair.label} : ${current?.name ?? ''} a terminé, file vide.`;
  if (current?.visitor) {
    message = `${current.name} a terminé. Merci !`;
  }
  if (sms.triggered) {
    message += ' Alerte SMS envoyée au client.';
  }

  let journal = pushJournal(
    state.journal,
    actor,
    promoted
      ? `a appelé ${promoted.name} (${chair.label})`
      : `a terminé le passage de ${current?.name ?? 'client'} (${chair.label})`,
    'suivant',
    undefined,
    time,
  );
  if (sms.triggered) {
    journal = pushJournal(
      journal,
      { name: 'Système SMS', role: actor.role },
      `Alerte SMS envoyée à ${state.visitorName || 'client'} (1 personne devant)`,
      'sms',
      undefined,
      time,
    );
  }

  return {
    next: {
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      visitorDone,
      lastPassage: 0,
      journal,
    },
    message,
    tone: 'success',
  };
}

export function markFirstWaitingAbsent(
  state: DemoState,
  chairId: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string; tone: 'warning' | 'info' } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.', tone: 'info' };

  const target = chair.queue.find((p) => p.status !== 'en_cours');
  if (!target) {
    return {
      next: state,
      message: `${chair.label} : personne en attente à marquer absent.`,
      tone: 'info',
    };
  }

  const chairs = state.chairs.map((c) =>
    c.id === chairId ? { ...c, queue: c.queue.filter((p) => p.id !== target.id) } : c,
  );
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: target.visitor ? false : state.smsVisible,
    smsRemaining: state.smsRemaining,
    visitorDone: state.visitorDone,
  });

  let message = `${target.name} marqué absent (${chair.label}), retiré de la file.`;
  if (sms.triggered) message += ' Alerte SMS envoyée au client.';

  return {
    next: {
      ...state,
      chairs,
      visitorAbsent: target.visitor ? true : state.visitorAbsent,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      journal: pushJournal(
        state.journal,
        actor,
        `a marqué ${target.name} absent (${chair.label})`,
        'absent',
        undefined,
        time,
      ),
    },
    message,
    tone: 'warning',
  };
}

export function forcePriorityInQueue(
  state: DemoState,
  chairId: string,
  personId: string,
  motif: string,
  actor: Member,
  time?: string,
): { next: DemoState; message: string } {
  const chair = state.chairs.find((c) => c.id === chairId);
  if (!chair) return { next: state, message: 'Ressource introuvable.' };
  const target = chair.queue.find((p) => p.id === personId);
  if (!target) return { next: state, message: 'Client introuvable.' };

  const enCours = chair.queue.filter((p) => p.status === 'en_cours');
  const waiting = chair.queue.filter((p) => p.status !== 'en_cours' && p.id !== personId);
  const promotedTarget: Person = { ...target, priorityReason: motif.trim() || 'Priorité' };
  const chairs = state.chairs.map((c) =>
    c.id === chairId ? { ...c, queue: [...enCours, promotedTarget, ...waiting] } : c,
  );
  const sms = checkAndTriggerSms(chairs, {
    visitorId: state.visitorId,
    smsSent: state.smsSent,
    smsVisible: state.smsVisible,
    smsRemaining: state.smsRemaining,
    visitorDone: state.visitorDone,
  });

  return {
    next: {
      ...state,
      chairs,
      smsRemaining: sms.smsRemaining,
      smsSent: sms.smsSent,
      smsVisible: sms.smsVisible,
      journal: pushJournal(
        state.journal,
        actor,
        `a passé ${target.name} en priorité (${chair.label})`,
        'priorite',
        motif.trim() || 'Priorité',
        time,
      ),
    },
    message: `${target.name} passe en tête de la file (${chair.label})${sms.triggered ? ' · Alerte SMS envoyée.' : '.'}`,
  };
}

export function validateManualName(name: string): string | null {
  if (!name.trim()) return 'Écris le prénom du client.';
  if (name.trim().length < 2) return 'Le prénom doit contenir au moins 2 lettres.';
  return null;
}

export function validateTicketForm(name: string): string | null {
  if (!name.trim()) return 'Écris ton prénom bach nakhdou noubtek.';
  if (name.trim().length < 2) return 'Ton prénom doit contenir au moins 2 lettres.';
  return null;
}

export function validateMemberInvite(name: string, phone: string): string | null {
  if (!name.trim()) return "Écris le nom de l'utilisateur.";
  if (phone.replace(/\D/g, '').length < 9) return 'Écris un numéro WhatsApp marocain complet.';
  return null;
}

export function defaultProfile(metierName = 'Réparation téléphone'): ShopProfile {
  const preset = getPreset(metierName);
  return {
    metier: preset.name,
    name: preset.defaultShopName,
    quartier: preset.defaultQuartier,
    whatsapp: '06 61 00 00 00',
    duree: preset.duree,
    heureDebut: preset.heureDebut,
    heureFin: preset.heureFin,
    tranche: preset.tranche,
    services: preset.services.slice(0, 2),
  };
}

export function seedState(profileOverride?: Partial<ShopProfile>): DemoState {
  const baseProfile = defaultProfile(profileOverride?.metier);
  const profile = { ...baseProfile, ...profileOverride };
  const preset = getPreset(profile.metier);
  const res = preset.resourceLabel;

  return {
    profile,
    chairs: [
      {
        id: 'chaise1',
        label: `${res} 1`,
        barber: preset.ownerName,
        queue: preset.seedQueue1.map((item, idx) => ({
          id: `${slugify(preset.shortName)}-1-${idx + 1}`,
          name: item.name,
          detail: item.detail,
          service: item.service,
          status: item.status,
          since: item.since,
          phone: item.phone,
          source: item.source,
          priorityReason: item.priorityReason,
        })),
      },
      {
        id: 'chaise2',
        label: `${res} 2`,
        barber: preset.staffName,
        queue: preset.seedQueue2.map((item, idx) => ({
          id: `${slugify(preset.shortName)}-2-${idx + 1}`,
          name: item.name,
          detail: item.detail,
          service: item.service,
          status: item.status,
          since: item.since,
          phone: item.phone,
          source: item.source,
          priorityReason: item.priorityReason,
        })),
      },
    ],
    reservations: preset.seedReservations.map((r, idx) => ({
      id: `${slugify(preset.shortName)}-res-${idx + 1}`,
      name: r.name,
      slot: r.slot,
      detail: r.detail,
      phone: r.phone,
    })),
    members: [
      {
        id: 'm-yassine',
        name: preset.ownerName,
        phone: '06 61 00 00 00',
        role: 'proprietaire',
        resource: 'Toutes',
        status: 'Actif',
        perms: defaultPerms('proprietaire'),
      },
      {
        id: 'm-sara',
        name: preset.secretaryName,
        phone: '06 62 00 00 00',
        role: 'secretaire',
        resource: 'Toutes',
        status: 'Actif',
        perms: defaultPerms('secretaire'),
      },
      {
        id: 'm-mehdi',
        name: preset.staffName,
        phone: '06 63 00 00 00',
        role: 'employe',
        resource: `${res} 2`,
        status: 'Actif',
        perms: defaultPerms('employe'),
      },
      {
        id: 'm-nour',
        name: 'Nour',
        phone: '06 64 00 00 00',
        role: 'secretaire',
        resource: 'Toutes',
        status: 'Invitée',
        perms: defaultPerms('secretaire'),
      },
    ],
    journal: [
      {
        id: 'seed-log-1',
        time: '17:51',
        author: preset.ownerName,
        role: 'proprietaire',
        message: preset.seedLog1,
        tag: 'suivant',
      },
      {
        id: 'seed-log-2',
        time: '17:46',
        author: preset.secretaryName,
        role: 'secretaire',
        message: preset.seedLog2,
        tag: 'client',
      },
    ],
    paused: false,
    smsRemaining: 20,
    smsTotalPurchased: 0,
    visitorId: null,
    visitorMode: null,
    visitorSlot: null,
    visitorName: '',
    visitorDetail: '',
    visitorRetarde: false,
    smsSent: false,
    smsVisible: false,
    visitorDone: false,
    visitorAbsent: false,
    lastPassage: 12,
    whatsappSim: null,
    notifChannel: 'whatsapp',
    messageLang: 'bilingue',
    flashOffer: null,
    recoveredSlotsCount: 2,
    reviews: [
      {
        id: 'rev-seed-1',
        author: 'Amine K.',
        rating: 5,
        comment: 'Rapide, clair sur WhatsApp et tarif respecté.',
        channel: 'google_maps',
        time: '16:40',
      },
      {
        id: 'rev-seed-2',
        author: 'Lina B.',
        rating: 5,
        comment: 'Très pratique de ne pas attendre sur place.',
        channel: 'google_maps',
        time: '14:15',
      },
    ],
    visitorReviewSubmitted: false,
    visitorConfirmed: false,
    transactions: [],
    pattern: defaultPatternForMetier(profile.metier),
    wajedItems: seedWajedItems(
      defaultPatternForMetier(profile.metier) === 'commande'
        ? 'commande'
        : defaultPatternForMetier(profile.metier) === 'resultat'
          ? 'resultat'
          : 'wajed',
      profile.metier,
    ),
    visitorWajedId: null,
    wajedSeq: defaultWajedSeq(),
  };
}

/** Smoothly re-seed a realistic demo scenario when switching sector inside the app. */
export function switchMetierState(current: DemoState, metierName: string): DemoState {
  const preset = getPreset(metierName);
  const fresh = seedState({ metier: preset.name });
  return {
    ...fresh,
    smsRemaining: current.smsRemaining,
    smsTotalPurchased: current.smsTotalPurchased,
    notifChannel: current.notifChannel,
    messageLang: current.messageLang,
  };
}

export function loadSavedState(): DemoState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoState>;
    if (!parsed || !Array.isArray(parsed.chairs) || !Array.isArray(parsed.members)) {
      return null;
    }
    const base = seedState();
    return {
      ...base,
      ...parsed,
      profile: { ...base.profile, ...(parsed.profile ?? {}) },
      visitorDetail: typeof parsed.visitorDetail === 'string' ? parsed.visitorDetail : '',
      journal: Array.isArray(parsed.journal) ? parsed.journal : base.journal,
      notifChannel: parsed.notifChannel === 'sms' ? 'sms' : 'whatsapp',
      messageLang:
        parsed.messageLang === 'darija' || parsed.messageLang === 'francais'
          ? parsed.messageLang
          : 'bilingue',
      flashOffer: parsed.flashOffer ?? null,
      recoveredSlotsCount:
        typeof parsed.recoveredSlotsCount === 'number' ? parsed.recoveredSlotsCount : base.recoveredSlotsCount,
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : base.reviews,
      visitorReviewSubmitted: Boolean(parsed.visitorReviewSubmitted),
      visitorConfirmed: Boolean(parsed.visitorConfirmed),
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      pattern:
        parsed.pattern === 'nouba' ||
        parsed.pattern === 'wajed' ||
        parsed.pattern === 'commande' ||
        parsed.pattern === 'resultat'
          ? parsed.pattern
          : base.pattern,
      wajedItems: Array.isArray(parsed.wajedItems) ? parsed.wajedItems : base.wajedItems,
      visitorWajedId: typeof parsed.visitorWajedId === 'string' ? parsed.visitorWajedId : null,
      wajedSeq:
        parsed.wajedSeq && typeof parsed.wajedSeq.wajed === 'number'
          ? parsed.wajedSeq
          : base.wajedSeq,
    };
  } catch {
    return null;
  }
}

export function saveState(state: DemoState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota failures */
  }
}

/* ------------------------------------------------------------------ TV Display */

export interface TvCalledEntry {
  chairId: string;
  chairLabel: string;
  barber: string;
  ticketNumber: number;
  person: Person;
}

export interface TvUpcomingEntry {
  chairId: string;
  chairLabel: string;
  barber: string;
  positionInChair: number;
  estimateLabel: string;
  person: Person;
}

export interface TvDisplaySnapshot {
  activeCalls: TvCalledEntry[];
  upcoming: TvUpcomingEntry[];
  totalWaiting: number;
  callSignature: string;
}

/**
 * Compute an ordered, 5-meter-readable snapshot for the optional waiting-room TV screen.
 * Interleaves upcoming tickets fairly across active chairs (position 1 of each chair first).
 */
export function buildTvDisplaySnapshot(
  chairs: Chair[],
  avgServiceMin = 15,
  maxUpcoming = 5,
): TvDisplaySnapshot {
  const activeCalls: TvCalledEntry[] = [];
  const waitingBuckets: TvUpcomingEntry[][] = [];
  let totalWaiting = 0;

  for (const chair of chairs) {
    chair.queue.forEach((person, idx) => {
      if (person.status === 'en_cours') {
        activeCalls.push({
          chairId: chair.id,
          chairLabel: chair.label,
          barber: chair.barber,
          ticketNumber: idx + 1,
          person,
        });
      }
    });

    const waiting = chair.queue.filter((p) => p.status !== 'en_cours');
    totalWaiting += waiting.length;
    waiting.forEach((person, waitIdx) => {
      const aheadCount = waitIdx + (chair.queue.some((p) => p.status === 'en_cours') ? 1 : 0);
      const [lo, hi] = waitRange(Math.max(1, aheadCount), avgServiceMin);
      const entry: TvUpcomingEntry = {
        chairId: chair.id,
        chairLabel: chair.label,
        barber: chair.barber,
        positionInChair: waitIdx + 1,
        estimateLabel: `${lo}–${hi} min`,
        person,
      };
      if (!waitingBuckets[waitIdx]) waitingBuckets[waitIdx] = [];
      waitingBuckets[waitIdx].push(entry);
    });
  }

  const upcoming: TvUpcomingEntry[] = [];
  for (const bucket of waitingBuckets) {
    for (const item of bucket) {
      if (upcoming.length >= maxUpcoming) break;
      upcoming.push(item);
    }
    if (upcoming.length >= maxUpcoming) break;
  }

  const callSignature = activeCalls
    .map((c) => `${c.chairId}:${c.person.id}`)
    .sort()
    .join('|');

  return {
    activeCalls,
    upcoming,
    totalWaiting,
    callSignature,
  };
}

/** Deterministic 6-digit display pairing code (e.g. "482-910") derived from shop name. */
export function computeTvPairingCode(shopName: string): string {
  const clean = shopName.trim().toLowerCase() || 'noubtech';
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i += 1) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = Math.abs(hash) % 1_000_000;
  const padded = String(num).padStart(6, '0');
  return `${padded.slice(0, 3)}-${padded.slice(3)}`;
}

/** Short spoken/ticker announcement text for a newly called ticket. */
export function formatTvAnnouncement(
  entry: Pick<TvCalledEntry, 'person' | 'chairLabel'>,
  lang: MessageLang = 'bilingue',
): string {
  const name = entry.person.name.trim() || 'Client';
  if (lang === 'darija') {
    return `${name}, marhba f ${entry.chairLabel}`;
  }
  if (lang === 'francais') {
    return `${name}, veuillez vous présenter à ${entry.chairLabel}`;
  }
  return `${name} · ${entry.chairLabel}`;
}

