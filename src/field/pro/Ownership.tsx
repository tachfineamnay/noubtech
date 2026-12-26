import { useState } from 'react';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

export function OwnershipBanner({ slug, refresh }: { slug: string; refresh: () => Promise<void> }) {
  const mutation = useMutation();
  const act = (path: string, method?: string) => void mutation.run(async () => { await api('/pro/' + slug + path, {}, method); await refresh(); });
  return <div className="field-card field-stack-tight" role="status">
    <strong>{t('On vous propose de devenir propriétaire de ce commerce.')}</strong>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    <div className="field-row">
      <button type="button" disabled={mutation.busy} onClick={() => act('/ownership/accept')}>{t('Accepter la propriété')}</button>
      <button type="button" className="secondary" disabled={mutation.busy} onClick={() => act('/ownership', 'DELETE')}>{t('Refuser')}</button>
    </div>
  </div>;
}

export function OwnershipTransfer({ slug, members }: { slug: string; members: { user_id: string; label: string }[] }) {
  const [userId, setUserId] = useState('');
  const [sent, setSent] = useState(false);
  const mutation = useMutation();
  return <form className="field-card field-form" onSubmit={event => {
    event.preventDefault();
    void mutation.run(async () => { await api('/pro/' + slug + '/ownership', { userId }); setSent(true); });
  }}>
    <h2>{t('Transférer la propriété')}</h2>
    <p className="field-muted field-meta-line">{t('La personne choisie doit accepter dans les 48 heures. Vous deviendrez gérant.')}</p>
    <label>{t('Membre de l’équipe')}<select required value={userId} onChange={event => { setUserId(event.target.value); setSent(false); }}>
      <option value="">{t('Choisir')}</option>
      {members.map(item => <option key={item.user_id} value={item.user_id}>{item.label}</option>)}
    </select></label>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    {sent && <p role="status">{t('Proposition envoyée.')}</p>}
    <div><button disabled={mutation.busy || !userId}>{t('Proposer le transfert')}</button></div>
  </form>;
}
