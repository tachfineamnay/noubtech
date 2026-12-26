import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { t } from '../lang';

type Client = { ticketId: string; name: string; phone?: string; phone_masked: string; visits: number; lastAt: string; inactive: boolean; consent: boolean; available: number; followUp: string | null };
type Data = { every: number; reward: string; inactiveDays: number; clients: Client[] };

export function Loyalty({ slug, canSet }: { slug: string; canSet: boolean }) {
  const path = '/pro/' + slug;
  const { data, error, load } = useLive<Data>(path + '/loyalty', path + '/events');
  const mutation = useMutation();
  const [saved, setSaved] = useState(false);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void mutation.run(async () => {
      await api(path + '/settings', { loyalty_every: Number(fields.get('every')), loyalty_reward: String(fields.get('reward')) });
      await load();
      setSaved(true);
    });
  }
  if (!data) return <p role="status" className="field-muted">{error || t('Chargement…')}</p>;
  return <div className="field-stack">
    {canSet && <form className="field-card field-form" onSubmit={save}>
      <h2>{t('Carte de passages')}</h2>
      <div className="field-form-grid">
        <label>{t('Récompense après combien de passages ? (0 pour désactiver)')}<input name="every" type="number" min={0} max={100} required defaultValue={data.every} /></label>
        <label>{t('Récompense')}<input name="reward" maxLength={120} defaultValue={data.reward} /></label>
      </div>
      {saved && <p role="status">{t('Enregistré.')}</p>}
      <div><button disabled={mutation.busy}>{t('Enregistrer')}</button></div>
    </form>}
    <section className="field-card field-stack">
      <h2>{t('Vos clients')}</h2>
      <p className="field-muted field-meta-line">{t('La relance WhatsApp n’est proposée que pour un client qui l’a acceptée et absent depuis {days} jours.', { days: data.inactiveDays })}</p>
      {(mutation.error || error) && <p className="field-error" role="alert">{mutation.error || error}</p>}
      {!data.clients.length && <p className="field-muted">{t('Aucun passage terminé pour le moment.')}</p>}
      {data.clients.map(client => <div key={client.ticketId} className="field-row-between">
        <span>{client.name} · <bdi>{client.phone ?? client.phone_masked}</bdi> · {t('{count} passages', { count: client.visits })} · {new Date(client.lastAt).toLocaleDateString('fr-MA')}</span>
        <span className="field-row">
          {client.available > 0 && <button type="button" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await api(path + '/loyalty/redeem', { ticketId: client.ticketId }); await load(); })}>{t('Récompense remise')}</button>}
          {client.followUp && <a className="field-button secondary" href={client.followUp}>{t('Relancer')}</a>}
          {client.consent && <button type="button" className="secondary" disabled={mutation.busy} onClick={() => void mutation.run(async () => { await api(path + '/loyalty/unsubscribe', { ticketId: client.ticketId }); await load(); })}>{t('Retirer l’accord (STOP)')}</button>}
        </span>
      </div>)}
    </section>
  </div>;
}
