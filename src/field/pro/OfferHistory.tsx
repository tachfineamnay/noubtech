import { useState } from 'react';
import { formatOfferPrice, type OfferPriceType } from '../../../shared/vitrine';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

type Price = { price_type: OfferPriceType; price_mad: number | null };
export function OfferHistory({ path }: { path: string }) {
  const [changes, setChanges] = useState<{ at: string; from: Price; to: Price }[] | null>(null);
  const mutation = useMutation();
  return <div className="field-stack-tight">
    <div><button type="button" className="secondary" disabled={mutation.busy} aria-expanded={changes !== null}
      onClick={() => changes ? setChanges(null) : void mutation.run(async () => setChanges((await api<{ changes: { at: string; from: Price; to: Price }[] }>(path + '/history')).changes))}>
      {t('Historique des prix')}</button></div>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {changes && (changes.length ? changes.map(change => <p key={change.at} className="field-muted field-meta-line field-tabular">
      {new Date(change.at).toLocaleDateString('fr-MA', { timeZone: 'Africa/Casablanca' })} · {formatOfferPrice(change.from.price_type, change.from.price_mad)} → {formatOfferPrice(change.to.price_type, change.to.price_mad)}
    </p>) : <p className="field-muted field-meta-line">{t('Aucun changement de prix.')}</p>)}
  </div>;
}
