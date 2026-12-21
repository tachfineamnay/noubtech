export type View = 'onboarding' | 'app';
export type Tab = 'file' | 'equipe' | 'client' | 'affiche';
export type RoleModel = 'proprietaire' | 'gerant' | 'secretaire' | 'employe' | 'lecture';
export type MemberStatus = 'Actif' | 'Invité' | 'Invitée' | 'Suspendu';
export type PersonStatus = 'en_cours' | 'present' | 'en_route';
export type PosterPlacement = 'vitrine' | 'comptoir' | 'miroir';
export type PosterLanguage = 'darija' | 'francais' | 'bilingue';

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

export interface Person {
  id: string;
  name: string;
  status: PersonStatus;
  service?: string;
  since?: number;
  visitor?: boolean;
  retarde?: boolean;
  phone?: string;
  source?: PosterPlacement | 'manuel' | 'whatsapp';
  priorityReason?: string;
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
  visitor?: boolean;
  phone?: string;
  service?: string;
}

export interface JournalEntry {
  id: string;
  time: string;
  author: string;
  role: RoleModel;
  message: string;
  tag?: 'suivant' | 'absent' | 'priorite' | 'pause' | 'equipe' | 'client' | 'sms';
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
  visitorRetarde: boolean;
  smsSent: boolean;
  smsVisible: boolean;
  visitorDone: boolean;
  visitorAbsent: boolean;
  lastPassage: number;
  whatsappSim: string | null;
}

export interface ToastNotice {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'danger';
}

export interface MetierPreset {
  name: string;
  resourceLabel: string;
  duree: number;
  heureDebut: string;
  heureFin: string;
  tranche: string;
  services: string[];
  headlineDarija: string;
}
