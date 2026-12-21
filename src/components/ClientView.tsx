import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Clock,
  Coffee,
  MapPin,
  MessageSquare,
  Pause,
  Scissors,
  UserX,
} from 'lucide-react';
import type { DemoState } from '../types';
import {
  CLIENT_CHAIR_ID,
  buildSlots,
  computeDepartureAdvice,
  ordinal,
  validateTicketForm,
  waitRange,
} from '../utils/queueLogic';
import { ShopMonogram } from './BrandMark';

interface ClientViewProps {
  state: DemoState;
  onTakeTicket: (payload: {
    mode: 'daba' | 'menbe3d';
    slot: string;
    name: string;
    phone: string;
  }) => void;
  onCancelTicket: () => void;
  onJeSuisLa: () => void;
  onJeRetarde: () => void;
  onClearFlags: () => void;
  onGoToFile: () => void;
}

export function ClientView({
  state,
  onTakeTicket,
  onCancelTicket,
  onJeSuisLa,
  onJeRetarde,
  onClearFlags,
  onGoToFile,
}: ClientViewProps) {
  const slots = buildSlots(
    state.profile.heureDebut,
    state.profile.heureFin,
    state.profile.tranche,
  );
  const [choice, setChoice] = useState<'daba' | 'menbe3d'>('daba');
  const [slot, setSlot] = useState(slots[0] ?? "Aujourd'hui 18h à 19h");
  const [firstName, setFirstName] = useState('Karim');
  const [phone, setPhone] = useState('');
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
            {state.profile.metier} · Propulsé par{' '}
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

      {/* State 1: Public landing before taking ticket */}
      {!hasTicket && !state.visitorDone && !state.visitorAbsent && (
        <>
          <section
            aria-label="État de la file"
            className="ticket-surface glass-dark rounded-3xl px-6 py-5 text-white"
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

            <p className="font-display tabular-nums mt-4 text-[26px] font-bold leading-tight sm:text-[28px]">
              {devantAll} {devantAll > 1 ? 'personnes' : 'personne'} devant toi
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-white/65">
                  <Clock className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden="true" />
                  Attente estimée
                </p>
                <p className="tabular-nums mt-1 text-base font-bold">
                  {waitLow} à {waitHigh} min
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-white/65">
                  <Scissors className="h-3.5 w-3.5 text-[var(--coral)]" aria-hidden="true" />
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
              <span className="block text-sm font-bold">Noubti daba</span>
              <span className={`block font-sans text-[11px] font-semibold ${choice === 'daba' ? 'text-white/85' : 'text-[var(--muted)]'}`}>
                Je rejoins la file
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
              <span className="block text-sm font-bold">Noubti men be3d</span>
              <span className={`block font-sans text-[11px] font-semibold ${choice === 'menbe3d' ? 'text-white/80' : 'text-[var(--muted)]'}`}>
                Je réserve un créneau
              </span>
            </button>
          </div>

          {choice === 'menbe3d' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Tranches horaires">
              {slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={activeSlot === s}
                  onClick={() => setSlot(s)}
                  className={`tabular-nums min-h-[42px] rounded-xl px-3.5 text-xs font-bold transition-colors ${
                    activeSlot === s
                      ? 'bg-[var(--violet)] text-white'
                      : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                  }`}
                >
                  {s}
                </button>
              ))}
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
                Pour recevoir l’alerte SMS quand ton tour approche. Sans inscription.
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
              Bla application, bla inscription. Ghir noubtek.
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
              Salam {state.visitorName}, noubtek m7jouza · {clientChair.label}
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

          {state.smsVisible && (
            <div
              role="status"
              className="animate-enter rounded-2xl bg-[var(--violet-deep)] p-4 text-white"
            >
              <p className="flex items-center gap-2 text-xs font-bold text-[var(--coral)]">
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                SMS reçu
              </p>
              <p className="mt-2 rounded-xl bg-white/10 px-3.5 py-2.5 text-sm font-semibold">
                NOUBTECH: {state.profile.name}, ba9i lik wahed 9oddamk.
              </p>
            </div>
          )}

          {visitorPerson.status === 'present' && (
            <p className="flex items-center gap-2 rounded-2xl bg-[var(--success-soft)] px-4 py-3 text-xs font-bold text-[var(--success)]">
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              Tu es marqué présent au commerce.
            </p>
          )}
          {state.visitorRetarde && (
            <p className="rounded-2xl bg-[var(--amber-soft)] px-4 py-3 text-xs font-bold text-[var(--amber)]">
              D’accord, le pro sait que tu retardes. Ta place est gardée.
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
                  className={`tabular-nums min-h-[40px] rounded-xl px-3.5 text-xs font-bold transition-colors ${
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
          <Scissors className="mx-auto h-10 w-10" aria-hidden="true" />
          <p className="font-display mt-3 text-3xl font-bold leading-tight">
            C’est ton tour, {state.visitorName} !
          </p>
          <p className="mt-2 text-sm font-semibold text-white/90">
            Aji, {clientChair.label} t’attend chez {clientChair.barber}.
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
              Salam {state.visitorName}, noubtek réservée
            </p>
            <p className="font-display tabular-nums mt-2 text-2xl font-bold leading-tight">
              {visitorReservation.slot}
            </p>
            <div className="my-4 border-t-2 border-dashed border-white/25" aria-hidden="true" />
            <p className="text-xs font-semibold text-white/85">
              Viens dans cette tranche, le pro te voit dans ses réservations.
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

      {/* State 5: Finished */}
      {state.visitorDone && !hasTicket && (
        <section className="rounded-3xl bg-[var(--violet-deep)] p-6 text-center text-white">
          <Check className="mx-auto h-10 w-10 text-[var(--coral)]" aria-hidden="true" />
          <p className="font-display mt-2 text-2xl font-bold">Safi, c’est terminé !</p>
          <p className="mt-1 text-sm font-semibold text-white/75">
            Merci {state.visitorName}, à la prochaine visite.
          </p>
          <button
            type="button"
            onClick={onClearFlags}
            className="font-display mt-5 min-h-[48px] w-full rounded-xl bg-[var(--coral-dark)] px-4 text-sm font-semibold text-white"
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
            <span className="font-bold text-[var(--violet)]">Café du Coin, à 2 min :</span> un thé offert pendant que tu attends ton tour. <span className="text-[var(--muted)]">(exemple)</span>
          </p>
        </div>
      </aside>
    </div>
  );

  return (
    <div className="animate-enter mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Authentic frosted mobile-first view */}
        <div className="lg:col-span-5 lg:mx-auto lg:w-full lg:max-w-[440px]">
          <div className="glass-card-strong rounded-3xl p-5 sm:p-6">
            {clientPhoneContent}
          </div>
        </div>

        {/* Desktop Bento companion grid */}
        <aside className="hidden gap-4 lg:col-span-7 lg:grid lg:grid-cols-2">
          <div className="glass-card col-span-2 rounded-3xl p-6">
            <p className="text-xs font-bold text-[var(--coral-dark)]">
              Expérience mobile sans compte
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold text-[var(--violet-deep)]">
              Ce que voit ton client après le scan
            </h2>
            <p className="mt-2 max-w-xl text-sm font-semibold leading-relaxed text-[var(--muted)]">
              Aucune application à télécharger, aucun mot de passe. Le client scanne l’affiche QR, voit immédiatement l’état réel de la file avant tout formulaire, puis suit sa position en direct.
            </p>
          </div>

          <div className="glass-card rounded-3xl p-5">
            <p className="text-xs font-bold text-[var(--muted)]">État de la file</p>
            <p className={`font-display mt-1 text-2xl font-bold ${state.paused ? 'text-[var(--amber)]' : 'text-[var(--success)]'}`}>
              {state.paused ? 'En pause' : 'Ouverte'}
            </p>
            <p className="mt-2 text-xs font-semibold text-[var(--muted)]">
              Synchronisée instantanément avec le tableau pro.
            </p>
          </div>

          <div className="glass-dark rounded-3xl p-5 text-white">
            <p className="text-xs font-bold text-white/75">Ticket démo actif</p>
            <p className="font-display mt-1 text-2xl font-bold leading-tight">
              {visitorPerson
                ? `${state.visitorName} · ${visitorPerson.status === 'en_cours' ? 'En cours' : ordinal(devantVisitor + 1)}`
                : visitorReservation
                  ? `${state.visitorName} · Réservé`
                  : 'Aucun ticket'}
            </p>
            <p className="mt-2 text-xs font-semibold text-white/70">
              {state.smsSent
                ? 'Alerte SMS envoyée (solde décrémenté)'
                : 'SMS auto déclenché à 1 personne devant'}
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
