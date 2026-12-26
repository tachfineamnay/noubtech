import { useEffect, useState } from 'react';
import { api } from './api';
import { useMutation } from './live';
import { t } from './lang';

type Card = { visits: number; consent: boolean; every: number; reward: string; available: number };

/** Carte de passages du client ; l'accord marketing est distinct du SMS de suivi. */
export function LoyaltyCard({ path }: { path: string }) {
  const [card, setCard] = useState<Card | null>(null);
  const mutation = useMutation();
  const load = async () => setCard((await api<{ card: Card | null }>(path + '/loyalty')).card);
  useEffect(() => { void load().catch(() => setCard(null)); }, [path]);
  if (!card) return null;
  return <section className="field-card field-stack-tight" aria-label={t('Fidélité')}>
    {card.every > 0 && <>
      <h2>{t('Votre carte de passages')}</h2>
      <p className="field-tabular">{t('{done} sur {every} passages pour : {reward}', { done: card.visits % card.every, every: card.every, reward: card.reward })}</p>
      {card.available > 0 && <p className="field-status-ok" role="status">{t('Récompense à demander au comptoir : {reward}', { reward: card.reward })}</p>}
    </>}
    <label className="field-check"><input type="checkbox" checked={card.consent} disabled={mutation.busy}
      onChange={event => { const consent = event.target.checked; void mutation.run(async () => { await api(path + '/loyalty', { consent }); await load(); }); }} />
      {t('J’accepte de recevoir les nouvelles et offres de ce commerce sur WhatsApp')}</label>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
  </section>;
}
