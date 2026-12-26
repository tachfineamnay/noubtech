import { useEffect, useState } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

type Item = { provider: 'shopify' | 'woocommerce'; url: string; connected: boolean; last_event_at?: string | null; last_error?: string | null };
const names = { shopify: 'Shopify', woocommerce: 'WooCommerce' };

export function Integrations({ slug }: { slug: string }) {
  const path = `/pro/${slug}/integrations`;
  const [items, setItems] = useState<Item[]>([]);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const mutation = useMutation();
  const load = async () => setItems((await api<{ integrations: Item[] }>(path)).integrations);
  useEffect(() => { void mutation.run(load); }, [slug]);
  const save = (provider: string, secret: string | null) => void mutation.run(async () => {
    await api(path, { provider, secret });
    setSecrets(current => ({ ...current, [provider]: '' }));
    await load();
  });
  return <section className="field-card field-stack">
    <h2>{t('Boutiques en ligne')}</h2>
    <p className="field-muted field-meta-line">{t('Créez un webhook « nouvelle commande » dans votre boutique avec l’adresse ci-dessous, puis collez sa clé de signature. Seules les commandes à payer à la livraison, en MAD, sont importées.')}</p>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {items.map(item => <form key={item.provider} className="field-form field-inline-form" onSubmit={event => { event.preventDefault(); save(item.provider, secrets[item.provider]); }}>
      <h3>{names[item.provider]} {item.connected && <span className="field-badge field-badge-ok">{t('Connecté')}</span>}</h3>
      <label>{t('Adresse du webhook')}<input readOnly value={item.url} onFocus={event => event.currentTarget.select()} /></label>
      <label>{t('Clé de signature')}<input type="password" autoComplete="off" minLength={16} maxLength={200} required value={secrets[item.provider] ?? ''}
        onChange={event => setSecrets({ ...secrets, [item.provider]: event.target.value })} /></label>
      {item.last_event_at && <p className="field-muted field-meta-line">{t('Dernier envoi reçu : {date}', { date: new Date(item.last_event_at).toLocaleString('fr-MA', { timeZone: 'Africa/Casablanca' }) })}</p>}
      {item.last_error && <p className="field-error">{item.last_error}</p>}
      <div className="field-row"><button disabled={mutation.busy}>{t('Enregistrer')}</button>
        {item.connected && <button type="button" className="secondary" disabled={mutation.busy} onClick={() => save(item.provider, null)}>{t('Déconnecter')}</button>}</div>
    </form>)}
  </section>;
}
