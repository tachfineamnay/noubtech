import { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Camera,
  Check,
  Clock,
  CreditCard,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Pause,
  Phone,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Star,
  Tv,
  UserPlus,
  UserX,
  Users,
  Zap,
} from 'lucide-react';
import type {
  Chair,
  DemoState,
  Member,
  MessageLang,
  NotificationChannel,
  NoubtechPattern,
  PaymentMethod,
  Person,
  Reservation,
  SmsPack,
  TicketProof,
  WajedItem,
  WajedStage,
} from '../types';
import { PATTERN_META, isBoardPattern } from '../utils/patternLogic';
import { PatternBar } from './PatternBar';
import { WajedBoard } from './WajedBoard';
import {
  PAYMENT_METHODS,
  SMS_PACKS,
  TIER_A_PRESETS,
  TIER_B_PRESETS,
  computeReviewStats,
  getPaymentMethodMeta,
  getPreset,
  maskPhone,
  roleLabel,
  validateManualName,
} from '../utils/queueLogic';
import { PriorityModal } from './PriorityModal';
import { ProofModal } from './ProofModal';
import { ExpressModeView } from './ExpressModeView';

interface FileViewProps {
  state: DemoState;
  me: Member;
  isOwner: boolean;
  canAct: boolean;
  showPause: boolean;
  showManual: boolean;
  showReservations: boolean;
  visibleChairs: Chair[];
  onSuivant: (chairId: string) => void;
  onAbsent: (chairId: string) => void;
  onPriorite: (chairId: string, personId: string, motif: string) => void;
  onTogglePause: () => void;
  onAddManual: (chairId: string, name: string, detail?: string) => void;
  onPromoteReservation: (reservation: Reservation) => void;
  onSimulateCall: (personName: string, masked: string) => void;
  onRechargeSms: (pack: SmsPack, method: PaymentMethod) => void;
  onConfirmTx: (txId: string) => void;
  onSaveProof: (chairId: string, personId: string, proof: TicketProof) => void;
  onSetNotifChannel: (channel: NotificationChannel) => void;
  onSetMessageLang: (lang: MessageLang) => void;
  onClaimFlashOffer: (offerId: string, claimerName: string, claimerId: string | null) => void;
  onResetDemo: () => void;
  onSwitchMetier: (metierName: string) => void;
  onSwitchPattern: (pattern: NoubtechPattern) => void;
  onCreateWajed: (payload: {
    name: string;
    detail?: string;
    phone?: string;
    quoteAmountDh?: number;
    photoUrl?: string;
    note?: string;
  }) => void;
  onAdvanceWajed: (itemId: string, targetStage?: WajedStage) => void;
  onRemindWajed: (itemId: string) => void;
  onSaveWajedProof: (itemId: string, proof: TicketProof) => void;
  onOpenTv: () => void;
  onGoToClient: () => void;
}

