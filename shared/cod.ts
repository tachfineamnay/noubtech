export const COD_STATUSES = ['recue', 'confirmee', 'preparation', 'expediee', 'livraison', 'livree', 'refusee', 'retour'] as const;
export type CodStatus = typeof COD_STATUSES[number];
export const codStatusLabels: Record<CodStatus, string> = {
  recue: 'Reçue', confirmee: 'Confirmée', preparation: 'En préparation', expediee: 'Expédiée',
  livraison: 'En livraison', livree: 'Livrée', refusee: 'Refusée', retour: 'Retour',
};
export const COD_TRANSITIONS: Record<CodStatus, readonly CodStatus[]> = {
  recue: ['confirmee', 'refusee'], confirmee: ['preparation', 'refusee'], preparation: ['expediee', 'refusee'],
  expediee: ['livraison', 'retour'], livraison: ['livree', 'refusee', 'retour'], livree: ['retour'], refusee: [], retour: [],
};
export type CodPublic = {
  product: string; amount_mad: number; city: string; address: string; status: CodStatus; delivery_slot: string;
  unavailable_note: string; client_confirmed_at: string | null; history: Partial<Record<CodStatus, string>>;
  rating: number | null; canRate: boolean;
};
export type CodRow = CodPublic & { id: string; ticket_id: string; name: string; note: string; origin: string; phone?: string; phone_masked: string | null; created_at: string; rating_comment: string | null };
