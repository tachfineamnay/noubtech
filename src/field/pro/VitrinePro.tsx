import { useState, type ChangeEvent, type FormEvent } from 'react';
import { WaitlistPanel } from './WaitlistPanel';
import { OfferHistory } from './OfferHistory';
import { SlotPicker, slotLabel } from '../SlotPicker';
import { t } from '../lang';
import {
  OFFER_ACTIONS,
  OFFER_KINDS,
  OFFER_PRICE_TYPES,
  formatOfferPrice,
  offerActionLabels,
  offerKindLabels,
  offerPriceTypeLabels,
  orderStatusLabel,
  type OfferAction,
  type OfferKind,
  type OfferPriceType,
  type OrderStatus,
  type VitrineOffer,
  type VitrineOrder,
} from '../../../shared/vitrine';
import { api } from '../api';
import { useLive, useMutation } from '../live';
import { channelLabel } from './ReviewPro';
import { slotTime, time, wa, type ProSnapshot } from '../types';

type OffersResponse = { offers: VitrineOffer[]; canManage: boolean };
export type OrdersResponse = { orders: VitrineOrder[]; pendingCount: number; canManage: boolean };

type OfferFormState = {
  id?: string;
  title: string;
  kind: OfferKind;
  category: string;
  description: string;
  conditions: string;
  price_type: OfferPriceType;
  price_mad: string;
  duration_minutes: string;
  delay_text: string;
  photo: string | null;
  action: OfferAction;
  active: boolean;
  service_id: string;
  waitlist: VitrineOffer['waitlist'];
};

function emptyOfferForm(): OfferFormState {
  return {
    title: '',
    kind: 'service',
    category: '',
    description: '',
    conditions: '',
    price_type: 'fixe',
    price_mad: '',
    duration_minutes: '',
    delay_text: '',
    photo: null,
    action: 'commander',
    active: true,
    service_id: '',
    waitlist: '',
  };
}

function offerToForm(offer: VitrineOffer): OfferFormState {
  return {
    id: offer.id,
    title: offer.title,
    kind: offer.kind,
    category: offer.category,
    description: offer.description,
    conditions: offer.conditions,
    price_type: offer.price_type,
    price_mad: offer.price_mad === null ? '' : String(offer.price_mad),
    duration_minutes: offer.duration_minutes === null ? '' : String(offer.duration_minutes),
    delay_text: offer.delay_text,
    photo: offer.photo,
    action: offer.action,
    active: offer.active,
    service_id: offer.service_id ?? '',
    waitlist: offer.waitlist,
  };
}

function readImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(t('Impossible de lire cette image.')));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      if (result.length <= 440_000 && /^data:image\/(png|jpeg|webp);base64,/.test(result)) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error(t('Image invalide.')));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(t('Compression indisponible.')));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/webp', 0.8);
        if (compressed.length > 445_000) {
          const fallback = canvas.toDataURL('image/jpeg', 0.7);
          if (fallback.length > 445_000) {
            reject(new Error(t('Image trop lourde (max ~330 Ko).')));
            return;
          }
          resolve(fallback);
          return;
        }
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function OffersManager({ data, refresh }: { data: ProSnapshot; refresh: () => Promise<void> }) {
  const path = '/pro/' + data.shop.slug;
  const { data: response, error, load } = useLive<OffersResponse>(path + '/offers', path + '/events');
  const mutation = useMutation();
  const [form, setForm] = useState<OfferFormState | null>(null);
  const [photoError, setPhotoError] = useState('');

  if (!response) {
    return <section className="field-card field-stack">
      <h2>{t('Offres Vitrine')}</h2>
      <p role={error ? 'alert' : 'status'} className={error ? 'field-error' : 'field-muted'}>
        {error || t('Chargement des offres…')} {error && <button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button>}
      </p>
    </section>;
  }

  const { offers, canManage } = response;

  async function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    setPhotoError('');
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setPhotoError(t('Utilisez une image PNG, JPEG ou WebP.'));
      return;
    }
    try {
      const encoded = await readImageDataUrl(file);
      setForm(prev => (prev ? { ...prev, photo: encoded } : prev));
    } catch (cause) {
      setPhotoError((cause as Error).message);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const priceMad = form.price_type === 'sur_devis' ? null : Number(form.price_mad);
    const durationMinutes = form.duration_minutes.trim() ? Number(form.duration_minutes) : null;
    const payload = {
      title: form.title.trim(),
      kind: form.kind,
      category: form.category.trim(),
      description: form.description.trim(),
      conditions: form.conditions.trim(),
      price_type: form.price_type,
      price_mad: priceMad,
      duration_minutes: durationMinutes,
      delay_text: form.delay_text.trim(),
      photo: form.photo,
      action: form.action,
      active: form.active,
      service_id: form.service_id || null,
      waitlist: form.waitlist,
    };
    void mutation.run(async () => {
      if (form.id) {
        await api(path + '/offers/' + form.id, payload);
      } else {
        await api(path + '/offers', payload);
      }
      setForm(null);
      setPhotoError('');
      await Promise.all([load(), refresh()]);
    });
  }

  function toggleActive(offer: VitrineOffer) {
    void mutation.run(async () => {
      await api(path + '/offers/' + offer.id, { active: !offer.active });
      await Promise.all([load(), refresh()]);
    });
  }

  function duplicateOffer(offer: VitrineOffer) {
    void mutation.run(async () => {
      await api(path + '/offers/' + offer.id + '/duplicate', {});
      await Promise.all([load(), refresh()]);
    });
  }

  function moveOffer(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= offers.length) return;
    const ids = offers.map(item => item.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    void mutation.run(async () => {
      await api(path + '/offers/reorder', { ids });
      await load();
    });
  }

  return <div className="field-stack">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <h2>{t('Vos offres')}</h2>
          <p className="field-muted">{t('Présentez vos produits et services directement sur la page client.')}</p>
        </div>
        {canManage && !form && (
          <button type="button" onClick={() => { setPhotoError(''); setForm(emptyOfferForm()); }}>
            {t('Ajouter une offre')}
          </button>
        )}
      </div>

      {!canManage && (
        <p className="field-muted field-meta-line">
          {t('La création et la modification des offres sont réservées au responsable et à la secrétaire.')}
        </p>
      )}

      {(error || mutation.error || photoError) && (
        <p className="field-error" role="alert">{mutation.error || photoError || error}</p>
      )}

      {form && canManage && (
        <form className="field-inline-form field-form field-vitrine-form" onSubmit={submit}>
          <h3>{form.id ? t('Modifier l’offre') : t('Nouvelle offre')}</h3>
          <div className="field-form-grid">
            <label>{t('Titre')}
              <input
                required
                maxLength={80}
                placeholder={t('Ex. Coupe + Barbe Prestige')}
                value={form.title}
                onChange={event => setForm({ ...form, title: event.target.value })}
              />
            </label>
            <label>{t('Type')}
              <select
                value={form.kind}
                onChange={event => setForm({ ...form, kind: event.target.value as OfferKind })}
              >
                {OFFER_KINDS.map(kind => <option key={kind} value={kind}>{t(offerKindLabels[kind])}</option>)}
              </select>
            </label>
            <label>{t('Catégorie')}
              <input
                maxLength={50}
                placeholder={t('Ex. Soins, Accessoires…')}
                value={form.category}
                onChange={event => setForm({ ...form, category: event.target.value })}
              />
            </label>
            <label>{t('Disponibilité')}
              <select value={form.waitlist} onChange={event => setForm({ ...form, waitlist: event.target.value as VitrineOffer['waitlist'] })}>
                <option value="">{t('Commande directe')}</option>
                <option value="restock">{t('En rupture : liste d’attente')}</option>
                <option value="precommande">{t('Précommande : liste d’attente')}</option>
              </select>
            </label>
            <label>{t('Action principale')}
              <select
                value={form.action}
                onChange={event => setForm({ ...form, action: event.target.value as OfferAction })}
              >
                {OFFER_ACTIONS.map(action => <option key={action} value={action}>{t(offerActionLabels[action])}</option>)}
              </select>
            </label>
          </div>

          <div className="field-form-grid">
            <label>{t('Type de prix')}
              <select
                value={form.price_type}
                onChange={event => {
                  const next = event.target.value as OfferPriceType;
                  setForm({ ...form, price_type: next, price_mad: next === 'sur_devis' ? '' : form.price_mad });
                }}
              >
                {OFFER_PRICE_TYPES.map(type => <option key={type} value={type}>{t(offerPriceTypeLabels[type])}</option>)}
              </select>
            </label>
            {form.price_type !== 'sur_devis' && (
              <label>{t('Prix (MAD)')}
                <input
                  type="number"
                  required
                  min={0}
                  max={1000000}
                  step={1}
                  inputMode="numeric"
                  value={form.price_mad}
                  onChange={event => setForm({ ...form, price_mad: event.target.value })}
                />
              </label>
            )}
            <label>{t('Durée (minutes, facultatif)')}
              <input
                type="number"
                min={1}
                max={1440}
                step={1}
                inputMode="numeric"
                placeholder={t('Ex. 30')}
                value={form.duration_minutes}
                onChange={event => setForm({ ...form, duration_minutes: event.target.value })}
              />
            </label>
            <label>{t('Délai affiché (facultatif)')}
              <input
                maxLength={80}
                placeholder={t('Ex. Prêt en 2h, Sous 24h')}
                value={form.delay_text}
                onChange={event => setForm({ ...form, delay_text: event.target.value })}
              />
            </label>
          </div>

          <label>{t('Description')}
            <textarea
              maxLength={600}
              placeholder={t('Ce qui est inclus, conseils utiles…')}
              value={form.description}
              onChange={event => setForm({ ...form, description: event.target.value })}
            />
          </label>

          <label>{t('Conditions visibles avant commande')}
            <textarea
              maxLength={400}
              placeholder={t('Ex. Paiement sur place au retrait, acompte si pièce spéciale…')}
              value={form.conditions}
              onChange={event => setForm({ ...form, conditions: event.target.value })}
            />
          </label>

          <div className="field-form-grid">
            <label>{t('Prestation liée (pour le ticket)')}
              <select
                value={form.service_id}
                onChange={event => setForm({ ...form, service_id: event.target.value })}
              >
                <option value="">{t('Automatique ({v1})', { v1: data.services[0]?.name ?? t('défaut') })}</option>
                {data.services.map(service => (
                  <option key={service.id} value={service.id}>{t('{v1} ({v2} min)', { v1: service.name, v2: service.minutes })}</option>
                ))}
              </select>
            </label>
            <label>{t('Photo facultative (PNG, JPEG, WebP)')}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => void onPhotoChange(event)} />
            </label>
          </div>

          {form.photo && (
            <div className="field-row">
              <img src={form.photo} alt={t('Aperçu de l’offre')} className="field-vitrine-thumb" />
              <button type="button" className="secondary" onClick={() => setForm({ ...form, photo: null })}>
                {t('Retirer la photo')}
              </button>
            </div>
          )}

          <label className="field-check">
            <input
              type="checkbox"
              checked={form.active}
              onChange={event => setForm({ ...form, active: event.target.checked })}
            />
            {t('Visible côté client')}
          </label>

          <div className="field-row">
            <button disabled={mutation.busy}>
              {mutation.busy ? t('Enregistrement…') : form.id ? t('Enregistrer') : t('Créer l’offre')}
            </button>
            <button type="button" className="secondary" onClick={() => { setForm(null); setPhotoError(''); }}>
              {t('Annuler')}
            </button>
          </div>
        </form>
      )}
    </section>

    {!offers.length ? (
      <section className="field-card field-stack">
        <p className="field-muted">{t('Aucune offre pour l’instant. Ajoutez votre premier produit ou service.')}</p>
      </section>
    ) : (
      <div className="field-grid">
        {offers.map((offer, index) => (
          <article className={`field-card field-stack${offer.active ? '' : ' field-offer-muted'}`} key={offer.id}>
            <div className="field-offer-head">
              {offer.photo && <img src={offer.photo} alt="" className="field-vitrine-thumb" />}
              <div className="field-stack-tight">
                <div className="field-status-line">
                  <h3>{offer.title}</h3>
                  <span className={`field-badge${offer.active ? '' : ' field-badge-muted'}`}>
                    {offer.active ? t('Active') : t('Masquée')}
                  </span>
                </div>
                <p className="field-muted field-meta-line">
                  {t(offerKindLabels[offer.kind])}
                  {offer.category ? ` · ${offer.category}` : ''}
                  {` · ${t(offerActionLabels[offer.action])}`}
                  {` · ${offer.ticket_mode === 'wajed' ? t('Wajed') : t('Nouba')}`}
                </p>
                <p className="field-offer-price field-tabular">
                  {formatOfferPrice(offer.price_type, offer.price_mad)}
                </p>
                {offer.stats && <p className="field-muted field-meta-line field-tabular">
                  {t('{views} vues · {orders} commandes · {confirmed} confirmées · {clicks} clics avis', { views: offer.stats.views, orders: offer.stats.orders, confirmed: offer.stats.confirmed, clicks: offer.stats.reviewClicks })}
                </p>}
                {offer.hidden_reason && <p className="field-error">{t('Masquée par Noubtech : {reason}', { reason: offer.hidden_reason })}</p>}
              </div>
            </div>

            {(offer.duration_minutes || offer.delay_text) && (
              <p className="field-muted field-meta-line field-tabular">
                {offer.duration_minutes ? t('Durée : {v1} min', { v1: offer.duration_minutes }) : ''}
                {offer.duration_minutes && offer.delay_text ? ' · ' : ''}
                {offer.delay_text ? t('Délai : {v1}', { v1: offer.delay_text }) : ''}
              </p>
            )}

            {offer.description && <p className="field-meta-line">{offer.description}</p>}
            {offer.conditions && <p className="field-muted field-meta-line">{t('Conditions : {v1}', { v1: offer.conditions })}</p>}

            {canManage && (
              <div className="field-row">
                <button type="button" className="secondary" disabled={mutation.busy} onClick={() => setForm(offerToForm(offer))}>
                  {t('Modifier')}
                </button>
                <button type="button" className="secondary" disabled={mutation.busy} onClick={() => toggleActive(offer)}>
                  {offer.active ? t('Masquer') : t('Activer')}
                </button>
                <button type="button" className="secondary" disabled={mutation.busy} onClick={() => duplicateOffer(offer)}>
                  {t('Dupliquer')}
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-label={t('Monter l’offre')}
                  disabled={mutation.busy || index === 0}
                  onClick={() => moveOffer(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="secondary"
                  aria-label={t('Descendre l’offre')}
                  disabled={mutation.busy || index === offers.length - 1}
                  onClick={() => moveOffer(index, 1)}
                >
                  ↓
                </button>
              </div>
            )}
            {canManage && <OfferHistory path={path + '/offers/' + offer.id} />}
            {canManage && offer.waitlist && <WaitlistPanel path={path + '/offers/' + offer.id} />}
          </article>
        ))}
      </div>
    )}
  </div>;
}

type OrderFilter = 'all' | 'demande' | 'active' | 'closed';

export function OrdersManager({
  data,
  refresh,
  onRequestReview,
}: {
  data: ProSnapshot;
  refresh: () => Promise<void>;
  onRequestReview: (ticketId: string) => void;
}) {
  const path = '/pro/' + data.shop.slug;
  const { data: response, error, load } = useLive<OrdersResponse>(path + '/orders', path + '/events');
  const mutation = useMutation();
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [refusing, setRefusing] = useState<{ id: string; reason: string } | null>(null);

  if (!response) {
    return <section className="field-card field-stack">
      <h2>{t('Commandes Vitrine')}</h2>
      <p role={error ? 'alert' : 'status'} className={error ? 'field-error' : 'field-muted'}>
        {error || t('Chargement des commandes…')} {error && <button type="button" className="secondary" onClick={()=>void load()}>{t('Réessayer')}</button>}
      </p>
    </section>;
  }

  const canWrite = data.member.role !== 'viewer';
  const manualReviews = data.reviews.enabled && data.reviews.configured && canWrite && data.reviews.canAccess;
  const automaticReviews = data.reviews.enabled && data.reviews.configured && canWrite && data.reviews.automatic;
  const allOrders = response.orders;

  const visibleOrders = allOrders.filter(order => {
    if (filter === 'demande') return order.status === 'demande';
    if (filter === 'active') return ['confirmee', 'en_cours', 'prete'].includes(order.status);
    if (filter === 'closed') return ['terminee', 'annulee'].includes(order.status);
    return true;
  });

  function updateOrderStatus(id: string, status: OrderStatus, reason?: string, after?: () => void) {
    void mutation.run(async () => {
      await api(path + '/orders/' + id + '/status', { status, ...(reason ? { reason } : {}) });
      after?.();
      await Promise.all([load(), refresh()]);
    });
  }

  return <div className="field-stack">
    <section className="field-card field-stack">
      <div className="field-row-between">
        <div>
          <h2>{t('Commandes')}</h2>
          <p className="field-muted">{t('Les demandes à confirmer apparaissent en premier.')}</p>
        </div>
        <span className={`field-badge${response.pendingCount > 0 ? ' field-badge-accent' : ''} field-tabular`}>{t('{v1} à confirmer', { v1: response.pendingCount })}</span>
      </div>

      <div className="field-tabs" role="group" aria-label={t('Filtrer les commandes')}>
        {([
          ['all', t('Toutes ({v1})', { v1: allOrders.length })],
          ['demande', t('À confirmer ({v1})', { v1: response.pendingCount })],
          ['active', t('En cours / Prêtes')],
          ['closed', t('Terminées / Annulées')],
        ] as [OrderFilter, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filter === key ? '' : 'secondary'}
            aria-pressed={filter === key}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {(error || mutation.error) && (
        <p className="field-error" role="alert">{mutation.error || error}</p>
      )}
    </section>

    {!visibleOrders.length ? (
      <section className="field-card">
        <p className="field-muted">{t('Aucune commande dans cette vue.')}</p>
      </section>
    ) : (
      <div className="field-stack">
        {visibleOrders.map(order => {
          const isPending = order.status === 'demande';
          const isTerminal = order.status === 'terminee' || order.status === 'annulee';
          const finishLabel = order.snapshot_kind === 'produit' ? t('Récupérée') : t('Terminée');
          const progressLabel = order.snapshot_kind === 'produit' ? t('En préparation') : t('En cours');

          return <article
            className={`field-card field-stack${isPending ? ' field-order-pending' : ''}`}
            key={order.id}
          >
            <div className="field-row-between">
              <div className="field-stack-tight">
                <div className="field-status-line">
                  <strong>{order.customer_name}</strong>
                  <span className={`field-badge${isPending ? ' field-badge-accent' : order.status === 'terminee' ? ' field-badge-ok' : ''}`}>
                    {t(orderStatusLabel(order.status, order.snapshot_kind))}
                  </span>
                  <span className="field-badge field-badge-muted">
                    {order.timing_choice === 'men_be3d' ? t('Men be3d') : t('Daba')}
                  </span>
                </div>
                <p className="field-muted field-meta-line field-tabular">
                  {order.snapshot_title} · {formatOfferPrice(order.snapshot_price_type, order.snapshot_price_mad)}
                  {order.snapshot_duration_minutes ? ` · ${order.snapshot_duration_minutes} min` : ''}
                  {order.snapshot_delay_text ? ` · ${order.snapshot_delay_text}` : ''}
                </p>
                <p className="field-muted field-meta-line field-tabular">
                  {t('Reçue le')}{' '}{time(order.created_at)} · {order.resource_name} · {order.ticket_mode === 'wajed' ? t('Wajed') : t('Nouba')}
                  {order.slot_start ? t(' · Créneau {v1}', { v1: slotTime(order.slot_start) }) : ''}
                  {order.phone ? ` · ${order.phone}` : order.phone_masked ? ` · ${order.phone_masked}` : ''}
                </p>
              </div>
            </div>

            {order.snapshot_conditions && (
              <p className="field-muted field-meta-line">{t('Conditions acceptées : {v1}', { v1: order.snapshot_conditions })}</p>
            )}
            {order.note && <p className="field-meta-line">{t('Note client : {v1}', { v1: order.note })}</p>}
            {order.refusal_reason && (
              <p className="field-error">{t('Motif : {v1}', { v1: order.refusal_reason })}</p>
            )}

            <div className="field-row">
              {canWrite && order.status === 'demande' && (
                <>
                  <button
                    type="button"
                    disabled={mutation.busy}
                    onClick={() => updateOrderStatus(order.id, 'confirmee')}
                  >
                    {t('Confirmer')}
                  </button>
                  <button
                    type="button"
                    className="secondary field-danger-btn"
                    disabled={mutation.busy}
                    onClick={() => setRefusing({ id: order.id, reason: '' })}
                  >
                    {t('Refuser')}
                  </button>
                </>
              )}

              {canWrite && order.status === 'confirmee' && (
                <>
                  <button
                    type="button"
                    disabled={mutation.busy}
                    onClick={() => updateOrderStatus(order.id, 'en_cours')}
                  >
                    {progressLabel}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={mutation.busy}
                    onClick={() => updateOrderStatus(order.id, 'prete')}
                  >
                    {t('Prête')}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={mutation.busy}
                    onClick={() => setRefusing({ id: order.id, reason: '' })}
                  >
                    {t('Annuler')}
                  </button>
                </>
              )}

              {canWrite && order.status === 'en_cours' && (
                <>
                  <button
                    type="button"
                    disabled={mutation.busy}
                    onClick={() => updateOrderStatus(order.id, 'prete')}
                  >
                    {t('Prête')}
                  </button>
                  {order.ticket_mode !== 'wajed' && <button
                    type="button"
                    className="secondary"
                    disabled={mutation.busy}
                    onClick={() => updateOrderStatus(order.id, 'terminee')}
                  >
                    {finishLabel}{automaticReviews ? ' + Avis' : ''}
                  </button>}
                </>
              )}

              {canWrite && order.status === 'prete' && order.ticket_mode !== 'wajed' && (
                <button
                  type="button"
                  disabled={mutation.busy}
                  onClick={() => updateOrderStatus(order.id, 'terminee')}
                >
                  {finishLabel}{automaticReviews ? ' + Avis' : ''}
                </button>
              )}

              {order.ticket_mode === 'wajed' && ['en_cours', 'prete'].includes(order.status) && (
                <span className="field-muted field-meta-line">{t('Retrait : saisissez le code du client dans le tableau de bord.')}</span>
              )}

              {order.phone && (
                <>
                  <a className="field-button secondary" href={'tel:' + order.phone}>{t('Appeler')}</a>
                  <a className="field-button secondary" href={wa(order.phone)}>{t('WhatsApp')}</a>
                </>
              )}

              {isTerminal && order.review && (
                <span className="field-muted field-meta-line">{t('Avis déjà demandé · {v1} · {v2}', { v1: time(order.review.createdAt), v2: t(channelLabel(order.review.channel, order.review.copiedAt)) })}</span>
              )}
              {order.status === 'terminee' && !order.review && manualReviews && order.reachable && (
                <button type="button" className="secondary" onClick={() => onRequestReview(order.ticket_id)}>
                  {t('Demander un avis')}
                </button>
              )}
            </div>

            {response.canManage && canWrite && order.ticket_mode === 'nouba' && ['demande', 'confirmee'].includes(order.status) &&
              <div className="field-stack-tight">
                {order.proposed_slot && <p className="field-muted field-meta-line">{t('Créneau proposé, en attente du client : {slot}', { slot: slotLabel(order.proposed_slot) })}</p>}
                <SlotPicker slotsPath={path + '/orders/' + order.id + '/slots'} postPath={path + '/orders/' + order.id + '/propose'}
                  open={t('Proposer un autre créneau')} submit={t('Envoyer au client')} />
              </div>}

            {refusing?.id === order.id && (
              <form
                className="field-inline-form field-form"
                onSubmit={event => {
                  event.preventDefault();
                  updateOrderStatus(order.id, 'annulee', refusing.reason.trim(), () => setRefusing(null));
                }}
              >
                <label>
                  {isPending ? t('Motif du refus (obligatoire, 3 car. min.)') : t('Motif d’annulation (facultatif)')}
                  <input
                    required={isPending}
                    minLength={isPending ? 3 : 0}
                    maxLength={240}
                    placeholder={t('Ex. Indisponible aujourd’hui, rupture de stock…')}
                    value={refusing.reason}
                    onChange={event => setRefusing({ ...refusing, reason: event.target.value })}
                  />
                </label>
                <div className="field-row">
                  <button
                    className="field-cta-coral"
                    disabled={mutation.busy || (isPending && refusing.reason.trim().length < 3)}
                  >
                    {isPending ? t('Confirmer le refus') : t('Confirmer l’annulation')}
                  </button>
                  <button type="button" className="secondary" onClick={() => setRefusing(null)}>
                    {t('Fermer')}
                  </button>
                </div>
              </form>
            )}
          </article>;
        })}
      </div>
    )}
  </div>;
}
