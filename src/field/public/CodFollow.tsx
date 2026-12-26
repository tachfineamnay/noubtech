import { useState, type FormEvent } from 'react';
import { codStatusLabels, type CodPublic, type CodStatus } from '../../../shared/cod';
import { api } from '../api';
import { useMutation } from '../live';
import { t } from '../lang';

const steps: CodStatus[] = ['recue', 'confirmee', 'preparation', 'expediee', 'livraison', 'livree'];

export function CodFollow({ path, order, onChange }: { path: string; order: CodPublic; onChange: () => unknown }) {
  const mutation = useMutation();
  const [editing, setEditing] = useState(false);
  const send = (body: object, after?: () => void) => void mutation.run(async () => { await api(path + '/cod', body); after?.(); await onChange(); });
  const editable = ['recue', 'confirmee', 'preparation'].includes(order.status);
  const reachable = editable || order.status === 'expediee' || order.status === 'livraison';
  const fields = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>; };
  const shown = steps.includes(order.status) ? steps : [...steps.filter(step => order.history[step]), order.status];

  return <>
    <section className="field-card field-stack" aria-label={t('Votre commande')}>
      <div className="field-row-between"><h2>{t('Votre commande')}</h2><span className="field-badge" role="status">{t(codStatusLabels[order.status])}</span></div>
      <strong dir="auto">{order.product}</strong>
      <p className="field-offer-price field-tabular">{t('{amount} MAD à payer à la livraison', { amount: order.amount_mad })}</p>
      <ol className="field-stack-tight">{shown.map(step => <li key={step} className={order.history[step] ? '' : 'field-muted'}>
        {t(codStatusLabels[step])}{order.history[step] && ' · ' + new Date(order.history[step]!).toLocaleString('fr-MA', { timeZone: 'Africa/Casablanca', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
      </li>)}</ol>
    </section>
    <section className="field-card field-stack">
      <h2>{t('Livraison')}</h2>
      <p><span dir="auto">{order.address}, {order.city}</span></p>
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      {editable && !editing && <div className="field-row">
        {order.client_confirmed_at ? <span className="field-status-ok">{t('Adresse confirmée')}</span>
          : <button type="button" disabled={mutation.busy} onClick={() => send({ action: 'confirm' })}>{t('Confirmer mon adresse')}</button>}
        <button type="button" className="secondary" onClick={() => setEditing(true)}>{t('Corriger')}</button>
      </div>}
      {editing && <form className="field-form field-inline-form" onSubmit={event => send({ action: 'update', ...fields(event) }, () => setEditing(false))}>
        <label>{t('Adresse')}<input name="address" dir="auto" required maxLength={240} defaultValue={order.address} autoComplete="street-address" /></label>
        <label>{t('Ville')}<input name="city" dir="auto" required maxLength={80} defaultValue={order.city} autoComplete="address-level2" /></label>
        <label>{t('Téléphone')}<input name="phone" type="tel" required maxLength={40} autoComplete="tel" /></label>
        <div className="field-row"><button disabled={mutation.busy}>{t('Enregistrer')}</button>
          <button type="button" className="secondary" onClick={() => setEditing(false)}>{t('Fermer')}</button></div>
      </form>}
      {reachable && <>
        <form className="field-row" onSubmit={event => send({ action: 'slot', ...fields(event) })}>
          <label>{t('Quand vous livrer ?')}<input name="slot" required maxLength={80} defaultValue={order.delivery_slot} placeholder={t('Ex. demain après 17h')} /></label>
          <button disabled={mutation.busy}>{t('Envoyer')}</button>
        </form>
        <form className="field-row" onSubmit={event => send({ action: 'unavailable', ...fields(event) })}>
          <label>{t('Un empêchement ?')}<input name="note" required maxLength={160} defaultValue={order.unavailable_note} /></label>
          <button className="secondary" disabled={mutation.busy}>{t('Signaler')}</button>
        </form>
      </>}
    </section>
    {order.canRate && <form className="field-card field-form" onSubmit={event => { const values = fields(event); send({ action: 'rate', rating: Number(values.rating), comment: values.comment }); }}>
      <h2>{t('Votre avis sur cette commande')}</h2>
      <label>{t('Note')}<select name="rating" required defaultValue=""><option value="" disabled>{t('Choisir')}</option>{[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value}/5</option>)}</select></label>
      <label>{t('Commentaire (facultatif)')}<textarea name="comment" maxLength={400} rows={3} /></label>
      <div><button disabled={mutation.busy}>{t('Envoyer mon avis')}</button></div>
    </form>}
    {order.rating !== null && <p className="field-card" role="status">{t('Merci pour votre avis : {rating}/5', { rating: order.rating })}</p>}
  </>;
}
