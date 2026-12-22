export type View = 'onboarding' | 'app';
export type Tab = 'file' | 'equipe' | 'client' | 'affiche';
export type RoleModel = 'proprietaire' | 'gerant' | 'secretaire' | 'employe' | 'lecture';
export type MemberStatus = 'Actif' | 'Invité' | 'Invitée' | 'Suspendu';
export type PersonStatus = 'en_cours' | 'present' | 'en_route';
export type PosterPlacement = 'vitrine' | 'comptoir' | 'miroir';
export type PosterLanguage = 'darija' | 'francais' | 'bilingue';
export type NotificationChannel = 'whatsapp' | 'sms';
export type MessageLang = 'darija' | 'francais' | 'bilingue';
export type QuoteStatus = 'aucun' | 'en_attente' | 'accepte' | 'refuse';
export type ProofStage = 'depose' | 'diagnostic' | 'pret';
export type PaymentMethod = 'cash_plus' | 'wafacash' | 'virement' | 'carte';
export type NoubtechPattern = 'nouba' | 'wajed' | 'commande' | 'resultat';
export type WajedStage = 'depose' | 'en_cours' | 'pret' | 'recupere';

export interface WajedItem {
  id: string;
  code: string;
  name: string;
  detail?: string;
  phone?: string;
  stage: WajedStage;
  createdAt: string;
  readyAt?: string;
  pickedUpAt?: string;
  readyWaitMin?: number;
  etaLabel?: string;
  remindersCount: number;
  visitor?: boolean;
  proof?: TicketProof;
}

export interface PatternMeta {
  id: NoubtechPattern;
  label: string;
  tagline: string;
  examples: string;
  prefix: 'N' | 'W' | 'C' | 'R';
  stageLabels: Record<WajedStage, string>;
  actionLabels: {
    start: string;
    ready: string;
    pickup: string;
    addTitle: string;
    addPlaceholderName: string;
    addPlaceholderDetail: string;
    addButton: string;
  };
  tvReadyTitle: string;
  tvPreparingTitle: string;
  confidential: boolean;
  supportsProof: boolean;
}

export interface TicketProof {
  photoUrl?: string;
  note?: string;
  quoteAmountDh?: number;
  quoteStatus: QuoteStatus;
  stage: ProofStage;
  updatedAt?: string;
}

export interface FlashOffer {
  id: string;
  chairId: string;
  slot: string;
  detail?: string;
  fromName: string;
  targetPersonId: string | null;
  targetName: string | null;
  createdAt: string;
}

export interface ReviewEntry {
  id: string;
  author: string;
  rating: number;
  comment: string;
  channel: 'google_maps' | 'prive_patron';
  time: string;
}

export interface PaymentTransaction {
  id: string;
  label: string;
  amountDh: number;
  method: PaymentMethod;
  reference: string;
  credits?: number;
  status: 'en_attente_agence' | 'valide';
  time: string;
}

export interface Perms {
  voirNumeros: boolean;
  pause: boolean;
  reservations: boolean;
  priorite: boolean;
}

export interface Member {
  id: string;
  name: string;
  phone?: string;
  role: RoleModel;
  resource: string; // 'Toutes' or chair label
  status: MemberStatus;
  perms: Perms;
}

export type MetierTier = 'A' | 'B';

export interface Person {
  id: string;
  name: string;
  status: PersonStatus;
  service?: string;
  detail?: string;
  since?: number;
  visitor?: boolean;
  retarde?: boolean;
  phone?: string;
  source?: PosterPlacement | 'manuel' | 'whatsapp';
  priorityReason?: string;
  clientConfirmed?: boolean;
  proof?: TicketProof;
}

export interface Chair {
  id: string;
  label: string;
  barber: string;
  queue: Person[];
}

export interface Reservation {
  id: string;
  name: string;
  slot: string;
  detail?: string;
  visitor?: boolean;
  phone?: string;
  service?: string;
  depositPaidDh?: number;
  depositMethod?: PaymentMethod;
  depositRef?: string;
}

export interface JournalEntry {
  id: string;
  time: string;
  author: string;
  role: RoleModel;
  message: string;
  tag?: 'suivant' | 'absent' | 'priorite' | 'pause' | 'equipe' | 'client' | 'sms' | 'devis' | 'avis' | 'paiement' | 'offre' | 'whatsapp' | 'wajed';
  motif?: string;
}

export interface ShopProfile {
  metier: string;
  name: string;
  quartier: string;
  whatsapp: string;
  duree: number;
  heureDebut: string;
  heureFin: string;
  tranche: string;
  services: string[];
}

export interface SmsPack {
  id: string;
  credits: number;
  priceDh: number;
  label: string;
  subtitle: string;
  popular?: boolean;
}

export interface DemoState {
  profile: ShopProfile;
  chairs: Chair[];
  reservations: Reservation[];
  members: Member[];
  journal: JournalEntry[];
  paused: boolean;
  smsRemaining: number;
  smsTotalPurchased: number;
  visitorId: string | null;
  visitorMode: 'daba' | 'menbe3d' | null;
  visitorSlot: string | null;
  visitorName: string;
  visitorDetail: string;
  visitorRetarde: boolean;
  smsSent: boolean;
  smsVisible: boolean;
  visitorDone: boolean;
  visitorAbsent: boolean;
  lastPassage: number;
  whatsappSim: string | null;
  notifChannel: NotificationChannel;
  messageLang: MessageLang;
  flashOffer: FlashOffer | null;
  recoveredSlotsCount: number;
  reviews: ReviewEntry[];
  visitorReviewSubmitted: boolean;
  visitorConfirmed: boolean;
  transactions: PaymentTransaction[];
  pattern: NoubtechPattern;
  wajedItems: WajedItem[];
  visitorWajedId: string | null;
  wajedSeq: Record<'wajed' | 'commande' | 'resultat', number>;
}

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
}

export interface MetierSeedItem {
  name: string;
  detail: string;
  service: string;
  status: PersonStatus;
  since?: number;
  phone?: string;
  source?: PosterPlacement | 'manuel' | 'whatsapp';
  priorityReason?: string;
}

export interface MetierPreset {
  name: string;
  shortName: string;
  tier: MetierTier;
  tierNote: string;
  resourceLabel: string;
  defaultShopName: string;
  defaultQuartier: string;
  ownerName: string;
  staffName: string;
  secretaryName: string;
  duree: number;
  heureDebut: string;
  heureFin: string;
  tranche: string;
  services: string[];
  headlineDarija: string;
  headlineFr: string;
  clientSub: string;
  workflowHint: string;
  workflowSteps: string[];
  waitingLabel: string;
  inProgressLabel: string;
  reservationLabel: string;
  reservationSub: string;
  primaryActionLabel: string;
  absentActionLabel: string;
  activeStatusLabel: string;
  readyNoticeLabel: string;
  detailLabel: string;
  detailPlaceholder: string;
  modeNowLabel: string;
  modeNowSub: string;
  modeLaterLabel: string;
  modeLaterSub: string;
  cancelHint?: string;
  smsTriggerLabel: string;
  smsTemplate: string;
  priorityMotifs: string[];
  posterPlacements: [string, string, string];
  adTitle: string;
  adBody: string;
  seedQueue1: MetierSeedItem[];
  seedQueue2: MetierSeedItem[];
  seedReservations: { name: string; slot: string; detail: string; phone: string }[];
  seedLog1: string;
  seedLog2: string;
}
