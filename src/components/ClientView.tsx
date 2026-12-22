import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Camera,
  Car,
  Check,
  Clock,
  Coffee,
  CreditCard,
  ExternalLink,
  Glasses,
  GraduationCap,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Pause,
  Plane,
  Shirt,
  Smartphone,
  Sparkles,
  Star,
  Stethoscope,
  Trophy,
  UserX,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import type { DemoState, PaymentMethod } from '../types';
import {
  CLIENT_CHAIR_ID,
  PAYMENT_METHODS,
  buildMapsUrls,
  buildSlots,
  computeDepartureAdvice,
  computeReviewStats,
  depositAmountForMetier,
  formatSmsMessage,
  formatWhatsAppMessage,
  getPreset,
  ordinal,
  validateTicketForm,
  waitRange,
} from '../utils/queueLogic';
import { ShopMonogram } from './BrandMark';

const METIER_ICON: Record<string, typeof Smartphone> = {
  'Réparation téléphone': Smartphone,
  'Lavage auto & detailing': Car,
  'Restaurant & brunch': UtensilsCrossed,
  'Opticien en chaîne': Glasses,
  'Clinique vétérinaire': Stethoscope,
  'Auto-école': GraduationCap,
  'Padel & foot à 5': Trophy,
  'Location auto aéroport': Plane,
  'Pressing premium': Shirt,
  'Banques & agences': Building2,
};

interface ClientViewProps {
  state: DemoState;
  onTakeTicket: (payload: {
    mode: 'daba' | 'menbe3d';
    slot: string;
    name: string;
    phone: string;
    detail?: string;
    depositAmountDh?: number;
    depositMethod?: PaymentMethod;
  }) => void;
  onCancelTicket: () => void;
  onJeSuisLa: () => void;
  onJeRetarde: () => void;
  onRespondQuote: (personId: string, accepted: boolean) => void;
  onClaimFlashOffer: (offerId: string, claimerName: string, claimerId: string | null) => void;
  onSubmitReview: (author: string, rating: number, comment: string) => void;
  onClearFlags: () => void;
  onGoToFile: () => void;
}

