import { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Clock,
  ExternalLink,
  FileLock2,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Plus,
  Sparkles,
  Star,
} from 'lucide-react';
import type { DemoState, WajedItem } from '../types';
import {
  PATTERN_META,
  WAJED_STAGES,
  formatWajedMessage,
  getPublicWajedLabel,
} from '../utils/patternLogic';
import { buildMapsUrls, computeReviewStats } from '../utils/queueLogic';
import { ShopMonogram } from './BrandMark';

interface WajedClientViewProps {
  state: DemoState;
  onCreateWajed: (payload: {
    name: string;
    detail?: string;
    phone?: string;
    visitor?: boolean;
  }) => void;
  onRespondQuote: (itemId: string, accepted: boolean) => void;
  onSubmitReview: (author: string, rating: number, comment: string) => void;
  onGoToFile: () => void;
}

export function WajedClientView({
  state,
  onCreateWajed,
  onRespondQuote,
  onSubmitReview,
  onGoToFile,
}: WajedClientViewProps) {
  const pattern = state.pattern === 'nouba' ? 'wajed' : state.pattern;
  const meta = PATTERN_META[pattern];
  const mapsUrls = buildMapsUrls(state.profile.name, state.profile.quartier);
  const reviewStats = computeReviewStats(state.reviews);

  // Let demo visitors inspect their own ticket or click any active demo code
  const defaultItemId =
    state.visitorWajedId && state.wajedItems.some((i) => i.id === state.visitorWajedId)
      ? state.visitorWajedId
      : state.wajedItems[0]?.id ?? null;

  const [selectedId, setSelectedId] = useState<string | null>(defaultItemId);
  const [showNewForm, setShowNewForm] = useState(false);

  const [name, setName] = useState('');
  const [detail, setDetail] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState('');

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');

  const activeItem: WajedItem | null = showNewForm
    ? null
    : state.wajedItems.find((i) => i.id === (state.visitorWajedId ?? selectedId)) ??
      state.wajedItems.find((i) => i.id === selectedId) ??
      state.wajedItems[0] ??
      null;

  const stageIndex = activeItem ? WAJED_STAGES.indexOf(activeItem.stage) : 0;
  const publicLabel = activeItem ? getPublicWajedLabel(activeItem, pattern) : null;

  const readyCount = state.wajedItems.filter((i) => i.stage === 'pret').length;
  const activeCount = state.wajedItems.filter((i) => i.stage === 'depose' || i.stage === 'en_cours').length;

  const handleSubmitNew = () => {
    if (name.trim().length < 2) {
      setFormError('Indique au moins 2 lettres pour ton prénom.');
      return;
    }
    setFormError('');
    onCreateWajed({
      name: name.trim(),
      detail: detail.trim() || undefined,
      phone: phone.trim() || undefined,
      visitor: true,
    });
    setName('');
    setDetail('');
    setPhone('');
    setShowNewForm(false);
  };

  const renderReceiptContent = () => (
    <div className="space-y-4">
      {/* Quick selector strip for previewing states or creating a new deposit */}
      <div className="flex flex-wrap items-center gap-1.5">
        {state.wajedItems.slice(0, 3).map((item) => {
          const isSelected = !showNewForm && activeItem?.id === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setShowNewForm(false);
                setSelectedId(item.id);
              }}
              aria-pressed={isSelected}
              className={`tabular-nums min-h-[40px] sm:min-h-[32px] rounded-xl px-3 py-1.5 text-xs sm:text-[11px] font-bold transition-all ${
                isSelected
                  ? 'btn-indigo-gradient text-white'
                  : 'bg-[var(--surface-inset)] text-[var(--violet-deep)] hover:bg-[var(--lavender-soft)]'
              }`}
            >
              {item.code} · {meta.stageLabels[item.stage]}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowNewForm(true)}
          aria-pressed={showNewForm}
          className={`inline-flex min-h-[40px] sm:min-h-[32px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs sm:text-[11px] font-bold transition-all ${
            showNewForm
              ? 'btn-cta-gradient text-white'
              : 'border border-dashed border-[var(--violet)]/40 bg-white text-[var(--violet)] hover:bg-[var(--lavender-soft)]'
          }`}
        >
          <Plus className="h-3 w-3" aria-hidden="true" /> Nouveau
        </button>
      </div>

      {showNewForm || !activeItem ? (
        <section className="glass-card rounded-3xl p-5">
          <p className="text-xs font-bold text-[var(--violet)]">
            {meta.label} · {meta.tagline}
          </p>
          <h2 className="font-display mt-0.5 text-xl font-bold text-[var(--violet-deep)]">
            {meta.actionLabels.addTitle}
          </h2>
          <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
            Reçois immédiatement ton code retrait court ({meta.prefix}-…) et suis l’avancement sans application.
          </p>

          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">Prénom</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder={meta.actionLabels.addPlaceholderName}
                className="glass-input min-h-[46px] sm:min-h-[44px] w-full rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">
                {meta.confidential ? 'Référence dossier (optionnelle, interne)' : 'Objet / commande (optionnel)'}
              </span>
              <input
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={meta.actionLabels.addPlaceholderDetail}
                className="glass-input min-h-[46px] sm:min-h-[44px] w-full rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">
                Téléphone WhatsApp / SMS
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                placeholder="06 XX XX XX XX"
                className="glass-input tabular-nums min-h-[46px] sm:min-h-[44px] w-full rounded-xl px-3.5 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            {formError && (
              <p role="alert" className="text-xs font-bold text-[var(--red)]">
                {formError}
              </p>
            )}
            <button
              type="button"
              onClick={handleSubmitNew}
              className="btn-cta-gradient font-display flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-bold text-white"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Obtenir mon code {meta.prefix}-…
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Dark Hero Receipt Card with Giant Short Pickup Code */}
          <section className="glass-dark relative overflow-hidden rounded-[1.75rem] p-5 text-white shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-[var(--azur)]">
                {meta.label}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  activeItem.stage === 'pret'
                    ? 'bg-[#6ee7b7]/20 text-[#6ee7b7]'
                    : activeItem.stage === 'recupere'
                      ? 'bg-white/15 text-white/80'
                      : 'bg-[var(--coral-dark)]/85 text-white'
                }`}
              >
                {meta.stageLabels[activeItem.stage]}
              </span>
            </div>

            <div className="mt-4 text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">
                Code de retrait
              </p>
              <p className="font-display tabular-nums mt-1 text-5xl font-bold tracking-tight text-white">
                {activeItem.code}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-white/85">
                {publicLabel?.primary !== activeItem.code ? `${publicLabel?.primary} · ` : ''}
                {publicLabel?.secondary}
              </p>
              {activeItem.etaLabel && activeItem.stage !== 'pret' && activeItem.stage !== 'recupere' && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[var(--azur)]">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeItem.etaLabel}
                </p>
              )}
            </div>

            {/* 4-Step Visual Progress Rail */}
            <div className="mt-5 border-t border-dashed border-white/20 pt-4">
              <div className="grid grid-cols-4 gap-1.5">
                {WAJED_STAGES.map((st, idx) => {
                  const reached = idx <= stageIndex;
                  const isCurrent = idx === stageIndex;
                  return (
                    <div key={st} className="text-center">
                      <div
                        className={`mx-auto mb-1.5 h-1.5 w-full rounded-full transition-colors ${
                          isCurrent
                            ? activeItem.stage === 'pret'
                              ? 'bg-[#6ee7b7]'
                              : 'bg-[var(--coral)]'
                            : reached
                              ? 'bg-[var(--azur)]'
                              : 'bg-white/15'
                        }`}
                      />
                      <span
                        className={`block truncate text-[10px] font-bold ${
                          isCurrent ? 'text-white' : reached ? 'text-white/75' : 'text-white/40'
                        }`}
                      >
                        {meta.stageLabels[st]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Strict confidentiality shield for Résultat prêt */}
          {meta.confidential && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)]/75 p-3.5 text-xs font-semibold text-[var(--amber)]">
              <FileLock2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Confidentialité protégée : aucun détail médical ni document sensible n’est affiché sur
                ce lien ou transmis par message.
              </span>
            </div>
          )}

          {/* Interactive WhatsApp / SMS Notification Card */}
          <div className="rounded-2xl border border-[#16a34a]/25 bg-[#f0fdf4] p-4">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#15803d]">
              <span className="inline-flex items-center gap-1.5">
                {state.notifChannel === 'whatsapp' ? (
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {state.notifChannel === 'whatsapp' ? 'WhatsApp interactif' : 'SMS direct'}
              </span>
              <span className="uppercase">{state.messageLang}</span>
            </div>
            <p className="mt-2 rounded-xl bg-white px-3 py-2.5 text-xs font-semibold leading-relaxed text-[var(--violet-deep)] shadow-xs">
              {formatWajedMessage(activeItem, pattern, state.profile.name, state.messageLang)}
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <a
                href={mapsUrls.googleMaps}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#16a34a]/25 bg-white text-xs font-bold text-[var(--violet-deep)] transition-colors hover:bg-[#dcfce7]"
              >
                <MapPin className="h-3.5 w-3.5 text-[#15803d]" aria-hidden="true" /> Google Maps
              </a>
              <a
                href={mapsUrls.waze}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#16a34a]/25 bg-white text-xs font-bold text-[var(--violet-deep)] transition-colors hover:bg-[#dcfce7]"
              >
                <Navigation className="h-3.5 w-3.5 text-[#15803d]" aria-hidden="true" /> Waze
                <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Photo Proof & 1-click Quote Approval (hidden in confidential Résultat prêt) */}
          {meta.supportsProof && (activeItem.proof?.photoUrl || activeItem.proof?.quoteAmountDh) && (
            <section className="glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--violet-deep)]">
                  <Camera className="h-3.5 w-3.5 text-[var(--violet)]" aria-hidden="true" />
                  Reçu d’état & devis
                </span>
                {activeItem.proof.quoteAmountDh && (
                  <span className="tabular-nums font-display text-sm font-bold text-[var(--violet-deep)]">
                    {activeItem.proof.quoteAmountDh} DH
                  </span>
                )}
              </div>

              {activeItem.proof.photoUrl && (
                <img
                  src={activeItem.proof.photoUrl}
                  alt={`Preuve ${activeItem.code}`}
                  className="mt-2.5 h-36 w-full rounded-xl object-cover"
                />
              )}

              {activeItem.proof.note && (
                <p className="mt-2 text-xs font-semibold text-[var(--muted)]">
                  {activeItem.proof.note}
                </p>
              )}

              {activeItem.proof.quoteAmountDh && activeItem.proof.quoteStatus === 'en_attente' && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onRespondQuote(activeItem.id, true)}
                    className="btn-cta-gradient font-display min-h-[44px] sm:min-h-[40px] rounded-xl text-xs font-bold text-white"
                  >
                    Valider {activeItem.proof.quoteAmountDh} DH
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondQuote(activeItem.id, false)}
                    className="min-h-[44px] sm:min-h-[40px] rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] text-xs font-bold text-[var(--red)]"
                  >
                    Refuser
                  </button>
                </div>
              )}

              {activeItem.proof.quoteStatus === 'accepte' && (
                <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--success-soft)] px-2.5 py-1 text-xs font-bold text-[var(--success)]">
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Devis accepté en 1 clic
                </p>
              )}
              {activeItem.proof.quoteStatus === 'refuse' && (
                <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[var(--red-soft)] px-2.5 py-1 text-xs font-bold text-[var(--red)]">
                  Devis refusé — l’équipe vous recontacte
                </p>
              )}
            </section>
          )}

          {/* Post-pickup smart Google review gating */}
          {activeItem.stage === 'recupere' && (
            <section className="glass-card rounded-2xl p-4">
              {state.visitorReviewSubmitted ? (
                <p className="flex items-center gap-2 text-xs font-bold text-[var(--success)]">
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Merci pour ton avis ! Il aide directement {state.profile.name}.
                </p>
              ) : (
                <>
                  <p className="font-display text-sm font-bold text-[var(--violet-deep)]">
                    Ton expérience avec {state.profile.name} ?
                  </p>
                  <div className="mt-2 flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        aria-label={`${star} étoiles`}
                        onClick={() => setRating(star)}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-transform hover:scale-110"
                      >
                        <Star
                          className={`h-6 w-6 ${
                            star <= rating
                              ? 'fill-[#f59e0b] text-[#f59e0b]'
                              : 'text-[var(--line-strong)]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-[var(--muted)]">
                    {rating >= 4
                      ? 'Redirection directe vers Google Maps.'
                      : 'Retour privé transmis uniquement au gérant.'}
                  </p>
                  {rating < 4 && (
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={2}
                      placeholder="Dis-nous ce qui peut être amélioré…"
                      className="glass-input mt-2 w-full rounded-xl px-3 py-2.5 text-base sm:text-xs font-semibold placeholder:text-[var(--muted)]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onSubmitReview(activeItem.name, rating, comment.trim());
                      setComment('');
                    }}
                    className="btn-indigo-gradient font-display mt-2.5 min-h-[44px] sm:min-h-[40px] w-full rounded-xl text-xs font-bold text-white"
                  >
                    {rating >= 4 ? 'Publier sur Google Maps' : 'Envoyer en privé au gérant'}
                  </button>
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="animate-enter mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Mobile receipt preview column */}
        <div className="mx-auto w-full min-w-0 max-w-[440px] lg:col-span-5">
          <div className="glass-card rounded-[2rem] p-3.5 sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <ShopMonogram name={state.profile.name} size="md" />
              <div className="min-w-0">
                <p className="font-display truncate text-base font-bold text-[var(--violet-deep)]">
                  {state.profile.name}
                </p>
                <p className="text-xs font-semibold text-[var(--muted)]">
                  {meta.label} · Propulsé par{' '}
                  <span className="font-bold text-[var(--coral-dark)]">Noubtech.ma</span>
                </p>
              </div>
            </div>
            {renderReceiptContent()}
          </div>
        </div>

        {/* Desktop companion guide */}
        <div className="hidden space-y-4 lg:col-span-7 lg:block">
          <section className="glass-card rounded-3xl p-7">
            <p className="text-xs font-bold text-[var(--coral-dark)]">
              Pattern actif · {meta.label}
            </p>
            <h1 className="font-display mt-1 text-3xl font-bold text-[var(--violet-deep)]">
              {meta.tagline}
            </h1>
            <p className="mt-2 max-w-xl text-sm font-semibold leading-relaxed text-[var(--muted)]">
              {meta.confidential
                ? 'Le client reçoit un code court confidentiel et est prévenu dès que son résultat est disponible à l’accueil — sans aucun détail sensible.'
                : 'Aucune application ni compte client : un code de retrait court, une preuve photo, un devis validable en 1 clic et une alerte dès que c’est prêt.'}
            </p>
          </section>

          <div className="grid grid-cols-2 gap-4">
            <div className="glass-card rounded-3xl p-5">
              <p className="text-xs font-bold text-[var(--muted)]">Prêts à retirer maintenant</p>
              <p className="font-display tabular-nums mt-1 text-3xl font-bold text-[var(--success)]">
                {readyCount}
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                {activeCount} en cours de préparation
              </p>
            </div>
            <div className="glass-dark rounded-3xl p-5 text-white">
              <p className="text-xs font-bold text-[var(--azur)]">Réputation & avis</p>
              <p className="font-display tabular-nums mt-1 flex items-center gap-1.5 text-3xl font-bold">
                <Star className="h-6 w-6 fill-[#fbbf24] text-[#fbbf24]" aria-hidden="true" />
                {reviewStats.average}
              </p>
              <p className="mt-1 text-xs font-semibold text-white/75">
                {reviewStats.googleCount} Google · {reviewStats.privateCount} privé(s)
              </p>
            </div>
          </div>

          <div className="glass-card flex items-center justify-between gap-4 rounded-3xl p-6">
            <div>
              <p className="font-display text-base font-bold text-[var(--violet-deep)]">
                Tester la synchro 4 colonnes en direct
              </p>
              <p className="mt-0.5 text-xs font-semibold text-[var(--muted)]">
                Passe un ticket à « {meta.stageLabels.pret} » sur le tableau de bord pour voir le message et l’Écran TV basculer instantanément.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToFile}
              className="btn-indigo-gradient font-display inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-white whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Ouvrir le tableau
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
