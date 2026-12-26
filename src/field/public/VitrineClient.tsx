import { useEffect, useRef, useState, type FormEvent } from 'react';
import { WaitlistJoin } from './WaitlistJoin';
import { t } from '../lang';
import {
  formatOfferPrice,
  offerActionLabels,
  offerKindLabels,
  orderStatusLabel,
  resolveOfferTicketMode,
  type OrderTimingChoice,
  type PublicOrderSummary,
  type PublicVitrineOffer,
} from '../../../shared/vitrine';
import { api, ApiError } from '../api';
import { useLive, useMutation } from '../live';
import { slotTime, ticketHref, time, type Receipt, type Shop, type Slot } from '../types';

type PublicOffersResponse = { offers: PublicVitrineOffer[] };
type OrderReceipt = Receipt & { orderId: string };

function arrival() {
  const source = new URLSearchParams(location.search).get('src');
  return source === 'qrib' || source === 'instagram' || source === 'whatsapp' ? source : undefined;
}

export function VitrineOffersSection({
  shop,
  slots,
  allowNow,
  onOrderCreated,
}: {
  shop: Shop;
  slots: Slot[];
  allowNow: boolean;
  onOrderCreated: (receipt: OrderReceipt) => void;
}) {
  const { data, load } = useLive<PublicOffersResponse>('/public/' + shop.slug + '/offers', '/public/' + shop.slug + '/events');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<PublicVitrineOffer | null>(null);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [timingChoice, setTimingChoice] = useState<OrderTimingChoice>(allowNow ? 'daba' : 'men_be3d');
  const [slotValue, setSlotValue] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [askDistinct, setAskDistinct] = useState(false);
  const [confirmation, setConfirmation] = useState<{ offer: PublicVitrineOffer; receipt: OrderReceipt } | null>(null);
  const requestRef = useRef<{ id: string; body: string } | null>(null);
  const mutation = useMutation();

  const detailRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  // Le détail et la confirmation s'ouvrent loin du bouton touché : on y amène l'écran et le focus.
  useEffect(() => {
    const target = selected ? detailRef.current : confirmation ? confirmRef.current : null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [selected?.id, confirmation?.receipt.id]);

  // Arrivée depuis Qrib : l'offre choisie s'ouvre directement.
  useEffect(() => {
    const wanted = data?.offers.find(item => item.id === new URLSearchParams(location.search).get('offer'));
    if (wanted && !selected && !confirmation) openOffer(wanted);
  }, [Boolean(data)]);

  // L'offre ouverte suit la liste : le prix affiché et envoyé reste celui du commerce.
  useEffect(() => {
    setSelected(current => current && (data?.offers.find(item => item.id === current.id) ?? current));
  }, [data]);

  const offers = data?.offers ?? [];
  if (!offers.length) return null;

  const categories = Array.from(new Set(offers.map(item => item.category.trim()).filter(Boolean)));
  const visibleOffers = category ? offers.filter(item => item.category.trim() === category) : offers;

  const selectedMode = selected
    ? resolveOfferTicketMode(
      selected.action,
      shop.mode,
      shop.nouba_enabled !== false && (shop.nouba_enabled || shop.mode === 'nouba'),
      shop.wajed_enabled !== false && (shop.wajed_enabled || shop.mode === 'wajed'),
    )
    : 'nouba';

  const supportsTimingChoice = selected ? (selected.action === 'reserver' || selected.action === 'commander' || selectedMode === 'nouba') : false;

  function openOffer(offer: PublicVitrineOffer) {
    setSelected(offer);
    void api('/public/' + shop.slug + '/offers/' + offer.id + '/view', {}).catch(() => undefined);
    setShowOrderForm(false);
    setTimingChoice(allowNow ? 'daba' : 'men_be3d');
    setSlotValue('');
    mutation.clearError();
  }

  function closeOffer() {
    setAskDistinct(false);
    setSelected(null);
    setShowOrderForm(false);
    mutation.clearError();
  }

  function submitOrder(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    const newJourney = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'newJourney' || undefined;
    const [resourceId, slot] = slotValue ? slotValue.split('|') : [];
    const payload = {
      offerId: selected.id,
      price_type: selected.price_type,
      price_mad: selected.price_mad,
      name: name.trim(),
      phone: phone.trim(),
      timing_choice: supportsTimingChoice ? timingChoice : 'daba',
      ...(slot && timingChoice === 'men_be3d' && selectedMode === 'nouba' ? { slot, resourceId } : {}),
      note: note.trim(),
      source: arrival(),
      consent,
      website,
      newJourney,
    };
    const serialized = JSON.stringify(payload);
    if (!requestRef.current || requestRef.current.body !== serialized) {
      requestRef.current = { id: crypto.randomUUID(), body: serialized };
    }
    void mutation.run(async () => {
      try {
        const receipt = await api<OrderReceipt>('/public/' + shop.slug + '/orders', {
          ...payload,
          requestId: requestRef.current!.id,
        });
        requestRef.current = null;
        setConfirmation({ offer: selected, receipt });
        setShowOrderForm(false);
        setSelected(null);
        setName('');
        setPhone('');
        setNote('');
        setConsent(false);
        setWebsite('');
        setAskDistinct(false);
        onOrderCreated(receipt);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status && cause.status < 500) {
          requestRef.current = null;
        }
        setAskDistinct(cause instanceof ApiError && cause.code === 'ACTIVE_TICKET');
        if (cause instanceof ApiError && cause.code === 'PRICE_CHANGED') void load();
        throw cause;
      }
    });
  }

  return <>
    <section className="field-card field-stack" id="vitrine">
      <div className="field-row-between">
        <div>
          <h2>{t('Nos offres')}</h2>
          <p className="field-muted">{t('Réservez ou commandez sans compte.')}</p>
        </div>
      </div>

      {categories.length > 1 && (
        <div className="field-tabs" role="group" aria-label={t('Filtrer par catégorie')}>
          <button
            type="button"
            className={!category ? '' : 'secondary'}
            aria-pressed={!category}
            onClick={() => setCategory('')}
          >
            {t('Tout')}
          </button>
          {categories.map(item => (
            <button
              key={item}
              type="button"
              className={category === item ? '' : 'secondary'}
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
      )}

      {confirmation && (
        <div className="field-vitrine-confirm field-stack-tight" role="status" tabIndex={-1} ref={confirmRef}>
          <strong>{t('Demande envoyée : {v1}', { v1: confirmation.offer.title })}</strong>
          <p className="field-muted field-meta-line field-tabular">{t('Prix : {v1}', { v1: formatOfferPrice(confirmation.offer.price_type, confirmation.offer.price_mad) })}</p>
          <div className="field-row">
            <a className="field-button" href={ticketHref(shop.slug, confirmation.receipt.token)}>
              {t('Suivre ma demande')}
            </a>
            <button type="button" className="secondary" onClick={() => setConfirmation(null)}>
              {t('Fermer')}
            </button>
          </div>
        </div>
      )}

      <div className="field-grid">
        {visibleOffers.map(offer => (
          <article className="field-offer-card field-stack-tight" key={offer.id}>
            {offer.photo && (
              <img src={offer.photo} alt={offer.title} className="field-offer-card-img" loading="lazy" />
            )}
            <div className="field-stack-tight">
              <div className="field-status-line">
                <span className="field-badge field-badge-muted">{t(offerKindLabels[offer.kind])}</span>
                {offer.category && <span className="field-muted field-meta-line">{offer.category}</span>}
              </div>
              <h3>{offer.title}</h3>
              <p className="field-offer-price field-tabular">{formatOfferPrice(offer.price_type, offer.price_mad)}</p>
              {(offer.duration_minutes || offer.delay_text) && (
                <p className="field-muted field-meta-line field-tabular">
                  {offer.duration_minutes ? `${offer.duration_minutes} min` : ''}
                  {offer.duration_minutes && offer.delay_text ? ' · ' : ''}
                  {offer.delay_text}
                </p>
              )}
              {offer.description && <p className="field-muted field-meta-line field-offer-desc">{offer.description}</p>}
            </div>
            <button type="button" className="secondary" onClick={() => openOffer(offer)}>
              {t('Voir l’offre')}
            </button>
          </article>
        ))}
      </div>
    </section>

    {selected && (
      <section className="field-card field-stack field-vitrine-detail" id="vitrine-detail" aria-label={t('Détail de l’offre')} tabIndex={-1} ref={detailRef}>
        <div className="field-row-between">
          <div className="field-status-line">
            <span className="field-badge field-badge-muted">{t(offerKindLabels[selected.kind])}</span>
            {selected.category && <span className="field-muted field-meta-line">{selected.category}</span>}
          </div>
          <button type="button" className="secondary" onClick={closeOffer}>{t('Fermer')}</button>
        </div>

        {selected.photo && <img src={selected.photo} alt={selected.title} className="field-offer-detail-img" />}

        <div className="field-stack-tight">
          <h2>{selected.title}</h2>
          <p className="field-offer-price-lg field-tabular">{formatOfferPrice(selected.price_type, selected.price_mad)}</p>
          {(selected.duration_minutes || selected.delay_text) && (
            <p className="field-muted field-tabular">
              {selected.duration_minutes ? t('Durée estimée : {v1} min', { v1: selected.duration_minutes }) : ''}
              {selected.duration_minutes && selected.delay_text ? ' · ' : ''}
              {selected.delay_text ? t('Délai : {v1}', { v1: selected.delay_text }) : ''}
            </p>
          )}
        </div>

        {selected.description && <p>{selected.description}</p>}
        {selected.conditions && (
          <div className="field-inline-form field-stack-tight">
            <strong>{t('Conditions')}</strong>
            <p className="field-muted field-meta-line">{selected.conditions}</p>
          </div>
        )}

        <ReportOffer key={selected.id} path={'/public/' + shop.slug + '/offers/' + selected.id} />

        {selected.waitlist ? <WaitlistJoin key={selected.id} slug={shop.slug} offerId={selected.id} kind={selected.waitlist} /> : !showOrderForm ? (
          <div className="field-row">
            <button
              type="button"
              disabled={shop.closed}
              onClick={() => {
                mutation.clearError();
                setShowOrderForm(true);
              }}
            >
              {shop.closed ? t('Commerce fermé') : t(offerActionLabels[selected.action])}
            </button>
          </div>
        ) : (
          <form className="field-form field-inline-form" onSubmit={submitOrder}>
            <h3>{t('Finaliser : {v1}', { v1: t(offerActionLabels[selected.action]) })}</h3>
            <p className="field-muted field-meta-line">{t('Le prix ({v1}) et les conditions affichés sont enregistrés avec votre demande.', { v1: formatOfferPrice(selected.price_type, selected.price_mad) })}</p>

            {supportsTimingChoice && (
              <div className="field-segmented" role="group" aria-label={t('Quand ?')}>
                <button
                  type="button"
                  className={timingChoice === 'daba' ? '' : 'secondary'}
                  aria-pressed={timingChoice === 'daba'}
                  disabled={!allowNow && selectedMode === 'nouba'}
                  onClick={() => setTimingChoice('daba')}
                >
                  {t('Daba')}<small>{t('Maintenant')}</small>
                </button>
                <button
                  type="button"
                  className={timingChoice === 'men_be3d' ? '' : 'secondary'}
                  aria-pressed={timingChoice === 'men_be3d'}
                  onClick={() => setTimingChoice('men_be3d')}
                >
                  {t('Men be3d')}<small>{t('Plus tard')}</small>
                </button>
              </div>
            )}

            {supportsTimingChoice && timingChoice === 'men_be3d' && selectedMode === 'nouba' && slots.length > 0 && (
              <label>{t('Créneau souhaité (facultatif)')}
                <select value={slotValue} onChange={event => setSlotValue(event.target.value)}>
                  <option value="">{t('À confirmer avec le commerce')}</option>
                  {slots.map(slot => (
                    <option key={slot.resource_id + slot.starts_at} value={slot.resource_id + '|' + slot.starts_at}>{t('{v1} · {v2} place(s)', { v1: slotTime(slot.starts_at), v2: slot.available })}</option>
                  ))}
                </select>
              </label>
            )}

            <label>{t('Prénom')}
              <input
                required
                maxLength={60}
                autoComplete="given-name"
                placeholder={t('Ex. Youssef')}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </label>
            <label>{t('Téléphone')}
              <input
                required
                type="tel"
                maxLength={40}
                autoComplete="tel"
                placeholder="06 00 00 00 00"
                value={phone}
                onChange={event => setPhone(event.target.value)}
              />
            </label>
            <label>{t('Note courte (facultatif)')}
              <textarea
                maxLength={240}
                placeholder={t('Précision utile pour le commerce…')}
                value={note}
                onChange={event => setNote(event.target.value)}
              />
            </label>
            <label className="field-check">
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
              {t('Recevoir les alertes utiles par SMS')}
            </label>

            {/* Anti-spam honeypot */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="field-honeypot"
              value={website}
              onChange={event => setWebsite(event.target.value)}
            />

            {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}

            <div className="field-row">
              <button disabled={mutation.busy}>
                {mutation.busy ? t('Envoi…') : t('Envoyer la demande')}
              </button>
              {askDistinct && (
                <button type="submit" name="newJourney" className="secondary" disabled={mutation.busy}>
                  {t('Créer un nouveau ticket distinct')}
                </button>
              )}
              <button type="button" className="secondary" onClick={() => setShowOrderForm(false)}>
                {t('Retour')}
              </button>
            </div>
          </form>
        )}
      </section>
    )}

    {selected && !selected.waitlist && !showOrderForm && (
      <div className="field-vitrine-sticky-bar no-print" role="region" aria-label={t('Action rapide sur l’offre')}>
        <div className="field-vitrine-sticky-info">
          <strong>{selected.title}</strong>
          <span className="field-tabular">{formatOfferPrice(selected.price_type, selected.price_mad)}</span>
        </div>
        <button
          type="button"
          disabled={shop.closed}
          onClick={() => {
            mutation.clearError();
            setShowOrderForm(true);
            document.getElementById('vitrine-detail')?.scrollIntoView({ behavior: 'smooth', block: 'end' });
          }}
        >
          {shop.closed ? t('Fermé') : t(offerActionLabels[selected.action])}
        </button>
      </div>
    )}
  </>;
}

function ReportOffer({ path }: { path: string }) {
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'closed' | 'open' | 'sent'>('closed');
  const mutation = useMutation();
  if (state === 'sent') return <p role="status" className="field-muted field-meta-line">{t('Merci, Noubtech va vérifier cette offre.')}</p>;
  if (state === 'closed') return <div><button type="button" className="secondary" onClick={() => setState('open')}>{t('Signaler cette offre')}</button></div>;
  return <form className="field-form field-inline-form" onSubmit={event => {
    event.preventDefault();
    void mutation.run(async () => { await api(path + '/report', { reason }); setState('sent'); });
  }}>
    <label>{t('Qu’est-ce qui est trompeur ?')}<input required maxLength={300} value={reason} onChange={event => setReason(event.target.value)} /></label>
    {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
    <div className="field-row"><button disabled={mutation.busy || !reason.trim()}>{t('Envoyer le signalement')}</button>
      <button type="button" className="secondary" onClick={() => setState('closed')}>{t('Fermer')}</button></div>
  </form>;
}

export function OrderFollowCard({ order, path, onChange }: { order: PublicOrderSummary; path: string; onChange: () => unknown }) {
  const mutation = useMutation();
  const answer = (accept: boolean) => void mutation.run(async () => {
    await api(path + '/proposal', { accept });
    await onChange();
  });
  return <section className="field-card field-stack" aria-label={t('Détails de la commande Vitrine')}>
    <div className="field-row-between">
      <h2>{t('Votre commande')}</h2>
      <span className={`field-badge${order.status === 'demande' ? ' field-badge-accent' : order.status === 'terminee' ? ' field-badge-ok' : ''}`}>
        {t(orderStatusLabel(order.status, order.snapshot_kind))}
      </span>
    </div>
    <div className="field-stack-tight">
      <strong>{order.snapshot_title}</strong>
      <p className="field-offer-price field-tabular">
        {formatOfferPrice(order.snapshot_price_type, order.snapshot_price_mad)}
      </p>
      <p className="field-muted field-meta-line field-tabular">
        {t(offerKindLabels[order.snapshot_kind])}
        {order.snapshot_category ? ` · ${order.snapshot_category}` : ''}
        {` · ${order.timing_choice === 'men_be3d' ? t('Men be3d') : t('Daba')}`}
        {order.snapshot_duration_minutes ? ` · ${order.snapshot_duration_minutes} min` : ''}
        {order.snapshot_delay_text ? ` · ${order.snapshot_delay_text}` : ''}
      </p>
      <p className="field-muted field-meta-line">{t('Demandée le {v1}', { v1: time(order.created_at) })}</p>
    </div>
    {order.snapshot_conditions && (
      <p className="field-muted field-meta-line">{t('Conditions : {v1}', { v1: order.snapshot_conditions })}</p>
    )}
    {order.note && <p className="field-meta-line">{t('Votre note : {v1}', { v1: order.note })}</p>}
    {order.refusal_reason && <p className="field-error">{t('Motif du refus : {v1}', { v1: order.refusal_reason })}</p>}
    {order.proposed_slot && ['demande', 'confirmee'].includes(order.status) && <div className="field-inline-form field-stack-tight" role="status">
      <strong>{t('Le commerce propose un autre créneau : {slot}', { slot: new Date(order.proposed_slot).toLocaleString('fr-MA', { timeZone: 'Africa/Casablanca', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) })}</strong>
      {mutation.error && <p className="field-error" role="alert">{mutation.error}</p>}
      <div className="field-row">
        <button type="button" disabled={mutation.busy} onClick={() => answer(true)}>{t('Accepter')}</button>
        <button type="button" className="secondary" disabled={mutation.busy} onClick={() => answer(false)}>{t('Garder mon créneau')}</button>
      </div>
    </div>}
  </section>;
}
