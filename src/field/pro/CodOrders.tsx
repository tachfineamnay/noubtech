import { useRef, useState, type FormEvent } from 'react';
import { COD_TRANSITIONS, codStatusLabels, type CodRow, type CodStatus } from '../../../shared/cod';
import { originLabels, type TicketOrigin } from '../../../shared/templates';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { t } from '../lang';

export function CodOrders({ slug }: { slug: string }) {
  const path = '/pro/' + slug;
  const { data, error, load } = useLive<{ orders: CodRow[] }>(path + '/cod', path + '/events');
  const mutation = useMutation();
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<Record<string, string>>({});
  const requestId = useRef(crypto.randomUUID());

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void mutation.run(async () => {
      await api(path + '/cod', {
        ...Object.fromEntries(['name', 'phone', 'product', 'city', 'address', 'note'].map(key => [key, String(fields.get(key) ?? '')])),
        amount_mad: Number(fields.get('amount_mad')), consent: fields.has('consent'), requestId: requestId.current,
      });
      requestId.current = crypto.randomUUID();
      form.reset();
      setOpen(false);
      await load();
    });
  }
  const move = (id: string, status: CodStatus) => void mutation.run(async () => { await api(`${path}/cod/${id}/status`, { status }); await load(); });
  const share = (order: CodRow) => void mutation.run(async () => {
    const { url } = await api<{ url: string }>(`${path}/cod/${order.id}/link`, {});
    setLinks(current => ({ ...current, [order.id]: url }));
  });

  return <div className="field-stack">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div><h2>{t('Commandes à la livraison')}</h2><p className="field-muted">{t('Paiement à la livraison : Noubtech n’encaisse rien et ne livre pas.')}</p></div>
        <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? t('Fermer') : t('Nouvelle commande')}</button>
      </div>
      {(error || mutation.error) && <p className="field-error" role="alert">{mutation.error || error}</p>}
      {open && <form className="field-form field-inline-form" onSubmit={create}>
        <div className="field-form-grid">
          <label>{t('Client')}<input name="name" required maxLength={60} /></label>
          <label>{t('Téléphone')}<input name="phone" type="tel" required maxLength={40} /></label>
          <label>{t('Produit')}<input name="product" required maxLength={160} /></label>
          <label>{t('Montant à encaisser (MAD)')}<input name="amount_mad" type="number" min={0} max={1000000} required /></label>
          <label>{t('Ville')}<input name="city" required maxLength={80} /></label>
          <label>{t('Adresse')}<input name="address" required maxLength={240} /></label>
          <label>{t('Note')}<input name="note" maxLength={240} /></label>
        </div>
        <label className="field-check"><input type="checkbox" name="consent" /> {t('Le client accepte les messages de suivi')}</label>
        <div><button disabled={mutation.busy}>{t('Créer la commande')}</button></div>
      </form>}
    </section>
    {!data ? <p role="status" className="field-muted">{t('Chargement…')}</p> : !data.orders.length && <p className="field-card field-muted">{t('Aucune commande pour le moment.')}</p>}
    {data?.orders.map(order => <article key={order.id} className="field-card field-stack">
      <div className="field-row-between">
        <h3><span dir="auto">{order.product}</span> · {order.amount_mad} MAD</h3>
        <span className="field-badge">{t(codStatusLabels[order.status])}</span>
      </div>
      <p className="field-meta-line">{order.name} · <bdi>{order.phone ?? order.phone_masked}</bdi></p>
      <p className="field-muted field-meta-line"><span dir="auto">{order.address}, {order.city}</span> · {t(originLabels[order.origin as TicketOrigin])}</p>
      {order.note && <p className="field-meta-line">{order.note}</p>}
      {order.client_confirmed_at && <p className="field-status-ok field-meta-line">{t('Adresse confirmée par le client')}</p>}
      {order.delivery_slot && <p className="field-meta-line">{t('Créneau souhaité : {slot}', { slot: order.delivery_slot })}</p>}
      {order.unavailable_note && <p className="field-error">{t('Client indisponible : {note}', { note: order.unavailable_note })}</p>}
      {order.rating !== null && <p className="field-meta-line">{t('Avis vérifié : {rating}/5', { rating: order.rating })}{order.rating_comment ? ' · ' + order.rating_comment : ''}</p>}
      <div className="field-row">
        {COD_TRANSITIONS[order.status].map(status => <button key={status} type="button" className={status === 'refusee' || status === 'retour' ? 'secondary' : ''}
          disabled={mutation.busy} onClick={() => move(order.id, status)}>{t(codStatusLabels[status])}</button>)}
        {links[order.id]
          ? order.phone && <a className="field-button secondary" href={'https://wa.me/' + order.phone.slice(1) + '?text=' + encodeURIComponent(t('Suivez votre commande : {url}', { url: links[order.id] }))}>{t('Envoyer sur WhatsApp')}</a>
          : <button type="button" className="secondary" disabled={mutation.busy} onClick={() => share(order)}>{t('Lien de suivi')}</button>}
      </div>
      {links[order.id] && <label>{t('Lien de suivi')}<input readOnly value={links[order.id]} onFocus={event => event.currentTarget.select()} /></label>}
    </article>)}
  </div>;
}
