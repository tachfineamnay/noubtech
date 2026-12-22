import type { Mode, Status } from './templates';

export const offerKinds = { produit: 'Produit', service: 'Service' } as const;
export const priceTypes = { fixe: 'Fixe', a_partir_de: 'À partir de', sur_devis: 'Sur devis' } as const;
export const offerActions = { commander: 'Commander', reserver: 'Réserver', deposer: 'Déposer', devis: 'Demander un devis' } as const;
export type OfferKind = keyof typeof offerKinds;
export type PriceType = keyof typeof priceTypes;
export type OfferAction = keyof typeof offerActions;

export type Offer = {
  id: string; service_id: string; title: string; kind: OfferKind; category: string; description: string; conditions: string;
  price_type: PriceType; price_mad: number | null; duration_minutes: number | null; lead_time: string; action: OfferAction;
  active: boolean; version: number; has_photo: boolean;
};
export type OrderView = Pick<Offer, 'title' | 'kind' | 'action' | 'price_type' | 'price_mad' | 'conditions' | 'duration_minutes' | 'lead_time'> & {
  note: string; proposed_at: string | null; decided_at: string | null; refusal_reason: string | null;
};

const mad = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 });
export function priceLabel(item: Pick<Offer, 'price_type' | 'price_mad'>) {
  if (item.price_type === 'sur_devis' || item.price_mad === null) return priceTypes.sur_devis;
  return (item.price_type === 'a_partir_de' ? 'À partir de ' : '') + mad.format(item.price_mad) + ' MAD';
}

/** Module qui portera le ticket de l’offre, ou null si le module nécessaire est désactivé. */
export function offerMode(shop: { nouba_enabled?: boolean; wajed_enabled?: boolean; mode: Mode }, action: OfferAction): Mode | null {
  const on = { nouba: Boolean(shop.nouba_enabled), wajed: Boolean(shop.wajed_enabled) };
  if (action === 'reserver') return on.nouba ? 'nouba' : null;
  if (action === 'deposer') return on.wajed ? 'wajed' : null;
  const preferred: Mode = action === 'commander' ? 'wajed' : shop.mode;
  const other: Mode = preferred === 'wajed' ? 'nouba' : 'wajed';
  return on[preferred] ? preferred : on[other] ? other : null;
}

export const orderSteps = (mode: Mode, action: OfferAction) => [
  'Demande envoyée',
  'Confirmée',
  action === 'commander' ? 'En préparation' : 'En cours',
  ...(mode === 'wajed' ? ['Prête', 'Récupérée'] : ['Terminée']),
];
export function orderStep(status: Status) {
  if (status === 'requested') return 0;
  if (status === 'active' || status === 'soon') return 2;
  if (status === 'ready' || status === 'unclaimed' || status === 'done') return 3;
  return status === 'picked_up' ? 4 : 1;
}
export function orderLabel(status: Status, mode: Mode, action: OfferAction) {
  return ['cancelled', 'absent', 'no_show'].includes(status) ? 'Annulée' : orderSteps(mode, action)[orderStep(status)];
}