export function ClientView({
  state,
  onTakeTicket,
  onCancelTicket,
  onJeSuisLa,
  onJeRetarde,
  onRespondQuote,
  onClaimFlashOffer,
  onSubmitReview,
  onClearFlags,
  onGoToFile,
}: ClientViewProps) {
  const preset = getPreset(state.profile.metier);
  const SectorIcon = METIER_ICON[preset.name] ?? Sparkles;
  const mapsUrls = buildMapsUrls(state.profile.name, state.profile.quartier);
  const depositAmount = depositAmountForMetier(state.profile.metier);
  const reviewStats = computeReviewStats(state.reviews);
  const slots = buildSlots(
    state.profile.heureDebut,
    state.profile.heureFin,
    state.profile.tranche,
  );
  const [choice, setChoice] = useState<'daba' | 'menbe3d'>('daba');
  const [slot, setSlot] = useState(slots[0] ?? "Aujourd'hui 18h à 19h");
  const [firstName, setFirstName] = useState('Karim');
  const [detail, setDetail] = useState('');
  const [phone, setPhone] = useState('');
  const [useDeposit, setUseDeposit] = useState(false);
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('cash_plus');
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [formError, setFormError] = useState('');
  const [distance, setDistance] = useState<number | null>(null);

  const activeSlot = slots.includes(slot) ? slot : slots[0];
  const clientChair = state.chairs.find((c) => c.id === CLIENT_CHAIR_ID) ?? state.chairs[0];
  const clientWaiting = clientChair.queue.filter((p) => p.status !== 'en_cours');
  const visitorPerson = state.visitorId
    ? clientChair.queue.find((p) => p.id === state.visitorId) ?? null
    : null;
  const visitorWaitingIndex = visitorPerson
    ? clientWaiting.findIndex((p) => p.id === visitorPerson.id)
    : -1;
  const devantVisitor = visitorWaitingIndex >= 0 ? visitorWaitingIndex : 0;
  const devantAll = clientWaiting.length;
  const [waitLow, waitHigh] = waitRange(
    visitorPerson && visitorWaitingIndex >= 0 ? devantVisitor : devantAll,
    state.profile.duree,
  );
  const beforeVisitor = visitorWaitingIndex >= 0 ? clientWaiting.slice(0, visitorWaitingIndex) : [];
  const presentDevant = beforeVisitor.filter((p) => p.status === 'present').length;
  const pasArrives = Math.max(0, devantVisitor - presentDevant);
  const visitorReservation = state.visitorId
    ? state.reservations.find((r) => r.id === state.visitorId) ?? null
    : null;
  const hasTicket = Boolean(visitorPerson || visitorReservation);
  const advice = distance !== null ? computeDepartureAdvice(waitLow, distance) : null;

  const submitTicket = () => {
    const err = validateTicketForm(firstName);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError('');
    setDistance(null);
    onTakeTicket({
      mode: choice,
      slot: activeSlot,
      name: firstName.trim(),
      phone: phone.trim(),
      detail: detail.trim() || undefined,
      depositAmountDh:
        choice === 'menbe3d' && useDeposit && depositAmount > 0 ? depositAmount : undefined,
      depositMethod:
        choice === 'menbe3d' && useDeposit && depositAmount > 0 ? depositMethod : undefined,
    });
  };

  const clientPhoneContent = (
    <div className="flex flex-col gap-4">
      {/* Shop identity header */}
      <div className="flex items-center gap-3">
        <ShopMonogram name={state.profile.name} size="md" />
        <div className="min-w-0">
          <h1 className="font-display truncate text-xl font-bold leading-tight text-[var(--violet)]">
            {state.profile.name}
          </h1>
          <p className="text-xs font-semibold text-[var(--muted)]">
            {preset.shortName} · Propulsé par{' '}
            <span className="font-bold text-[var(--violet)]">
              Noubtech<span className="text-[var(--coral-dark)]">.ma</span>
            </span>
          </p>
        </div>
      </div>

      {state.paused && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl bg-[var(--amber-soft)] px-4 py-3 text-sm font-semibold text-[var(--amber)]"
        >
          <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
          File en pause — le pro reprend bientôt. Ta place est gardée.
        </div>
      )}

      {/* Flash cancellation offer banner for instant re-fill */}
      {state.flashOffer && (
        <div
          role="status"
          className="animate-enter rounded-2xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] p-3.5 text-[var(--violet-deep)]"
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--amber)]">
            <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Créneau libéré · offre flash
          </p>
          <p className="mt-1 text-xs font-semibold">
            {formatWhatsAppMessage(
              preset,
              state.profile.name,
              state.flashOffer.detail ?? state.flashOffer.slot,
              state.messageLang,
              'offer',
            )}
          </p>
          <button
            type="button"
            onClick={() =>
              onClaimFlashOffer(
                state.flashOffer!.id,
                (visitorPerson?.name ?? state.flashOffer!.targetName ?? firstName.trim()) || 'Client',
                visitorPerson?.id ?? state.flashOffer!.targetPersonId,
              )
            }
            className="btn-cta-gradient font-display mt-2.5 flex min-h-[44px] sm:min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            Récupérer cette place en 1 clic
          </button>
        </div>
      )}

      {/* State 1: Public landing before taking ticket */}
      {!hasTicket && !state.visitorDone && !state.visitorAbsent && (
        <>
          <section
            aria-label="État de la file"
            className="ticket-surface glass-dark rounded-3xl px-4 py-5 sm:px-6 text-white"
          >
            <span className="ticket-notch-left" aria-hidden="true" />
            <span className="ticket-notch-right" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span
                className={`inline-flex items-center gap-1.5 font-bold ${
                  state.paused ? 'text-[var(--amber)]' : 'text-[#6ee7b7]'
                }`}
              >
                {state.paused ? 'File en pause' : 'File ouverte'}
              </span>
              <span className="text-white/70">
                {clientChair.label} · {clientChair.barber}
              </span>
            </div>

            <p className="font-display tabular-nums mt-4 text-[24px] font-bold leading-tight sm:text-[26px]">
              {devantAll} {devantAll > 1 ? 'tickets' : 'ticket'} devant toi
            </p>
            <p className="mt-1 text-xs font-semibold text-white/75">
              {preset.clientSub}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="min-w-0 rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-white/65">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--coral)]" aria-hidden="true" />
                  Attente estimée
                </p>
                <p className="tabular-nums mt-1 text-base font-bold">
                  {waitLow} à {waitHigh} min
                </p>
              </div>
              <div className="min-w-0 rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-white/65">
                  <SectorIcon className="h-3.5 w-3.5 shrink-0 text-[var(--coral)]" aria-hidden="true" />
                  Dernier passage
                </p>
                <p className="tabular-nums mt-1 text-base font-bold">
                  {state.lastPassage === 0 ? 'à l’instant' : `il y a ${state.lastPassage} min`}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-1 border-t border-dashed border-white/20 pt-3 text-xs text-white/75">
              {state.chairs.map((c) => {
                const cur = c.queue.find((p) => p.status === 'en_cours');
                const att = c.queue.filter((p) => p.status !== 'en_cours').length;
                return (
                  <p key={c.id} className="flex items-center justify-between gap-2">
                    <span>
                      {c.label} · {c.barber}
                    </span>
                    <span className="tabular-nums font-bold text-white">
                      {cur ? `${cur.name} en cours` : 'Libre'} · {att} en att.
                    </span>
                  </p>
                );
              })}
            </div>
          </section>

          {/* Segmented mode selector */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[var(--lavender)] p-1.5" role="group" aria-label="Choix du tour">
            <button
              type="button"
              aria-pressed={choice === 'daba'}
              onClick={() => setChoice('daba')}
              className={`font-display rounded-xl px-3 py-2.5 text-center transition-all ${
                choice === 'daba'
                  ? 'btn-indigo-gradient text-white'
                  : 'text-[var(--violet-deep)] hover:bg-white/70'
              }`}
            >
              <span className="block text-sm font-bold leading-tight">{preset.modeNowLabel}</span>
              <span className={`mt-0.5 block font-sans text-[11px] font-semibold ${choice === 'daba' ? 'text-white/85' : 'text-[var(--muted)]'}`}>
                {preset.modeNowSub}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={choice === 'menbe3d'}
              onClick={() => setChoice('menbe3d')}
              className={`font-display rounded-xl px-3 py-2.5 text-center transition-all ${
                choice === 'menbe3d'
                  ? 'btn-indigo-gradient text-white'
                  : 'text-[var(--violet-deep)] hover:bg-white/70'
              }`}
            >
              <span className="block text-sm font-bold leading-tight">{preset.modeLaterLabel}</span>
              <span className={`mt-0.5 block font-sans text-[11px] font-semibold ${choice === 'menbe3d' ? 'text-white/80' : 'text-[var(--muted)]'}`}>
                {preset.modeLaterSub}
              </span>
            </button>
          </div>

          {choice === 'menbe3d' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Tranches horaires">
                {slots.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={activeSlot === s}
                    onClick={() => setSlot(s)}
                    className={`tabular-nums min-h-[44px] sm:min-h-[42px] rounded-xl px-3.5 text-xs font-bold transition-colors ${
                      activeSlot === s
                        ? 'bg-[var(--violet)] text-white'
                        : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              {depositAmount > 0 && (
                <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-inset)]/75 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--violet-deep)]">
                        <CreditCard className="h-3.5 w-3.5 text-[var(--coral-dark)]" aria-hidden="true" />
                        Acompte garanti ({depositAmount} DH)
                      </p>
                      <p className="text-[11px] font-semibold text-[var(--muted)]">
                        Option anti no-show · déductible sur place
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={useDeposit}
                      aria-label="Activer l'acompte anti no-show"
                      onClick={() => setUseDeposit((v) => !v)}
                      className="inline-flex min-h-[44px] min-w-[48px] shrink-0 items-center justify-end"
                    >
                      <span
                        className={`relative block h-6 w-11 rounded-full transition-colors ${
                          useDeposit ? 'bg-[var(--success)]' : 'bg-[var(--line-strong)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            useDeposit ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  </div>
                  {useDeposit && (
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                      {PAYMENT_METHODS.map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          aria-pressed={depositMethod === pm.id}
                          onClick={() => setDepositMethod(pm.id)}
                          className={`min-h-[44px] sm:min-h-[36px] rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                            depositMethod === pm.id
                              ? 'bg-[var(--violet)] text-white'
                              : 'bg-white text-[var(--muted)] ring-1 ring-[var(--line)]'
                          }`}
                        >
                          {pm.shortLabel}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">Prénom</span>
              <input
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Ton prénom"
                autoComplete="given-name"
                className="glass-input min-h-[50px] w-full rounded-2xl px-4 text-base font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">
                {preset.detailLabel} <span className="font-semibold text-[var(--muted)]">(optionnel)</span>
              </span>
              <input
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={preset.detailPlaceholder}
                className="glass-input min-h-[48px] w-full rounded-2xl px-4 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--violet-deep)]">
                Téléphone <span className="font-semibold text-[var(--muted)]">(optionnel)</span>
              </span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="06 XX XX XX XX"
                inputMode="tel"
                autoComplete="tel"
                className="glass-input tabular-nums min-h-[50px] w-full rounded-2xl px-4 text-base font-semibold placeholder:text-[var(--muted)]"
              />
              <span className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)]">
                <Bell className="h-3.5 w-3.5 shrink-0 text-[var(--coral-dark)]" aria-hidden="true" />
                {preset.smsTriggerLabel}. Sans inscription.
              </span>
            </label>

            {formError && (
              <p role="alert" className="rounded-xl bg-[var(--red-soft)] px-4 py-2.5 text-xs font-bold text-[var(--red)]">
                {formError}
              </p>
            )}

            <button
              type="button"
              onClick={submitTicket}
              className="btn-cta-gradient font-display flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold text-white transition-all active:scale-[0.99]"
            >
              Prendre mon tour <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="text-center text-xs font-semibold text-[var(--muted)]">
              {preset.cancelHint ?? 'Sans application, sans compte. Suivi direct sur mobile.'}
            </p>
          </div>
        </>
      )}

      {/* State 2: Active waiting ticket */}
      {visitorPerson && visitorPerson.status !== 'en_cours' && (
        <section aria-label="Ton ticket" className="flex flex-col gap-3.5">
          <div className="ticket-surface glass-dark rounded-3xl p-6 text-center text-white">
            <span className="ticket-notch-left" aria-hidden="true" />
            <span className="ticket-notch-right" aria-hidden="true" />
            <p className="text-xs font-semibold text-white/80">
              {state.visitorName} · {clientChair.label}
              {state.visitorDetail ? ` · ${state.visitorDetail}` : ''}
            </p>
            <p className="font-display tabular-nums mt-2 text-5xl font-bold leading-none">
              Tu es {ordinal(devantVisitor + 1)}
            </p>
            <p className="tabular-nums mt-2.5 text-sm font-semibold text-white/90">
              {presentDevant} présent{presentDevant > 1 ? 's' : ''} devant toi · {pasArrives} pas encore arrivé{pasArrives > 1 ? 's' : ''}
            </p>
            <div className="my-4 border-t-2 border-dashed border-white/25" aria-hidden="true" />
            <p className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[var(--coral-dark)] px-4 py-1.5 text-sm font-bold text-white">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Attente estimée : {waitLow} à {waitHigh} min
            </p>
          </div>

          {/* Interactive WhatsApp / SMS notification preview */}
          <div
            role="status"
            className="rounded-2xl border border-[#16a34a]/20 bg-[#f0fdf4] p-3.5 text-[var(--ink)]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[#15803d]">
                {state.notifChannel === 'whatsapp' ? (
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {state.notifChannel === 'whatsapp' ? 'WhatsApp interactif' : 'Message SMS'}
              </p>
              <span className="text-[10px] font-bold uppercase tracking-wide text-[#15803d]/80">
                {state.messageLang}
              </span>
            </div>
            <p className="mt-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold leading-relaxed text-[var(--violet-deep)] shadow-sm">
              {state.notifChannel === 'whatsapp'
                ? formatWhatsAppMessage(
                    preset,
                    state.profile.name,
                    state.visitorDetail,
                    state.messageLang,
                    state.smsVisible ? 'ready' : 'ticket',
                  )
                : formatSmsMessage(preset, state.profile.name, state.visitorDetail)}
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={onJeSuisLa}
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-lg bg-[#16a34a] px-2 text-[11px] font-bold text-white"
              >
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> Confirmer
              </button>
              <button
                type="button"
                onClick={() => {
                  setDistance(null);
                  onCancelTicket();
                }}
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center rounded-lg bg-white px-2 text-[11px] font-bold text-[var(--red)] ring-1 ring-[var(--red)]/20"
              >
                J’annule
              </button>
              <a
                href={mapsUrls.googleMaps}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center justify-center gap-1 rounded-lg bg-white px-2 text-[11px] font-bold text-[var(--violet-deep)] ring-1 ring-[var(--line)]"
              >
                <Navigation className="h-3 w-3 shrink-0 text-[var(--blue)]" aria-hidden="true" /> Maps
              </a>
            </div>
            <a
              href={mapsUrls.waze}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-[36px] items-center gap-1 text-[11px] font-bold text-[#15803d] hover:underline"
            >
              Ouvrir dans Waze <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          </div>

          {/* Photo proof & 1-click quote approval */}
          {visitorPerson.proof && (
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-white">
              {visitorPerson.proof.photoUrl && (
                <img
                  src={visitorPerson.proof.photoUrl}
                  alt="État constaté à l’entrée"
                  className="h-36 w-full object-cover"
                />
              )}
              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1 text-[var(--violet-deep)]">
                    <Camera className="h-3.5 w-3.5 text-[var(--blue)]" aria-hidden="true" />
                    Preuve d’entrée
                  </span>
                  <span className="text-[var(--blue)]">
                    {visitorPerson.proof.stage === 'pret'
                      ? 'Prêt'
                      : visitorPerson.proof.stage === 'diagnostic'
                        ? 'En diagnostic'
                        : 'Déposé'}
                  </span>
                </div>
                {visitorPerson.proof.note && (
                  <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                    {visitorPerson.proof.note}
                  </p>
                )}
                {visitorPerson.proof.quoteAmountDh && (
                  <div className="mt-3 rounded-xl bg-[var(--surface-inset)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--muted)]">Devis proposé</span>
                      <span className="font-display tabular-nums text-base font-bold text-[var(--violet-deep)]">
                        {visitorPerson.proof.quoteAmountDh} DH
                      </span>
                    </div>
                    {visitorPerson.proof.quoteStatus === 'en_attente' ? (
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => onRespondQuote(visitorPerson.id, true)}
                          className="btn-cta-gradient font-display min-h-[44px] sm:min-h-[38px] rounded-xl text-xs font-bold text-white"
                        >
                          Valider {visitorPerson.proof.quoteAmountDh} DH
                        </button>
                        <button
                          type="button"
                          onClick={() => onRespondQuote(visitorPerson.id, false)}
                          className="font-display min-h-[44px] sm:min-h-[38px] rounded-xl bg-white text-xs font-bold text-[var(--red)] ring-1 ring-[var(--red)]/25"
                        >
                          Refuser
                        </button>
                      </div>
                    ) : (
                      <p
                        className={`mt-2 text-xs font-bold ${
                          visitorPerson.proof.quoteStatus === 'accepte'
                            ? 'text-[var(--success)]'
                            : 'text-[var(--red)]'
                        }`}
                      >
                        {visitorPerson.proof.quoteStatus === 'accepte'
                          ? 'Devis validé en 1 clic — travail autorisé.'
                          : 'Devis refusé — l’équipe va vous appeler.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {visitorPerson.status === 'present' && (
            <p className="flex items-center gap-2 rounded-2xl bg-[var(--success-soft)] px-4 py-3 text-xs font-bold text-[var(--success)]">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              Tu es marqué présent sur place.
            </p>
          )}
          {state.visitorRetarde && (
            <p className="rounded-2xl bg-[var(--amber-soft)] px-4 py-3 text-xs font-bold text-[var(--amber)]">
              D’accord, l’équipe sait que tu retardes. Ta place est gardée.
            </p>
          )}
          {preset.cancelHint && (
            <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface-inset)]/80 px-4 py-2.5 text-xs font-semibold text-[var(--muted)]">
              {preset.cancelHint}
            </p>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onJeSuisLa}
              className="font-display min-h-[48px] rounded-xl bg-[var(--violet)] px-2 text-xs font-bold text-white transition-colors hover:bg-[var(--violet-soft)]"
            >
              Je suis là
            </button>
            <button
              type="button"
              onClick={onJeRetarde}
              className="font-display min-h-[48px] rounded-xl bg-[var(--page)] px-2 text-xs font-bold text-[var(--amber)] ring-1 ring-[var(--line)] transition-colors hover:bg-[var(--amber-soft)]"
            >
              Je retarde
            </button>
            <button
              type="button"
              onClick={() => {
                setDistance(null);
                onCancelTicket();
              }}
              className="font-display min-h-[48px] rounded-xl bg-[var(--red-soft)] px-2 text-xs font-bold text-[var(--red)] transition-colors hover:bg-[var(--red)] hover:text-white"
            >
              J’annule
            </button>
          </div>

          <div className="rounded-2xl bg-[var(--page)] p-4 ring-1 ring-[var(--line)]">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--violet)]">
              <MapPin className="h-4 w-4 text-[var(--coral-dark)]" aria-hidden="true" />
              Tu es à combien ?
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Distance approximative">
              {[10, 20, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={distance === d}
                  onClick={() => setDistance(d)}
                  className={`tabular-nums min-h-[44px] sm:min-h-[40px] rounded-xl px-3.5 text-xs font-bold transition-colors ${
                    distance === d
                      ? 'bg-[var(--violet)] text-white'
                      : 'bg-white text-[var(--violet)] ring-1 ring-[var(--line)] hover:bg-[var(--lavender-soft)]'
                  }`}
                >
                  {d} min
                </button>
              ))}
            </div>
            {advice && (
              <p
                role="status"
                className={`mt-3 text-sm font-bold ${
                  advice.urgent ? 'text-[var(--coral-dark)]' : 'text-[var(--success)]'
                }`}
              >
                {advice.message}
              </p>
            )}
          </div>
        </section>
      )}

      {/* State 3: Client's turn now */}
      {visitorPerson && visitorPerson.status === 'en_cours' && (
        <section
          aria-label="Ton tour"
          className="ticket-surface btn-coral-ticket rounded-3xl p-7 text-center text-white"
        >
          <span className="ticket-notch-left" aria-hidden="true" />
          <span className="ticket-notch-right" aria-hidden="true" />
          <SectorIcon className="mx-auto h-10 w-10" aria-hidden="true" />
          <p className="font-display mt-3 text-3xl font-bold leading-tight">
            C’est ton tour, {state.visitorName} !
          </p>
          <p className="mt-2 text-sm font-semibold text-white/90">
            {clientChair.label} · {clientChair.barber}
            {state.visitorDetail ? ` · ${state.visitorDetail}` : ''}.
          </p>
        </section>
      )}

      {/* State 4: Reservation ticket */}
      {visitorReservation && (
        <section aria-label="Ta réservation" className="flex flex-col gap-3.5">
          <div className="ticket-surface btn-indigo-ticket rounded-3xl p-6 text-center text-white">
            <span className="ticket-notch-left" aria-hidden="true" />
            <span className="ticket-notch-right" aria-hidden="true" />
            <p className="text-xs font-semibold text-white/80">
              {state.visitorName} · {preset.reservationLabel}
            </p>
            <p className="font-display tabular-nums mt-2 text-2xl font-bold leading-tight">
              {visitorReservation.slot}
            </p>
            {visitorReservation.detail && (
              <p className="mt-1 text-xs font-semibold text-white/85">{visitorReservation.detail}</p>
            )}
            <div className="my-4 border-t-2 border-dashed border-white/25" aria-hidden="true" />
            <p className="text-xs font-semibold text-white/85">
              {preset.cancelHint ?? 'Présente-toi dans cette tranche, l’équipe te voit dans ses réservations.'}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onJeSuisLa}
              className="font-display min-h-[48px] rounded-xl bg-[var(--violet)] px-2 text-xs font-bold text-white"
            >
              Je suis là
            </button>
            <button
              type="button"
              onClick={onJeRetarde}
              className="font-display min-h-[48px] rounded-xl bg-[var(--page)] px-2 text-xs font-bold text-[var(--amber)] ring-1 ring-[var(--line)]"
            >
              Je retarde
            </button>
            <button
              type="button"
              onClick={onCancelTicket}
              className="font-display min-h-[48px] rounded-xl bg-[var(--red-soft)] px-2 text-xs font-bold text-[var(--red)]"
            >
              J’annule
            </button>
          </div>
        </section>
      )}

      {/* State 5: Finished + Smart Google Review gating */}
      {state.visitorDone && !hasTicket && (
        <section className="space-y-3.5">
          <div className="rounded-3xl bg-[var(--violet-deep)] p-6 text-center text-white">
            <Check className="mx-auto h-10 w-10 text-[var(--coral)]" aria-hidden="true" />
            <p className="font-display mt-2 text-2xl font-bold">Safi, c’est terminé !</p>
            <p className="mt-1 text-sm font-semibold text-white/75">
              Merci {state.visitorName}, à la prochaine visite.
            </p>
          </div>

          {!state.visitorReviewSubmitted ? (
            <div className="rounded-2xl border border-[var(--line)] bg-white p-4">
              <p className="text-xs font-bold text-[var(--violet-deep)]">
                Comment s’est passé votre passage ?
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-[var(--muted)]">
                {formatWhatsAppMessage(
                  preset,
                  state.profile.name,
                  state.visitorDetail,
                  state.messageLang,
                  'review',
                )}
              </p>

              <div className="mt-3 flex justify-center gap-1" role="group" aria-label="Note de 1 à 5 étoiles">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`${n} étoile${n > 1 ? 's' : ''}`}
                    aria-pressed={rating === n}
                    onClick={() => setRating(n)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg transition-transform hover:scale-110"
                  >
                    <Star
                      className={`h-7 w-7 ${
                        n <= rating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--line-strong)]'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>

              {rating <= 3 ? (
                <div className="mt-3">
                  <p className="mb-1.5 text-[11px] font-bold text-[var(--amber)]">
                    Un souci ? Ton retour reste privé et part directement au patron.
                  </p>
                  <textarea
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    rows={2}
                    placeholder="Dis-nous ce qui peut être amélioré…"
                    className="glass-input w-full rounded-xl p-3 text-base sm:text-xs font-semibold placeholder:text-[var(--muted)]"
                  />
                </div>
              ) : (
                <p className="mt-2.5 text-center text-[11px] font-bold text-[var(--success)]">
                  Super ! Ton avis sera orienté vers Google Maps en 1 clic.
                </p>
              )}

              <button
                type="button"
                onClick={() => onSubmitReview(state.visitorName || 'Client', rating, reviewComment)}
                className={`font-display mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold text-white ${
                  rating >= 4 ? 'bg-[var(--success)]' : 'bg-[var(--violet)]'
                }`}
              >
                {rating >= 4 ? 'Publier sur Google Maps' : 'Envoyer en privé au patron'}
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-[var(--success-soft)] p-4 text-center text-xs font-bold text-[var(--success)]">
              <p>Merci pour ton retour !</p>
              {rating >= 4 && (
                <a
                  href={mapsUrls.googleMaps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 underline"
                >
                  Ouvrir la fiche Google Maps <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setReviewComment('');
              setRating(5);
              onClearFlags();
            }}
            className="btn-cta-gradient font-display min-h-[48px] w-full rounded-xl px-4 text-sm font-semibold text-white"
          >
            Prendre un autre tour
          </button>
        </section>
      )}

      {/* State 6: Marked absent */}
      {state.visitorAbsent && !hasTicket && (
        <section className="rounded-3xl bg-[var(--page)] p-6 text-center ring-1 ring-[var(--line)]">
          <UserX className="mx-auto h-10 w-10 text-[var(--red)]" aria-hidden="true" />
          <p className="font-display mt-2 text-2xl font-bold text-[var(--violet)]">
            Tu as été marqué absent
          </p>
          <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
            Pas de souci, reprends un tour dès que tu arrives.
          </p>
          <button
            type="button"
            onClick={onClearFlags}
            className="font-display mt-5 min-h-[48px] w-full rounded-xl bg-[var(--coral-dark)] px-4 text-sm font-semibold text-white"
          >
            Reprendre un ticket
          </button>
        </section>
      )}

      {/* Discreet local ad card */}
      <aside
        aria-label="Publicité"
        className="mt-2 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-inset)]/70 p-3.5"
      >
        <p className="text-[11px] font-semibold text-[var(--muted)]">
          Pub · Offre du quartier
        </p>
        <div className="mt-2 flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--coral-soft)] text-[var(--coral-dark)]">
            <Coffee className="h-4 w-4" aria-hidden="true" />
          </span>
          <p className="text-xs font-semibold leading-snug text-[var(--ink)]">
            <span className="font-bold text-[var(--violet)]">{preset.adTitle}</span> {preset.adBody} <span className="text-[var(--muted)]">(exemple)</span>
          </p>
        </div>
      </aside>
    </div>
  );

  return (
    <div className="animate-enter mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Authentic frosted mobile-first view */}
        <div className="min-w-0 lg:col-span-5 lg:mx-auto lg:w-full lg:max-w-[440px]">
          <div className="glass-card-strong rounded-3xl p-4 sm:p-6">
            {clientPhoneContent}
          </div>
        </div>

        {/* Desktop Bento companion grid */}
        <aside className="hidden gap-4 lg:col-span-7 lg:grid lg:grid-cols-2">
          <div className="glass-card col-span-2 rounded-3xl p-6">
            <p className="text-xs font-bold text-[var(--coral-dark)]">
              Expérience mobile · {preset.shortName}
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold text-[var(--violet-deep)]">
              {preset.headlineFr}
            </h2>
            <p className="mt-2 max-w-xl text-sm font-semibold leading-relaxed text-[var(--muted)]">
              {preset.clientSub}. Aucune application à télécharger, aucun mot de passe : le client scanne l’affiche QR, suit son rang et reçoit le SMS au bon moment.
            </p>
          </div>

          <div className="glass-card rounded-3xl p-5">
            <p className="text-xs font-bold text-[var(--muted)]">Réputation Google & anti no-show</p>
            <p className="font-display mt-1 flex items-center gap-1.5 text-2xl font-bold text-[var(--violet-deep)] tabular-nums">
              <Star className="h-5 w-5 fill-amber-400 text-amber-400" aria-hidden="true" />
              {reviewStats.average}
              <span className="text-sm font-semibold text-[var(--muted)]">
                · {state.recoveredSlotsCount} sauvées
              </span>
            </p>
            <p className="mt-2 text-xs font-semibold text-[var(--muted)]">
              {reviewStats.googleCount} avis Google orientés · {reviewStats.privateCount} retour{reviewStats.privateCount > 1 ? 's' : ''} privé{reviewStats.privateCount > 1 ? 's' : ''}.
            </p>
          </div>

          <div className="glass-dark rounded-3xl p-5 text-white">
            <p className="text-xs font-bold text-white/75">Canal actif ({state.messageLang})</p>
            <p className="font-display mt-1 text-2xl font-bold leading-tight">
              {visitorPerson
                ? `${state.visitorName} · ${visitorPerson.status === 'en_cours' ? 'En cours' : ordinal(devantVisitor + 1)}`
                : visitorReservation
                  ? `${state.visitorName} · Réservé`
                  : state.notifChannel === 'whatsapp'
                    ? 'WhatsApp prêt'
                    : 'SMS prêt'}
            </p>
            <p className="mt-2 text-xs font-semibold text-white/70">
              {state.smsSent
                ? 'Alerte envoyée (solde décrémenté)'
                : 'Boutons Confirmer / Annuler / Itinéraire Maps'}
            </p>
          </div>

          <div className="glass-card col-span-2 flex flex-col items-start justify-between gap-4 rounded-3xl p-6 sm:flex-row sm:items-center">
            <div>
              <p className="font-display text-base font-bold text-[var(--violet-deep)]">
                Tester la synchronisation en direct
              </p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                Prends un ticket à gauche, puis bascule sur File et clique sur Suivant pour voir la position reculer et le SMS partir.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToFile}
              className="btn-indigo-gradient font-display inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white transition-all whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Ouvrir File
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
