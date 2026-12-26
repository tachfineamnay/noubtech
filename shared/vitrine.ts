import type { Mode, Status } from './templates';

export type OfferKind = 'produit' | 'service';
export type OfferPriceType = 'fixe' | 'a_partir_de' | 'sur_devis';
export type OfferAction = 'commander' | 'reserver' | 'deposer' | 'devis';
export type OrderStatus = 'demande' | 'confirmee' | 'en_cours' | 'prete' | 'terminee' | 'annulee';
export type OrderTimingChoice = 'daba' | 'men_be3d';

export const OFFER_KINDS = ['produit', 'service'] as const satisfies readonly OfferKind[];
export const OFFER_PRICE_TYPES = ['fixe', 'a_partir_de', 'sur_devis'] as const satisfies readonly OfferPriceType[];
export const OFFER_ACTIONS = ['commander', 'reserver', 'deposer', 'devis'] as const satisfies readonly OfferAction[];
export const ORDER_STATUSES = ['demande', 'confirmee', 'en_cours', 'prete', 'terminee', 'annulee'] as const satisfies readonly OrderStatus[];
export const ORDER_TIMING_CHOICES = ['daba', 'men_be3d'] as const satisfies readonly OrderTimingChoice[];

export const offerKindLabels: Record<OfferKind, string> = {
  produit: 'Produit',
  service: 'Service',
};

export const offerPriceTypeLabels: Record<OfferPriceType, string> = {
  fixe: 'Fixe',
  a_partir_de: 'À partir de',
  sur_devis: 'Sur devis',
};

export const offerActionLabels: Record<OfferAction, string> = {
  commander: 'Commander',
  reserver: 'Réserver',
  deposer: 'Déposer',
  devis: 'Devis',
};

export const orderStatusLabels: Record<OrderStatus, string> = {
  demande: 'Demande envoyée',
  confirmee: 'Confirmée',
  en_cours: 'En cours',
  prete: 'Prête',
  terminee: 'Terminée',
  annulee: 'Annulée',
};

export function orderStatusLabel(status: OrderStatus, kind?: OfferKind): string {
  if (status === 'en_cours' && kind === 'produit') return 'En préparation';
  if (status === 'terminee' && kind === 'produit') return 'Récupérée';
  return orderStatusLabels[status];
}

export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  demande: ['confirmee', 'annulee'],
  confirmee: ['en_cours', 'prete', 'annulee'],
  en_cours: ['prete', 'terminee', 'annulee'],
  prete: ['terminee', 'annulee'],
  terminee: [],
  annulee: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function formatOfferPrice(priceType: OfferPriceType, priceMad: number | null): string {
  if (priceType === 'sur_devis' || priceMad === null || priceMad === undefined) return 'Sur devis';
  const formatted = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 0 }).format(priceMad);
  return priceType === 'a_partir_de' ? `À partir de ${formatted} MAD` : `${formatted} MAD`;
}

export function resolveOfferTicketMode(
  action: OfferAction,
  shopMode: Mode,
  noubaEnabled: boolean,
  wajedEnabled: boolean,
): Mode {
  if (action === 'reserver' && noubaEnabled) return 'nouba';
  if (action === 'deposer' && wajedEnabled) return 'wajed';
  if (shopMode === 'wajed' && wajedEnabled) return 'wajed';
  if (shopMode === 'nouba' && noubaEnabled) return 'nouba';
  if (wajedEnabled) return 'wajed';
  return 'nouba';
}

export function maskPhoneNumber(value: string): string {
  const digits = value.replace(/\s+/g, '');
  if (digits.length <= 6) return '****';
  return `${digits.slice(0, 5)}****${digits.slice(-2)}`;
}

export type VitrineOffer = {
  waitlist: '' | 'restock' | 'precommande';
  hidden_reason?: string | null;
  stats?: { views: number; orders: number; confirmed: number; reviewClicks: number };
  id: string;
  shop_id: string;
  title: string;
  kind: OfferKind;
  category: string;
  description: string;
  conditions: string;
  price_type: OfferPriceType;
  price_mad: number | null;
  duration_minutes: number | null;
  delay_text: string;
  photo: string | null;
  action: OfferAction;
  active: boolean;
  sort_order: number;
  ticket_mode: Mode;
  service_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PublicVitrineOffer = Omit<VitrineOffer, 'shop_id' | 'active' | 'created_at' | 'updated_at'>;

export type VitrineOrder = {
  proposed_slot?: string | null;
  id: string;
  offer_id: string;
  ticket_id: string;
  resource_id: string;
  resource_name: string;
  service_id: string;
  customer_name: string;
  phone?: string;
  phone_masked: string | null;
  reachable: boolean;
  timing_choice: OrderTimingChoice;
  slot_start: string | null;
  note: string;
  status: OrderStatus;
  refusal_reason: string | null;
  ticket_mode: Mode;
  ticket_status: Status;
  snapshot_title: string;
  snapshot_kind: OfferKind;
  snapshot_category: string;
  snapshot_description: string;
  snapshot_conditions: string;
  snapshot_price_type: OfferPriceType;
  snapshot_price_mad: number | null;
  snapshot_duration_minutes: number | null;
  snapshot_delay_text: string;
  snapshot_action: OfferAction;
  review?: {
    createdAt: string;
    channel: 'screen' | 'whatsapp' | 'sms' | 'qr' | 'link';
    copiedAt: string | null;
  };
  created_at: string;
  updated_at: string;
};

export type PublicOrderSummary = {
  proposed_slot?: string | null;
  id: string;
  offer_id: string;
  status: OrderStatus;
  timing_choice: OrderTimingChoice;
  note: string;
  refusal_reason: string | null;
  snapshot_title: string;
  snapshot_kind: OfferKind;
  snapshot_category: string;
  snapshot_description: string;
  snapshot_conditions: string;
  snapshot_price_type: OfferPriceType;
  snapshot_price_mad: number | null;
  snapshot_duration_minutes: number | null;
  snapshot_delay_text: string;
  snapshot_action: OfferAction;
  created_at: string;
  updated_at: string;
};
