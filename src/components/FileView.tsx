import { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  Clock,
  MessageSquare,
  Pause,
  Phone,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import type { Chair, DemoState, Member, Person, Reservation, SmsPack } from '../types';
import {
  SMS_PACKS,
  maskPhone,
  roleLabel,
  validateManualName,
} from '../utils/queueLogic';
import { PriorityModal } from './PriorityModal';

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
  onAddManual: (chairId: string, name: string) => void;
  onPromoteReservation: (reservation: Reservation) => void;
  onSimulateCall: (personName: string, masked: string) => void;
  onRechargeSms: (pack: SmsPack) => void;
  onResetDemo: () => void;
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
  onResetDemo,
  onGoToClient,
}: FileViewProps) {
  const [manualName, setManualName] = useState('');
  const [manualChair, setManualChair] = useState(state.chairs[0]?.id ?? 'chaise1');
  const [manualError, setManualError] = useState('');
  const [selectedPackId, setSelectedPackId] = useState(SMS_PACKS[1].id);
  const [priorityTarget, setPriorityTarget] = useState<{
    chairId: string;
    chairLabel: string;
    personId: string;
    personName: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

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
    onAddManual(manualChair, manualName.trim());
    setManualName('');
  };

  const renderStatusText = (p: Person, dark: boolean) => {
    if (p.status === 'en_cours') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md bg-[var(--coral-dark)] px-2 py-0.5 text-[11px] font-bold tracking-wide text-white whitespace-nowrap shrink-0">
          En cours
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
            className="inline-flex min-h-[30px] items-center gap-1 rounded-full bg-[var(--success-soft)] px-2.5 text-xs font-bold text-[var(--success)] transition-colors hover:bg-[var(--success)] hover:text-white whitespace-nowrap shrink-0"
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
        className="glass-card flex flex-col rounded-3xl p-5 sm:p-6"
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
                Safi, pause café ? Ajoute un client manuellement ou teste la Page client.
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
                    className={`flex items-center gap-3.5 rounded-2xl px-4 py-3.5 ${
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
                          isActive ? 'text-white/75' : 'text-[var(--muted)]'
                        }`}
                      >
                        {isActive
                          ? `${p.service ?? 'Service'} · depuis ${p.since ?? 0} min`
                          : p.status === 'present'
                            ? 'Au salon, kaytsenna'
                            : p.source === 'whatsapp'
                              ? 'Pas encore arrivé · WhatsApp'
                              : 'Pas encore arrivé'}
                      </p>
                      {renderPhone(p, isActive)}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      {renderStatusText(p, isActive)}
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
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-[var(--amber)]/20 bg-[var(--amber-soft)] px-2.5 text-[11px] font-bold text-[var(--amber)] transition-colors hover:bg-[var(--amber)] hover:text-white whitespace-nowrap shrink-0"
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
              Suivant <ArrowRight className={single ? 'h-6 w-6' : 'h-5 w-5'} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onAbsent(chair.id)}
              className={`font-display flex items-center justify-center gap-2 rounded-2xl bg-[var(--red-soft)] px-4 font-semibold text-[var(--red)] transition-colors hover:bg-[var(--red)] hover:text-white whitespace-nowrap shrink-0 ${
                single ? 'min-h-[68px] text-base' : 'min-h-[56px] text-sm'
              }`}
            >
              <UserX className="h-4 w-4" aria-hidden="true" /> Absent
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
            {state.profile.name} · {me.name} · {roleLabel(me)}
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--violet-deep)] sm:text-[30px]">
            {title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {showPause && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-pressed={state.paused}
              className={`font-display inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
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
            className="btn-indigo-gradient font-display inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0"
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

      {/* Asymmetric 12-column Porcelain Bento KPI strip */}
      <div className="mt-5 grid grid-cols-2 gap-3.5 lg:grid-cols-12">
        <div className={`glass-card flex items-start justify-between gap-2 rounded-3xl px-5 py-4.5 ${isOwner ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <div>
            <p className="text-xs font-semibold text-[var(--muted)]">En attente</p>
            <p className="font-display tabular-nums mt-1.5 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
              {totalWaiting}
            </p>
            <p className="mt-2 text-[11px] font-semibold text-[var(--muted)]">
              sur {visibleChairs.length} {visibleChairs.length > 1 ? 'ressources' : 'ressource'}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--blue)]/10 bg-[var(--azur-soft)] text-[var(--blue)]">
            <Users className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        <div className={`glass-card flex items-start justify-between gap-2 rounded-3xl px-5 py-4.5 ${isOwner ? 'lg:col-span-3' : 'lg:col-span-4'}`}>
          <div>
            <p className="text-xs font-semibold text-[var(--muted)]">En cours</p>
            <p className="font-display tabular-nums mt-1.5 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
              {totalInProgress}
            </p>
            <p className="mt-2 text-[11px] font-semibold text-[var(--success)]">
              {totalInProgress > 0 ? 'Service actif' : 'Ressources libres'}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--success)]/12 bg-[var(--success-soft)] text-[var(--success)]">
            <Clock className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        </div>

        {showReservations && (
          <div
            className={`glass-card flex items-start justify-between gap-2 rounded-3xl px-5 py-4.5 ${
              isOwner ? 'col-span-2 sm:col-span-2 lg:col-span-2' : 'col-span-2 lg:col-span-4'
            }`}
          >
            <div>
              <p className="text-xs font-semibold text-[var(--muted)]">Réservations</p>
              <p className="font-display tabular-nums mt-1.5 text-[34px] font-bold leading-none text-[var(--violet-deep)]">
                {state.reservations.length}
              </p>
              <p className="mt-2 text-[11px] font-semibold text-[var(--muted)]">
                Men be3d
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--coral-dark)]/10 bg-[var(--coral-soft)] text-[var(--coral-dark)]">
              <CalendarClock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          </div>
        )}

        {isOwner && (
          <div className="glass-dark col-span-2 flex flex-col justify-between gap-2.5 rounded-3xl px-5 py-4.5 text-white lg:col-span-4">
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
                1 SMS auto à 1 personne devant
              </p>
            </div>
          </div>
        )}
      </div>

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
              className={`glass-card flex flex-col justify-between rounded-3xl p-5 sm:p-6 ${
                showReservations ? 'lg:col-span-5' : 'lg:col-span-12'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <UserPlus className="h-5 w-5 text-[var(--coral-dark)]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold text-[var(--violet-deep)]">
                  Client sans téléphone ? Zidou b yeddek
                </h2>
              </div>
              <p className="mt-1 text-xs font-semibold text-[var(--muted)]">
                Ajout rapide en 5 secondes, même ordre chronologique que les tickets QR.
              </p>

              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Ressource pour l'ajout manuel">
                {state.chairs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={manualChair === c.id}
                    onClick={() => setManualChair(c.id)}
                    className={`min-h-[40px] rounded-xl px-3.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                      manualChair === c.id
                        ? 'bg-[var(--violet)] text-white'
                        : 'bg-[var(--lavender-soft)] text-[var(--violet)] hover:bg-[var(--lavender)]'
                    }`}
                  >
                    {c.label} · {c.barber}
                  </button>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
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
                  className="glass-input min-h-[48px] min-w-0 flex-1 rounded-xl px-4 text-sm font-semibold placeholder:text-[var(--muted)]"
                />
                <button
                  type="button"
                  onClick={submitManual}
                  className="btn-indigo-gradient font-display inline-flex min-h-[48px] shrink-0 items-center gap-1.5 rounded-xl px-5 text-sm font-semibold text-white transition-all whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter
                </button>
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
              className={`glass-card rounded-3xl p-5 sm:p-6 ${
                showManual ? 'lg:col-span-7' : 'lg:col-span-12'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CalendarClock className="h-5 w-5 text-[var(--coral-dark)]" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold text-[var(--violet-deep)]">
                    Réservations · Men be3d
                  </h2>
                </div>
                <span className="tabular-nums text-xs font-bold text-[var(--muted)]">
                  {state.reservations.length} prévue{state.reservations.length > 1 ? 's' : ''}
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
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[var(--violet)]">{r.name}</span>
                          {r.visitor && (
                            <span className="text-[11px] font-bold text-[var(--coral-dark)]">· Client démo</span>
                          )}
                        </div>
                        <p className="tabular-nums text-xs font-semibold text-[var(--coral-dark)]">{r.slot}</p>
                        {renderPhone(r, false)}
                      </div>
                      {canAct && (
                        <button
                          type="button"
                          onClick={() => onPromoteReservation(r)}
                          className="font-display inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--lavender-soft)] px-3 text-xs font-bold text-[var(--violet)] transition-colors hover:bg-[var(--violet)] hover:text-white whitespace-nowrap shrink-0"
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

      {/* Owner-only Asymmetric Bento Row: SMS packs (7) & Signed journal (5) */}
      {isOwner && (
        <div className="mt-5 grid items-stretch gap-4 lg:grid-cols-12">
          <section
            aria-label="Pack SMS"
            className="glass-dark rounded-3xl p-6 text-white lg:col-span-7"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[var(--coral)]" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold">Packs SMS prépayés</h2>
              </div>
              <span className="text-xs font-semibold text-white/70">Zéro abonnement</span>
            </div>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-display tabular-nums text-4xl font-bold leading-none">
                {state.smsRemaining}
              </span>
              <span className="text-sm font-semibold text-white/75">
                SMS disponibles · 1 SMS par ticket à l’approche du tour
              </span>
            </div>

            <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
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

            <button
              type="button"
              onClick={() => onRechargeSms(selectedPack)}
              className="btn-cta-gradient font-display mt-5 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl px-5 text-sm font-semibold text-white transition-all"
            >
              Simuler la recharge +{selectedPack.credits} SMS — {selectedPack.priceDh} DH
            </button>
          </section>

          <section
            aria-label="Journal récent"
            className="glass-card flex flex-col rounded-3xl p-6 lg:col-span-5"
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
                    className="font-display min-h-[38px] rounded-xl bg-[var(--red)] px-3.5 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="font-display min-h-[38px] rounded-xl bg-[var(--page)] px-3 text-xs font-semibold text-[var(--muted)] ring-1 ring-[var(--line)] whitespace-nowrap"
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="font-display inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3 text-xs font-semibold text-[var(--muted)] transition-colors hover:bg-[var(--lavender-soft)] hover:text-[var(--violet)] whitespace-nowrap"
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
          onConfirm={(motif) => {
            onPriorite(priorityTarget.chairId, priorityTarget.personId, motif);
            setPriorityTarget(null);
          }}
          onClose={() => setPriorityTarget(null)}
        />
      )}
    </div>
  );
}