export function FileView({
  state,
  me,
  isOwner,
  canAct,
  showPause,
  showManual,
  showReservations,
  visibleChairs,
  onSuivant,
  onAbsent,
  onPriorite,
  onTogglePause,
  onAddManual,
  onPromoteReservation,
  onSimulateCall,
  onRechargeSms,
  onConfirmTx,
  onSaveProof,
  onSetNotifChannel,
  onSetMessageLang,
  onClaimFlashOffer,
  onResetDemo,
  onSwitchMetier,
  onSwitchPattern,
  onCreateWajed,
  onAdvanceWajed,
  onRemindWajed,
  onSaveWajedProof,
  onOpenTv,
  onGoToClient,
}: FileViewProps) {
  const preset = getPreset(state.profile.metier);
  const patternMeta = PATTERN_META[state.pattern];
  const boardMode = isBoardPattern(state.pattern);
  const reviewStats = computeReviewStats(state.reviews);
  const [manualName, setManualName] = useState('');
  const [manualDetail, setManualDetail] = useState('');
  const [manualChair, setManualChair] = useState(state.chairs[0]?.id ?? 'chaise1');
  const [manualError, setManualError] = useState('');
  const [selectedPackId, setSelectedPackId] = useState(SMS_PACKS[1].id);
  const [selectedPayment, setSelectedPayment] = useState<PaymentMethod>('cash_plus');
  const [expressMode, setExpressMode] = useState(false);
  const [proofTarget, setProofTarget] = useState<{
    chairId: string;
    chairLabel: string;
    person: Person;
  } | null>(null);
  const [wajedProofTarget, setWajedProofTarget] = useState<WajedItem | null>(null);
  const [priorityTarget, setPriorityTarget] = useState<{
    chairId: string;
    chairLabel: string;
    personId: string;
    personName: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const pendingTxs = state.transactions.filter((t) => t.status === 'en_attente_agence');

  const totalWaiting = visibleChairs.reduce(
    (sum, c) => sum + c.queue.filter((p) => p.status !== 'en_cours').length,
    0,
  );
  const totalInProgress = visibleChairs.reduce(
    (sum, c) => sum + c.queue.filter((p) => p.status === 'en_cours').length,
    0,
  );
  const selectedPack = SMS_PACKS.find((p) => p.id === selectedPackId) ?? SMS_PACKS[1];

  const title =
    me.role === 'proprietaire'
      ? 'Tableau de bord'
      : me.role === 'employe'
        ? `Ma ressource · ${me.resource}`
        : me.role === 'lecture'
          ? 'Écran salle d’attente'
          : 'Gestion de la file';

  const submitManual = () => {
    const err = validateManualName(manualName);
    if (err) {
      setManualError(err);
      return;
    }
    setManualError('');
    onAddManual(manualChair, manualName.trim(), manualDetail.trim() || undefined);
    setManualName('');
    setManualDetail('');
  };

  const renderStatusText = (p: Person, dark: boolean) => {
    if (p.status === 'en_cours') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--coral-dark)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white whitespace-nowrap shrink-0">
          {preset.activeStatusLabel}
        </span>
      );
    }
    if (p.retarde) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--amber)] whitespace-nowrap shrink-0">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Retardé
        </span>
      );
    }
    if (p.status === 'present') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--success)] whitespace-nowrap shrink-0">
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Présent
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 ${
          dark ? 'text-[var(--azur)]' : 'text-[var(--blue)]'
        }`}
      >
        En route
      </span>
    );
  };

  const renderPhone = (p: { name: string; phone?: string }, dark: boolean) => {
    if (me.perms.voirNumeros) {
      return (
        <span className={`tabular-nums text-xs font-semibold ${dark ? 'text-white/75' : 'text-[var(--muted)]'}`}>
          {p.phone ?? 'Sans téléphone'}
        </span>
      );
    }
    if ((me.role === 'secretaire' || me.role === 'gerant') && p.phone) {
      const masked = maskPhone(p.phone);
      return (
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <span className={`tabular-nums text-xs font-semibold ${dark ? 'text-white/75' : 'text-[var(--muted)]'}`}>
            {masked}
          </span>
          <button
            type="button"
            onClick={() => onSimulateCall(p.name, masked)}
            className="inline-flex min-h-[40px] sm:min-h-[32px] items-center gap-1 rounded-full bg-[var(--success-soft)] px-3 text-xs font-bold text-[var(--success)] transition-colors hover:bg-[var(--success)] hover:text-white whitespace-nowrap shrink-0"
          >
            <Phone className="h-3 w-3" aria-hidden="true" /> Appeler
          </button>
        </span>
      );
    }
    return null;
  };

  const renderChair = (chair: Chair, single: boolean) => {
    const waiting = chair.queue.filter((p) => p.status !== 'en_cours');
    return (
      <section
        key={chair.id}
        aria-label={`${chair.label} ${chair.barber}`}
        className="glass-card flex min-w-0 flex-col rounded-3xl p-4 sm:p-6"
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--violet-deep)] sm:text-xl">
              {chair.label} · {chair.barber}
            </h2>
            <p className="mt-0.5 text-xs font-semibold text-[var(--muted)] tabular-nums">
              {waiting.length} en attente
              {chair.queue.some((p) => p.status === 'en_cours') ? ' · 1 en cours' : ' · libre'}
            </p>
          </div>
          <span className="tabular-nums text-xs font-bold text-[var(--violet)]">
            {chair.queue.length} {chair.queue.length > 1 ? 'tickets' : 'ticket'}
          </span>
        </div>

        <div className="mt-4 flex-1">
          {chair.queue.length === 0 ? (
            <div className="flex min-h-[148px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-inset)]/60 px-4 py-6 text-center">
              <p className="font-display text-base font-bold text-[var(--violet-deep)]">File vide</p>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                Aucun ticket en attente. Ajoute une entrée manuellement ou teste la Page client.
              </p>
            </div>
          ) : (
            <ol className="flex flex-col gap-2">
              {chair.queue.map((p, idx) => {
                const isActive = p.status === 'en_cours';
                const waitingIdx = waiting.findIndex((w) => w.id === p.id);
                return (
                  <li
                    key={p.id}
                    className={`flex items-center gap-2.5 sm:gap-3.5 rounded-2xl px-3 py-3 sm:px-4 sm:py-3.5 ${
                      isActive
                        ? 'glass-dark text-white'
                        : 'queue-row-waiting'
                    }`}
                  >
                    <span
                      className={`font-display tabular-nums flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                        isActive
                          ? 'bg-[var(--coral-dark)] text-white shadow-sm'
                          : 'border border-[var(--line)] bg-white text-[var(--violet-deep)]'
                      }`}
                    >
                      {idx + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate text-base font-bold leading-snug">{p.name}</span>
                        {p.visitor && (
                          <span className="text-[11px] font-bold text-[var(--coral)]">
                            {isActive ? '· Client démo' : '· Client démo'}
                          </span>
                        )}
                        {p.priorityReason && !isActive && (
                          <span className="text-[11px] font-bold text-[var(--amber)]">
                            · Priorité ({p.priorityReason})
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs font-semibold tabular-nums ${
                          isActive ? 'text-white/80' : 'text-[var(--muted)]'
                        }`}
                      >
                        {p.detail ? `${p.detail}` : p.service ?? ''}
                        {isActive
                          ? `${p.detail || p.service ? ' · ' : ''}depuis ${p.since ?? 0} min`
                          : p.status === 'present'
                            ? `${p.detail || p.service ? ' · ' : ''}Présent sur place`
                            : p.source === 'whatsapp'
                              ? `${p.detail || p.service ? ' · ' : ''}En route · WhatsApp`
                              : `${p.detail || p.service ? ' · ' : ''}En route`}
                      </p>
                      {renderPhone(p, isActive)}
                      {(p.proof?.photoUrl || p.proof?.quoteAmountDh || p.clientConfirmed) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {p.clientConfirmed && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                isActive
                                  ? 'bg-[#6ee7b7]/20 text-[#6ee7b7]'
                                  : 'bg-[var(--success-soft)] text-[var(--success)]'
                              }`}
                            >
                              <Check className="h-2.5 w-2.5" aria-hidden="true" /> Confirmé
                            </span>
                          )}
                          {p.proof?.photoUrl && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                isActive
                                  ? 'bg-white/15 text-white'
                                  : 'bg-[var(--azur-soft)] text-[var(--blue)]'
                              }`}
                            >
                              <Camera className="h-2.5 w-2.5" aria-hidden="true" /> Photo
                            </span>
                          )}
                          {p.proof?.quoteAmountDh && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                                p.proof.quoteStatus === 'accepte'
                                  ? isActive
                                    ? 'bg-[#6ee7b7]/20 text-[#6ee7b7]'
                                    : 'bg-[var(--success-soft)] text-[var(--success)]'
                                  : p.proof.quoteStatus === 'refuse'
                                    ? 'bg-[var(--red-soft)] text-[var(--red)]'
                                    : isActive
                                      ? 'bg-white/15 text-[var(--azur)]'
                                      : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                              }`}
                            >
                              {p.proof.quoteAmountDh} DH ·{' '}
                              {p.proof.quoteStatus === 'accepte'
                                ? 'OK'
                                : p.proof.quoteStatus === 'refuse'
                                  ? 'Refusé'
                                  : 'Devis'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      {renderStatusText(p, isActive)}
                      {canAct && (
                        <button
                          type="button"
                          onClick={() =>
                            setProofTarget({
                              chairId: chair.id,
                              chairLabel: chair.label,
                              person: p,
                            })
                          }
                          aria-label={`Dossier photo et devis de ${p.name}`}
                          className={`inline-flex min-h-[38px] sm:min-h-[30px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                            isActive
                              ? 'border border-white/20 bg-white/12 text-white hover:bg-white/22'
                              : 'border border-[var(--line)] bg-white text-[var(--violet-deep)] hover:bg-[var(--lavender-soft)]'
                          }`}
                        >
                          <Camera className="h-3 w-3" aria-hidden="true" /> Dossier
                        </button>
                      )}
                      {canAct && me.perms.priorite && !isActive && waitingIdx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPriorityTarget({
                              chairId: chair.id,
                              chairLabel: chair.label,
                              personId: p.id,
                              personName: p.name,
                            })
                          }
                          aria-label={`Passer ${p.name} en priorité`}
                          className="inline-flex min-h-[38px] sm:min-h-[30px] items-center gap-1 rounded-lg border border-[var(--amber)]/20 bg-[var(--amber-soft)] px-2.5 text-[11px] font-bold text-[var(--amber)] transition-colors hover:bg-[var(--amber)] hover:text-white whitespace-nowrap shrink-0"
                        >
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" /> Priorité
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {canAct && (
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => onSuivant(chair.id)}
              className={`btn-cta-gradient font-display flex flex-1 items-center justify-center gap-2 rounded-2xl px-5 font-semibold text-white transition-all active:scale-[0.99] whitespace-nowrap ${
                single ? 'min-h-[68px] text-xl' : 'min-h-[56px] text-base'
              }`}
            >
              {preset.primaryActionLabel}{' '}
              <ArrowRight className={single ? 'h-6 w-6' : 'h-5 w-5'} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onAbsent(chair.id)}
              className={`font-display flex items-center justify-center gap-2 rounded-2xl bg-[var(--red-soft)] px-4 font-semibold text-[var(--red)] transition-colors hover:bg-[var(--red)] hover:text-white whitespace-nowrap shrink-0 ${
                single ? 'min-h-[68px] text-base' : 'min-h-[56px] text-sm'
              }`}
            >
              <UserX className="h-4 w-4" aria-hidden="true" /> {preset.absentActionLabel}
            </button>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="animate-enter mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Clean page heading row (no duplicate heavy banner!) */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-[var(--muted)]">
            {state.profile.name} · {preset.shortName} · {me.name} · {roleLabel(me)}
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--violet-deep)] sm:text-[30px]">
            {title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={onOpenTv}
            className="glass-sub-interactive font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-[var(--violet-deep)] transition-all whitespace-nowrap shrink-0"
          >
            <Tv className="h-4 w-4 text-[var(--violet)]" aria-hidden="true" />
            Écran TV
          </button>
          {canAct && !boardMode && (
            <button
              type="button"
              onClick={() => setExpressMode(true)}
              className="glass-sub-interactive font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-[var(--violet-deep)] transition-all whitespace-nowrap shrink-0"
            >
              <Maximize2 className="h-4 w-4 text-[var(--coral-dark)]" aria-hidden="true" />
              Mode express
            </button>
          )}
          {showPause && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={state.paused}
              className={`font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                state.paused
                  ? 'border border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)]'
                  : 'glass-sub-interactive text-[var(--violet-deep)]'
              }`}
            >
              {state.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
              {state.paused ? 'Reprendre la file' : 'Pause globale'}
            </button>
          )}
          <button
            type="button"
            onClick={onGoToClient}
            className="btn-indigo-gradient font-display inline-flex min-h-[44px] sm:min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
          >
            Voir la page client <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Contextual role/pause banners */}
      {state.paused && (
        <div
          role="status"
          className="mt-4 flex items-center gap-3 rounded-2xl bg-[var(--amber-soft)] px-4 py-3 text-sm font-bold text-[var(--amber)]"
        >
          <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
          File en pause — les clients voient immédiatement que la file est suspendue.
        </div>
      )}
      {me.role === 'lecture' && (
        <p className="mt-4 rounded-2xl bg-[var(--lavender-soft)] px-4 py-3 text-sm font-semibold text-[var(--violet)]">
          Mode lecture seule (écran salle d’attente) : aucun bouton d’action n’est affiché.
        </p>
      )}

      {/* 4 Noubtech operational patterns switcher */}
      <div className="mt-4">
        <PatternBar activePattern={state.pattern} onSelectPattern={onSwitchPattern} />
      </div>

      {/* Subtle sector switcher + quiet workflow steps */}
      <div className="mt-3 flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-white/80 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0"
          role="group"
          aria-label="Changer de scénario métier"
        >
          {TIER_A_PRESETS.map((p) => {
            const active = state.profile.metier === p.name;
            return (
              <button
                key={p.name}
                type="button"
                aria-pressed={active}
                onClick={() => onSwitchMetier(p.name)}
                className={`min-h-[40px] sm:min-h-[34px] rounded-xl px-3 text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'btn-indigo-gradient text-white'
                    : 'bg-[var(--surface-inset)] text-[var(--muted)] hover:bg-[var(--lavender-soft)] hover:text-[var(--violet-deep)]'
                }`}
              >
                {p.shortName}
              </button>
            );
          })}
          <select
            aria-label="Autres activités"
            value={preset.tier === 'B' ? preset.name : ''}
            onChange={(e) => {
              if (e.target.value) onSwitchMetier(e.target.value);
            }}
            className={`min-h-[40px] sm:min-h-[34px] shrink-0 cursor-pointer rounded-xl border px-2.5 text-base sm:text-xs font-bold transition-colors ${
              preset.tier === 'B'
                ? 'border-[var(--violet)] bg-[var(--lavender-soft)] text-[var(--violet-deep)]'
                : 'border-[var(--line)] bg-white text-[var(--muted)] hover:text-[var(--violet-deep)]'
            }`}
          >
            <option value="">Autres…</option>
            {TIER_B_PRESETS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.shortName}
              </option>
            ))}
          </select>
        </div>

        <div className="hidden items-center gap-1.5 text-[11px] font-semibold text-[var(--muted)] xl:flex shrink-0">
          {preset.workflowSteps.map((ws, i) => (
            <span key={ws} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-[var(--violet-deep)]">{ws}</span>
              {i < preset.workflowSteps.length - 1 && (
                <ArrowRight className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
              )}
            </span>
          ))}
        </div>
      </div>

      {/* Compact workflow hint on smaller screens */}
      <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[var(--muted)] xl:hidden">
        <span>{preset.workflowHint}</span>
        <span aria-hidden="true">·</span>
        <span className="text-[var(--violet-deep)]">{preset.workflowSteps.join(' → ')}</span>
      </p>

      {/* Quiet channel / language / reputation strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--line)] bg-white/90 p-0.5" role="group" aria-label="Canal de notification">
            <button
              type="button"
              aria-pressed={state.notifChannel === 'whatsapp'}
              onClick={() => onSetNotifChannel('whatsapp')}
              className={`inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1 rounded-lg px-2.5 font-bold transition-colors ${
                state.notifChannel === 'whatsapp'
                  ? 'bg-[var(--success)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--violet-deep)]'
              }`}
            >
              <MessageCircle className="h-3 w-3" aria-hidden="true" /> WhatsApp
            </button>
            <button
              type="button"
              aria-pressed={state.notifChannel === 'sms'}
              onClick={() => onSetNotifChannel('sms')}
              className={`inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1 rounded-lg px-2.5 font-bold transition-colors ${
                state.notifChannel === 'sms'
                  ? 'bg-[var(--violet)] text-white'
                  : 'text-[var(--muted)] hover:text-[var(--violet-deep)]'
              }`}
            >
              <MessageSquare className="h-3 w-3" aria-hidden="true" /> SMS
            </button>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--line)] bg-white/90 p-0.5" role="group" aria-label="Langue des messages">
            {([
              { id: 'bilingue', label: 'Bilingue' },
              { id: 'darija', label: 'Darija' },
              { id: 'francais', label: 'FR' },
            ] as { id: MessageLang; label: string }[]).map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={state.messageLang === l.id}
                onClick={() => onSetMessageLang(l.id)}
                className={`min-h-[40px] sm:min-h-[30px] rounded-lg px-2.5 font-bold transition-colors ${
                  state.messageLang === l.id
                    ? 'bg-[var(--lavender-soft)] text-[var(--violet-deep)]'
                    : 'text-[var(--muted)] hover:text-[var(--violet-deep)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-semibold text-[var(--muted)] tabular-nums">
          <span className="inline-flex items-center gap-1">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
            <strong className="text-[var(--violet-deep)]">{reviewStats.average}</strong>
            <span>({reviewStats.googleCount} Google)</span>
          </span>
          {reviewStats.privateCount > 0 && (
            <span className="font-bold text-[var(--amber)]">
              {reviewStats.privateCount} retour{reviewStats.privateCount > 1 ? 's' : ''} privé{reviewStats.privateCount > 1 ? 's' : ''}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[var(--success)]">
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            {state.recoveredSlotsCount} place{state.recoveredSlotsCount > 1 ? 's' : ''} sauvée{state.recoveredSlotsCount > 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* Flash cancellation offer alert */}
      {state.flashOffer && (
        <div
          role="status"
          className="animate-enter mt-3.5 flex flex-col justify-between gap-3 rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3 text-[var(--amber)] sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <Zap className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold text-[var(--violet-deep)]">
                Place libérée par {state.flashOffer.fromName} ({state.flashOffer.slot})
              </p>
              <p className="text-xs font-semibold text-[var(--amber)]">
                {state.flashOffer.targetName
                  ? `Proposition flash envoyée sur WhatsApp à ${state.flashOffer.targetName}.`
                  : 'Disponible pour le prochain client en liste d’attente.'}
              </p>
            </div>
          </div>
          {canAct && state.flashOffer.targetName && (
            <button
              type="button"
              onClick={() =>
                onClaimFlashOffer(
                  state.flashOffer!.id,
                  state.flashOffer!.targetName!,
                  state.flashOffer!.targetPersonId,
                )
              }
              className="btn-indigo-gradient font-display inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Attribuer à {state.flashOffer.targetName}
            </button>
          )}
        </div>
      )}

      {/* Asymmetric Porcelain Bento KPI strip */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-3.5 lg:grid-cols-[1.05fr_1.05fr_1.15fr_1.55fr]">
        <div className="glass-card flex min-w-0 flex-col justify-between rounded-3xl px-4 py-4 sm:px-5 sm:py-4.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold leading-snug text-[var(--muted)]">
              {boardMode ? patternMeta.stageLabels.depose : preset.waitingLabel}
            </p>
            <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--blue)]/10 bg-[var(--azur-soft)] text-[var(--blue)] sm:flex lg:h-10 lg:w-10">
              <Users className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          </div>
          <div>
            <p className="font-display tabular-nums mt-1 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
              {boardMode
                ? state.wajedItems.filter((i) => i.stage === 'depose').length
                : totalWaiting}
            </p>
            <p className="mt-1.5 text-[11px] font-semibold text-[var(--muted)]">
              {boardMode
                ? 'en attente de démarrage'
                : `sur ${visibleChairs.length} ${preset.resourceLabel.toLowerCase()}${visibleChairs.length > 1 ? 's' : ''}`}
            </p>
          </div>
        </div>

        <div className="glass-card flex min-w-0 flex-col justify-between rounded-3xl px-4 py-4 sm:px-5 sm:py-4.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold leading-snug text-[var(--muted)]">
              {boardMode ? patternMeta.stageLabels.en_cours : preset.inProgressLabel}
            </p>
            <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--success)]/12 bg-[var(--success-soft)] text-[var(--success)] sm:flex lg:h-10 lg:w-10">
              <Clock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          </div>
          <div>
            <p className="font-display tabular-nums mt-1 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
              {boardMode
                ? state.wajedItems.filter((i) => i.stage === 'en_cours').length
                : totalInProgress}
            </p>
            <p className="mt-1.5 text-[11px] font-semibold text-[var(--success)]">
              {boardMode
                ? patternMeta.label
                : totalInProgress > 0
                  ? preset.activeStatusLabel
                  : 'Disponibles'}
            </p>
          </div>
        </div>

        {(boardMode || showReservations) && (
          <div className="glass-card col-span-2 flex min-w-0 flex-col justify-between rounded-3xl px-4 py-4 sm:px-5 sm:py-4.5 lg:col-span-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold leading-snug text-[var(--muted)]">
                {boardMode ? patternMeta.stageLabels.pret : preset.reservationLabel}
              </p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--coral-dark)]/10 bg-[var(--coral-soft)] text-[var(--coral-dark)] lg:h-10 lg:w-10">
                <CalendarClock className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
            </div>
            <div>
              <p className="font-display tabular-nums mt-1 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
                {boardMode
                  ? state.wajedItems.filter((i) => i.stage === 'pret').length
                  : state.reservations.length}
              </p>
              <p className="mt-1.5 text-[11px] font-semibold text-[var(--muted)]">
                {boardMode ? 'à récupérer maintenant' : preset.reservationSub}
              </p>
            </div>
          </div>
        )}

        {isOwner && (
          <div className="glass-dark col-span-2 flex min-w-0 flex-col justify-between gap-2.5 rounded-3xl px-5 py-4.5 text-white lg:col-span-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-white/75">Solde SMS prépayé</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <p
                    className={`font-display tabular-nums text-3xl font-bold leading-none ${
                      state.smsRemaining <= 5 ? 'text-[var(--coral)]' : 'text-white'
                    }`}
                  >
                    {state.smsRemaining}
                  </p>
                  <span className="text-xs font-semibold text-white/70">
                    {state.smsTotalPurchased > 0 ? 'pack actif' : 'offerts'}
                  </span>
                </div>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/12">
                <MessageSquare className="h-5 w-5 text-[var(--azur)]" aria-hidden="true" />
              </span>
            </div>
            <div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#38bdf8] to-[#fb7185] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((state.smsRemaining / Math.max(20, state.smsTotalPurchased + 20)) * 100))}%`,
                  }}
                />
              </div>
              <p className="mt-1 text-[11px] font-semibold text-white/65">
                {preset.smsTriggerLabel}
              </p>
            </div>
          </div>
        )}
      </div>

      {boardMode ? (
        <div className="mt-5">
          <WajedBoard
            pattern={state.pattern as 'wajed' | 'commande' | 'resultat'}
            metierName={state.profile.metier}
            items={state.wajedItems}
            canAct={canAct}
            showManual={showManual}
            onCreateItem={onCreateWajed}
            onAdvanceStage={onAdvanceWajed}
            onRemindItem={onRemindWajed}
            onOpenProof={(item) => setWajedProofTarget(item)}
          />
        </div>
      ) : (
        <>
      {/* Chair queues */}
      <div
        className={`mt-6 grid items-stretch gap-5 ${
          visibleChairs.length > 1 ? 'lg:grid-cols-2' : 'mx-auto max-w-xl'
        }`}
      >
        {visibleChairs.map((c) => renderChair(c, visibleChairs.length === 1))}
      </div>

      {/* Asymmetric Bento Row: Manual add (5) + Reservations (7) */}
      {(showManual || showReservations) && (
        <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-12">
          {showManual && (
            <section
              aria-label="Ajout manuel"
              className={`glass-card flex min-w-0 flex-col justify-between rounded-3xl p-4 sm:p-6 ${
                showReservations ? 'lg:col-span-5' : 'lg:col-span-12'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <UserPlus className="h-5 w-5 text-[var(--coral-dark)]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-[var(--violet-deep)]">
                  Ajout rapide au comptoir
                </h2>
              </div>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                {preset.workflowHint}
              </p>

              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Ressource pour l'ajout manuel">
                {state.chairs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={manualChair === c.id}
                    onClick={() => setManualChair(c.id)}
                    className={`min-h-[44px] sm:min-h-[40px] rounded-xl px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      manualChair === c.id
                        ? 'bg-[var(--violet)] text-white'
                        : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                    }`}
                  >
                    {c.label} · {c.barber}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex flex-col gap-2">
                <input
                  value={manualDetail}
                  onChange={(e) => setManualDetail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitManual();
                  }}
                  placeholder={`${preset.detailLabel} (${preset.detailPlaceholder.replace(/^Ex:\s*/i, '')})`}
                  aria-label={preset.detailLabel}
                  className="glass-input min-h-[46px] sm:min-h-[44px] w-full min-w-0 rounded-xl px-4 text-base sm:text-xs font-semibold placeholder:text-[var(--muted)]"
                />
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={manualName}
                    onChange={(e) => {
                      setManualName(e.target.value);
                      if (manualError) setManualError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitManual();
                    }}
                    placeholder="Prénom du client"
                    aria-label="Prénom du client à ajouter"
                    className="glass-input min-h-[48px] min-w-0 flex-1 rounded-xl px-4 text-base sm:text-sm font-semibold placeholder:text-[var(--muted)]"
                  />
                  <button
                    type="button"
                    onClick={submitManual}
                    className="btn-indigo-gradient font-display inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-5 text-sm font-semibold text-white transition-all whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter
                  </button>
                </div>
              </div>
              {manualError && (
                <p role="alert" className="mt-2.5 text-xs font-bold text-[var(--red)]">
                  {manualError}
                </p>
              )}
            </section>
          )}

          {showReservations && (
            <section
              aria-label="Réservations men be3d"
              className={`glass-card min-w-0 rounded-3xl p-4 sm:p-6 ${
                showManual ? 'lg:col-span-7' : 'lg:col-span-12'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CalendarClock className="h-5 w-5 text-[var(--coral-dark)]" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold text-[var(--violet-deep)]">
                    {preset.reservationLabel} · {preset.reservationSub}
                  </h2>
                </div>
                <span className="tabular-nums text-xs font-bold text-[var(--muted)]">
                  {state.reservations.length} prévu{state.reservations.length > 1 ? 's' : ''}
                </span>
              </div>

              {state.reservations.length === 0 ? (
                <p className="mt-4 rounded-2xl bg-[var(--page)] px-4 py-5 text-center text-sm font-semibold text-[var(--muted)]">
                  Aucune réservation pour le moment.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[var(--line)]">
                  {state.reservations.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-bold text-[var(--violet-deep)]">{r.name}</span>
                          {r.detail && (
                            <span className="text-xs font-semibold text-[var(--muted)]">· {r.detail}</span>
                          )}
                          {r.visitor && (
                            <span className="text-[11px] font-bold text-[var(--coral-dark)]">· Client démo</span>
                          )}
                        </div>
                        <p className="tabular-nums text-xs font-semibold text-[var(--coral-dark)]">{r.slot}</p>
                        {r.depositPaidDh && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-[var(--success)] tabular-nums">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            Acompte {r.depositPaidDh} DH
                            {r.depositRef ? ` · ${r.depositRef}` : ''}
                          </p>
                        )}
                        {renderPhone(r, false)}
                      </div>
                      {canAct && (
                        <button
                          type="button"
                          onClick={() => onPromoteReservation(r)}
                          className="font-display inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--lavender-soft)] px-3.5 text-xs font-bold text-[var(--violet)] transition-colors hover:bg-[var(--violet)] hover:text-white whitespace-nowrap shrink-0"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" /> Arrivé
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
        </>
      )}

      {/* Owner-only Asymmetric Bento Row: SMS packs (7) & Signed journal (5) */}
      {isOwner && (
        <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-12">
          <section
            aria-label="Pack SMS"
            className="glass-dark min-w-0 rounded-3xl p-4 sm:p-6 text-white lg:col-span-7"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[var(--coral)]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold">Packs WhatsApp & SMS prépayés</h2>
              </div>
              <span className="text-xs font-semibold text-white/70">Zéro abonnement</span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-display tabular-nums text-4xl font-bold leading-none">
                {state.smsRemaining}
              </span>
              <span className="text-sm font-semibold text-white/75">
                crédits disponibles · WhatsApp prioritaire, SMS en secours
              </span>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              {SMS_PACKS.map((pack) => {
                const active = selectedPackId === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedPackId(pack.id)}
                    className={`rounded-2xl p-3.5 text-left transition-all ${
                      active
                        ? 'bg-white text-[var(--violet)] ring-2 ring-[var(--coral)]'
                        : 'bg-white/10 text-white hover:bg-white/15'
                    }`}
                  >
                    <p className="font-display tabular-nums text-base font-bold">{pack.label}</p>
                    <p
                      className={`tabular-nums mt-0.5 text-sm font-bold ${
                        active ? 'text-[var(--coral-dark)]' : 'text-[var(--coral)]'
                      }`}
                    >
                      {pack.priceDh} DH
                    </p>
                    <p className={`mt-1 text-[11px] font-semibold leading-snug ${active ? 'text-[var(--muted)]' : 'text-white/65'}`}>
                      {pack.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Moroccan payment methods */}
            <div className="mt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-white/75">
                <CreditCard className="h-3.5 w-3.5 text-[var(--azur)]" aria-hidden="true" />
                Moyen de paiement local
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Moyen de paiement">
                {PAYMENT_METHODS.map((pm) => {
                  const active = selectedPayment === pm.id;
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedPayment(pm.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition-all ${
                        active
                          ? 'border-[var(--azur)] bg-white/18 text-white'
                          : 'border-white/12 bg-white/6 text-white/75 hover:bg-white/12'
                      }`}
                    >
                      <span className="font-display block text-xs font-bold leading-tight">{pm.shortLabel}</span>
                      <span className="mt-0.5 block text-[10px] font-semibold text-white/60 leading-tight">
                        {pm.instant ? 'Immédiat' : 'Réf. agence'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] font-semibold text-white/65">
                {getPaymentMethodMeta(selectedPayment).instructions}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onRechargeSms(selectedPack, selectedPayment)}
              className="btn-cta-gradient font-display mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold text-white transition-all"
            >
              {getPaymentMethodMeta(selectedPayment).instant
                ? `Payer ${selectedPack.priceDh} DH (${getPaymentMethodMeta(selectedPayment).shortLabel})`
                : `Générer code ${getPaymentMethodMeta(selectedPayment).shortLabel} — ${selectedPack.priceDh} DH`}
            </button>

            {pendingTxs.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-white/15 pt-3.5">
                <p className="text-[11px] font-bold text-[var(--azur)]">Paiements en attente de validation</p>
                {pendingTxs.slice(0, 2).map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-white">{tx.reference}</span>{' '}
                      <span className="text-white/75 tabular-nums">
                        · {tx.label} ({tx.amountDh} DH)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onConfirmTx(tx.id)}
                      className="min-h-[40px] sm:min-h-[32px] rounded-lg bg-[var(--success)] px-3 text-xs sm:text-[11px] font-bold text-white hover:brightness-95 whitespace-nowrap"
                    >
                      Simuler confirmation
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            aria-label="Journal récent"
            className="glass-card flex min-w-0 flex-col rounded-3xl p-4 sm:p-6 lg:col-span-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[var(--coral-dark)]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-[var(--violet-deep)]">Journal signé</h2>
              </div>
              <span className="tabular-nums text-xs font-semibold text-[var(--muted)]">
                {state.journal.length} action{state.journal.length > 1 ? 's' : ''}
              </span>
            </div>

            {state.journal.length === 0 ? (
              <p className="mt-4 text-sm font-semibold text-[var(--muted)]">Aucune action pour le moment.</p>
            ) : (
              <ul className="mt-4 max-h-[290px] divide-y divide-[var(--line)] overflow-y-auto pr-1">
                {state.journal.slice(0, 12).map((entry) => (
                  <li key={entry.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">
                        <span className="font-bold text-[var(--violet)]">{entry.author}</span>{' '}
                        {entry.message}
                      </p>
                      {entry.motif && (
                        <p className="mt-0.5 text-xs font-bold text-[var(--amber)]">
                          Motif : {entry.motif}
                        </p>
                      )}
                    </div>
                    <span className="tabular-nums shrink-0 text-xs font-semibold text-[var(--muted)]">
                      {entry.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-5 border-t border-[var(--line)] pt-4 flex items-center justify-between gap-3">
              {confirmReset ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[var(--red)]">Réinitialiser toutes les files ?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      onResetDemo();
                    }}
                    className="font-display min-h-[44px] sm:min-h-[38px] rounded-xl bg-[var(--red)] px-3.5 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="font-display min-h-[44px] sm:min-h-[38px] rounded-xl bg-[var(--page)] px-3 text-xs font-semibold text-[var(--muted)] ring-1 ring-[var(--line)] whitespace-nowrap"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="font-display inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet)] whitespace-nowrap"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" /> Réinitialiser la démo
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {priorityTarget && (
        <PriorityModal
          personName={priorityTarget.personName}
          chairLabel={priorityTarget.chairLabel}
          motifs={preset.priorityMotifs}
          onConfirm={(motif) => {
            onPriorite(priorityTarget.chairId, priorityTarget.personId, motif);
            setPriorityTarget(null);
          }}
          onClose={() => setPriorityTarget(null)}
        />
      )}

      {proofTarget && (
        <ProofModal
          person={
            state.chairs
              .find((c) => c.id === proofTarget.chairId)
              ?.queue.find((p) => p.id === proofTarget.person.id) ?? proofTarget.person
          }
          chairLabel={proofTarget.chairLabel}
          metierName={state.profile.metier}
          onSave={(proof) => {
            onSaveProof(proofTarget.chairId, proofTarget.person.id, proof);
            setProofTarget(null);
          }}
          onClose={() => setProofTarget(null)}
        />
      )}

      {wajedProofTarget && (
        <ProofModal
          person={{
            id: wajedProofTarget.id,
            name: wajedProofTarget.name,
            detail: wajedProofTarget.detail,
            status: wajedProofTarget.stage === 'en_cours' ? 'en_cours' : 'present',
            proof:
              state.wajedItems.find((i) => i.id === wajedProofTarget.id)?.proof ??
              wajedProofTarget.proof,
          }}
          chairLabel={patternMeta.label}
          metierName={state.profile.metier}
          codeBadge={wajedProofTarget.code}
          onSave={(proof) => {
            onSaveWajedProof(wajedProofTarget.id, proof);
            setWajedProofTarget(null);
          }}
          onClose={() => setWajedProofTarget(null)}
        />
      )}

      {expressMode && (
        <ExpressModeView
          shopName={state.profile.name}
          preset={preset}
          chairs={visibleChairs}
          onSuivant={onSuivant}
          onAbsent={onAbsent}
          onOpenProof={(chairId, chairLabel, person) =>
            setProofTarget({ chairId, chairLabel, person })
          }
          onExit={() => setExpressMode(false)}
        />
      )}
    </div>
  );
}
